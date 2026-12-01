import hashlib
import hmac
import os
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import IntegrityError, transaction
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied

from apps.accounts.models import User
from apps.tracking.models import AgentProfile, Hub, TrackingEvent

from .models import Assignment, IdempotencyKey, OutboxMessage, Shipment
from .pricing import calculate_price_paise
from .state_machine import TRANSITIONS
from .tracking_numbers import generate_tracking_number


class IllegalTransition(APIException):
    status_code = 409
    default_detail = "Illegal shipment transition."
    default_code = "illegal_transition"


class StaleAssignment(APIException):
    status_code = 409
    default_detail = "The shipment assignment is stale."
    default_code = "stale_assignment"


class TransitionResultException(APIException):
    status_code = 400
    default_detail = "The shipment transition failed."
    default_code = "transition_failed"


def _shipment_is_visible(shipment, user):
    if user.role == User.Role.OPS:
        return True
    if user.role == User.Role.CUSTOMER:
        return shipment.customer_id == user.id
    if user.role == User.Role.AGENT:
        return Assignment.objects.filter(
            shipment=shipment,
            agent=user,
            status=Assignment.Status.ACTIVE,
        ).exists()
    return False


def _transition_is_visible(shipment, user):
    if user.role == User.Role.OPS:
        return True
    if user.role == User.Role.CUSTOMER:
        return shipment.customer_id == user.id
    if user.role == User.Role.AGENT:
        return Assignment.objects.filter(
            shipment=shipment,
            agent=user,
        ).exists()
    return False


def _active_assignment(shipment, kind):
    return Assignment.objects.filter(
        shipment=shipment,
        kind=kind,
        status=Assignment.Status.ACTIVE,
    ).first()


def _cancel_active_assignments(shipment):
    now = timezone.now()
    Assignment.objects.filter(
        shipment=shipment,
        status=Assignment.Status.ACTIVE,
    ).update(status=Assignment.Status.CANCELLED, closed_at=now)


def _complete_assignment(shipment, kind):
    now = timezone.now()
    Assignment.objects.filter(
        shipment=shipment,
        kind=kind,
        status=Assignment.Status.ACTIVE,
    ).update(status=Assignment.Status.COMPLETED, closed_at=now)


def _tracking_note(from_status, to_status, data):
    return {
        "PICKUP_ASSIGNED": ("Pickup assigned", data.get("internal_note", "")),
        "PICKED_UP": ("Shipment picked up", ""),
        "IN_TRANSIT": ("Shipment in transit", ""),
        "OUT_FOR_DELIVERY": ("Out for delivery", ""),
        "DELIVERED": ("Shipment delivered", ""),
        "DELIVERY_FAILED": ("Delivery failed", data.get("reason", "")),
        "CANCELLED": ("Shipment cancelled", data.get("reason", "")),
        "RTO_IN_TRANSIT": ("Return to origin in transit", ""),
        "RETURNED": ("Shipment returned", ""),
    }.get(to_status, (data.get("note", ""), data.get("internal_note", "")))


def _apply_transition_locked(
    *,
    shipment,
    to_status,
    actor,
    data,
    hub=None,
    internal=False,
):
    from_status = shipment.status
    rule = TRANSITIONS.get((from_status, to_status))
    if rule is None:
        raise IllegalTransition()
    if rule.get("internal") and not internal:
        raise IllegalTransition()

    effect = rule["effect"]
    now = timezone.now()

    if effect == "cancel_active":
        _cancel_active_assignments(shipment)
    elif effect == "complete_pickup":
        _complete_assignment(shipment, Assignment.Kind.PICKUP)
    elif effect == "delivered" or effect == "complete_delivery":
        _complete_assignment(shipment, Assignment.Kind.DELIVERY)
    elif effect == "out_for_delivery":
        shipment.delivery_attempts += 1
        shipment.otp_failed_tries = 0
        shipment.out_for_delivery_at = now

    shipment.status = to_status
    shipment.save(
        update_fields=[
            "status",
            "delivery_attempts",
            "otp_failed_tries",
            "out_for_delivery_at",
            "updated_at",
        ]
    )
    public_note, internal_note = _tracking_note(from_status, to_status, data)
    event = TrackingEvent.objects.create(
        shipment=shipment,
        from_status=from_status,
        to_status=to_status,
        actor=actor,
        hub=hub,
        public_note=public_note,
        internal_note=internal_note,
    )
    _queue_outbox_for_event(
        event=event,
        shipment=shipment,
        from_status=from_status,
        to_status=to_status,
    )
    return shipment


def _queue_outbox_for_event(*, event, shipment, from_status, to_status):
    payload = {
        "shipment_id": shipment.id,
        "tracking_number": shipment.tracking_number,
        "from_status": from_status,
        "to_status": to_status,
        "event_id": event.id,
    }
    if to_status == Shipment.Status.OUT_FOR_DELIVERY:
        payload["delivery_otp_required"] = True
    OutboxMessage.objects.create(
        event_type=f"shipment.{to_status.lower()}",
        shipment=shipment,
        payload=payload,
        status=OutboxMessage.Status.PENDING,
    )
    if settings.NOTIFICATION_DISPATCH == "celery":
        def enqueue():
            from apps.notifications.tasks import dispatch_outbox

            dispatch_outbox.delay()

        transaction.on_commit(enqueue)
    else:
        def dispatch_inline():
            try:
                from apps.notifications.services import dispatch_outbox_batch

                dispatch_outbox_batch(limit=50)
            except Exception:
                logger = __import__("logging").getLogger(__name__)
                logger.exception(
                    "Inline outbox dispatch failed; it will remain retryable"
                )

        transaction.on_commit(dispatch_inline, robust=True)


def allowed_transitions_for(shipment, user):
    assignments = list(shipment.assignments.all())
    allowed = []
    if user.role == User.Role.AGENT and not any(
        assignment.agent_id == user.id
        and assignment.status == Assignment.Status.ACTIVE
        for assignment in assignments
    ):
        return allowed
    if user.role == User.Role.CUSTOMER and shipment.customer_id != user.id:
        return allowed
    for (from_status, to_status), rule in TRANSITIONS.items():
        if from_status != shipment.status or rule.get("internal"):
            continue
        if user.role not in rule["roles"]:
            continue
        kind = rule.get("assignment_kind")
        if kind:
            active = next(
                (
                    assignment
                    for assignment in assignments
                    if assignment.kind == kind
                    and assignment.status == Assignment.Status.ACTIVE
                ),
                None,
            )
            if active is None or (
                user.role == User.Role.AGENT and active.agent_id != user.id
            ):
                continue
        if shipment.status == Shipment.Status.DELIVERY_FAILED and (
            to_status == Shipment.Status.OUT_FOR_DELIVERY
            and shipment.delivery_attempts >= 3
        ):
            continue
        allowed.append(to_status)
    return allowed


def derive_delivery_otp(shipment):
    secret = os.environ.get("OTP_SECRET")
    if not secret:
        raise ImproperlyConfigured("OTP_SECRET must be set to process deliveries.")
    message = f"{shipment.id}:{shipment.delivery_attempts}".encode()
    digest = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).digest()
    digits = int.from_bytes(digest, "big") % 1000000
    return f"{digits:06d}"



def prune_expired_idempotency_keys():
    cutoff = timezone.now() - timedelta(hours=24)
    deleted, _ = IdempotencyKey.objects.filter(created_at__lt=cutoff).delete()
    return deleted

def transition_shipment(
    *,
    shipment_id,
    actor,
    to_status,
    data,
):
    with transaction.atomic():
        shipment = Shipment.objects.select_for_update().select_related(
            "origin_hub",
            "destination_hub",
            "customer",
        ).filter(pk=shipment_id).first()
        if shipment is None or not _transition_is_visible(shipment, actor):
            raise Http404

        rule = TRANSITIONS.get((shipment.status, to_status))
        if rule is None:
            raise IllegalTransition()
        if rule.get("internal"):
            raise IllegalTransition()
        if actor.role not in rule["roles"]:
            raise PermissionDenied("This role cannot perform this transition.")

        missing = [
            field
            for field in rule["required"]
            if field not in data or data[field] in (None, "")
        ]
        if missing:
            raise TransitionResultException(
                {"required_fields": sorted(missing)}
            )

        kind = rule.get("assignment_kind")
        if kind:
            active = _active_assignment(shipment, kind)
            if active is None or active.agent_id != actor.id:
                raise PermissionDenied("You are not assigned to this shipment.")

        hub = None
        if to_status == Shipment.Status.IN_TRANSIT:
            hub_id = data["hub_id"]
            hub = Hub.objects.select_for_update().filter(pk=hub_id).first()
            if hub is None:
                raise Http404

        if to_status == Shipment.Status.OUT_FOR_DELIVERY:
            if shipment.status == Shipment.Status.DELIVERY_FAILED:
                if shipment.delivery_attempts >= 3:
                    raise IllegalTransition()

        if to_status == Shipment.Status.DELIVERED:
            if shipment.out_for_delivery_at is None:
                raise TransitionResultException(
                    {"code": "otp_expired"}
                )
            expiry = shipment.out_for_delivery_at + timedelta(hours=12)
            if timezone.now() >= expiry:
                raise TransitionResultException(
                    {"code": "otp_expired"}
                )
            submitted = str(data["otp"]).strip()
            expected = derive_delivery_otp(shipment)
            if not hmac.compare_digest(submitted, expected):
                shipment.otp_failed_tries += 1
                shipment.save(update_fields=["otp_failed_tries", "updated_at"])
                if shipment.otp_failed_tries >= 5:
                    _apply_transition_locked(
                        shipment=shipment,
                        to_status=Shipment.Status.DELIVERY_FAILED,
                        actor=actor,
                        data={"reason": "Too many incorrect OTP attempts"},
                        internal=True,
                    )
                return {
                    "ok": False,
                    "code": "wrong_otp",
                    "otp_failed_tries": shipment.otp_failed_tries,
                }

        _apply_transition_locked(
            shipment=shipment,
            to_status=to_status,
            actor=actor,
            data=data,
            hub=hub,
        )
        return {"ok": True, "status": shipment.status}


def assign_shipment(
    *,
    shipment_id,
    agent_id,
    kind,
    assigned_by,
    replaces_assignment_id,
):
    if assigned_by.role != User.Role.OPS:
        raise PermissionDenied("Only operations users may assign shipments.")

    with transaction.atomic():
        shipment = (
            Shipment.objects.select_for_update()
            .select_related("origin_hub", "destination_hub")
            .filter(pk=shipment_id)
            .first()
        )
        if shipment is None:
            raise Http404

        try:
            assignment_kind = Assignment.Kind(kind)
        except ValueError as exc:
            raise IllegalTransition("Invalid assignment kind.") from exc

        profile = (
            AgentProfile.objects.select_for_update()
            .select_related("hub", "user")
            .filter(user_id=agent_id, user__role=User.Role.AGENT)
            .first()
        )
        if profile is None:
            raise Http404

        if assignment_kind == Assignment.Kind.PICKUP:
            if shipment.status not in (
                Shipment.Status.CREATED,
                Shipment.Status.PICKUP_ASSIGNED,
            ):
                raise IllegalTransition()
            if profile.hub_id != shipment.origin_hub_id:
                raise IllegalTransition("Agent must belong to the origin hub.")
        else:
            if shipment.status not in (
                Shipment.Status.IN_TRANSIT,
                Shipment.Status.DELIVERY_FAILED,
            ):
                raise IllegalTransition()
            if profile.hub_id != shipment.destination_hub_id:
                raise IllegalTransition("Agent must belong to the destination hub.")

        active = (
            Assignment.objects.select_for_update()
            .filter(
                shipment=shipment,
                kind=assignment_kind,
                status=Assignment.Status.ACTIVE,
            )
            .first()
        )
        active_id = active.id if active is not None else None
        if replaces_assignment_id != active_id:
            raise StaleAssignment()

        if active is not None:
            active.status = Assignment.Status.CANCELLED
            active.closed_at = timezone.now()
            active.save(update_fields=["status", "closed_at"])

        assignment = Assignment.objects.create(
            shipment=shipment,
            agent=profile.user,
            kind=assignment_kind,
            status=Assignment.Status.ACTIVE,
            assigned_by=assigned_by,
        )

        if (
            assignment_kind == Assignment.Kind.PICKUP
            and shipment.status == Shipment.Status.CREATED
        ):
            _apply_transition_locked(
                shipment=shipment,
                to_status=Shipment.Status.PICKUP_ASSIGNED,
                actor=assigned_by,
                data={"internal_note": "Pickup assignment created"},
                hub=shipment.origin_hub,
                internal=True,
            )

        return assignment


def create_shipment(
    *,
    customer,
    sender,
    recipient,
    weight_grams,
    declared_value_paise,
    origin_hub,
    destination_hub,
):
    price = calculate_price_paise(
        weight_grams=weight_grams,
        origin_hub_id=origin_hub.id,
        destination_hub_id=destination_hub.id,
    )

    with transaction.atomic():
        for _ in range(10):
            tracking_number = generate_tracking_number()
            try:
                with transaction.atomic():
                    shipment = Shipment.objects.create(
                        tracking_number=tracking_number,
                        customer=customer,
                        status=Shipment.Status.CREATED,
                        sender_name=sender["name"],
                        sender_phone=sender["phone"],
                        sender_address=sender["address"],
                        sender_pincode=sender["pincode"],
                        recipient_name=recipient["name"],
                        recipient_phone=recipient["phone"],
                        recipient_address=recipient["address"],
                        recipient_pincode=recipient["pincode"],
                        origin_hub=origin_hub,
                        destination_hub=destination_hub,
                        weight_grams=weight_grams,
                        declared_value_paise=declared_value_paise,
                        price_paise=price,
                    )
            except IntegrityError:
                continue

            event = TrackingEvent.objects.create(
                shipment=shipment,
                from_status=None,
                to_status=Shipment.Status.CREATED,
                actor=customer,
                hub=origin_hub,
                public_note="Shipment created",
                internal_note="",
            )
            _queue_outbox_for_event(
                event=event,
                shipment=shipment,
                from_status=None,
                to_status=Shipment.Status.CREATED,
            )
            return shipment

    raise RuntimeError("Could not generate a unique tracking number.")
