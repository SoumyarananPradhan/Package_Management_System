import logging
from datetime import timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from apps.shipments.models import OutboxMessage
from apps.shipments.services import derive_delivery_otp

logger = logging.getLogger(__name__)


def _safe_error(error: Exception) -> str:
    return type(error).__name__[:500]


def claim_due_messages(*, organization_id=None, limit=50):
    now = timezone.now()
    with transaction.atomic():
        due_messages = OutboxMessage.objects.select_for_update(skip_locked=True).filter(
            status=OutboxMessage.Status.PENDING,
            available_at__lte=now,
        )
        if organization_id is not None:
            due_messages = due_messages.filter(organization_id=organization_id)
        rows = list(due_messages.order_by("available_at", "id")[:limit])
        for row in rows:
            row.available_at = now + timedelta(seconds=60)
            row.save(update_fields=["available_at"])
        return [row.id for row in rows]


def send_outbox_message(row):
    shipment = row.shipment
    payload = dict(row.payload)
    otp = None
    if payload.get("delivery_otp_required"):
        otp = derive_delivery_otp(shipment)

    message = (
        f"Courier Tracker {row.event_type}: "
        f"shipment_id={shipment.id} tracking_number={shipment.tracking_number}"
    )
    if payload.get("delivery_otp_required"):
        message += " delivery OTP is available to the customer in the app."

    if settings.NOTIFICATION_CHANNEL == "email":
        send_mail(
            subject=f"Courier Tracker: {row.event_type}",
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[shipment.customer.email],
            fail_silently=False,
        )
    else:
        logger.info(
            "notification event_type=%s shipment_id=%s tracking_number=%s",
            row.event_type,
            shipment.id,
            shipment.tracking_number,
        )
    return otp


def dispatch_outbox_batch(*, organization_id=None, limit=50):
    claimed = claim_due_messages(
        organization_id=organization_id,
        limit=limit,
    )
    sent_count = 0
    failed_count = 0
    for message_id in claimed:
        messages = OutboxMessage.objects.select_related(
            "shipment",
            "shipment__customer",
        ).filter(pk=message_id)
        if organization_id is not None:
            messages = messages.filter(organization_id=organization_id)
        row = messages.first()
        if row is None:
            continue
        row.attempts += 1
        try:
            send_outbox_message(row)
        except Exception as exc:
            if row.attempts >= 5:
                row.status = OutboxMessage.Status.FAILED
                row.last_error = _safe_error(exc)
                row.sent_at = None
            else:
                backoff_seconds = min(60 * (2 ** (row.attempts - 1)), 3600)
                row.status = OutboxMessage.Status.PENDING
                row.available_at = timezone.now() + timedelta(
                    seconds=backoff_seconds
                )
                row.last_error = _safe_error(exc)
            row.save(
                update_fields=[
                    "attempts",
                    "status",
                    "available_at",
                    "sent_at",
                    "last_error",
                ]
            )
            failed_count += 1
        else:
            row.status = OutboxMessage.Status.SENT
            row.sent_at = timezone.now()
            row.last_error = ""
            row.save(
                update_fields=[
                    "attempts",
                    "status",
                    "sent_at",
                    "last_error",
                ]
            )
            sent_count += 1
    return {"claimed": len(claimed), "sent": sent_count, "failed": failed_count}
