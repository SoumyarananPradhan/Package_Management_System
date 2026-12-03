from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.db.models import (
    Count,
    DateTimeField,
    F,
    OuterRef,
    Q,
    Subquery,
    Window,
)
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.accounts.models import User
from apps.shipments.models import Assignment, Shipment
from apps.tracking.models import AgentProfile, Hub, LocationPing, TrackingEvent

KOLKATA = ZoneInfo("Asia/Kolkata")
STALE_SHIPMENT_LIMIT = 20
TERMINAL_STATUSES = (
    Shipment.Status.DELIVERED,
    Shipment.Status.RETURNED,
    Shipment.Status.CANCELLED,
)


def shipment_queryset_for(user):
    queryset = Shipment.objects.filter(organization_id=user.organization_id)
    if user.role in (User.Role.OPS, User.Role.OWNER):
        return queryset
    return queryset.filter(customer=user)


def shipment_visible_queryset_for(user):
    queryset = Shipment.objects.filter(organization_id=user.organization_id)
    if user.role in (User.Role.OPS, User.Role.OWNER):
        return queryset
    if user.role == User.Role.CUSTOMER:
        return queryset.filter(customer=user)
    if user.role == User.Role.AGENT:
        return queryset.filter(
            assignments__agent=user,
            assignments__status="ACTIVE",
            assignments__organization_id=user.organization_id,
        ).distinct()
    return Shipment.objects.none()


def shipment_detail_for_user(*, user, shipment_id: int):
    return (
        shipment_visible_queryset_for(user)
        .select_related("customer", "origin_hub", "destination_hub")
        .prefetch_related("tracking_events", "assignments")
        .filter(pk=shipment_id)
        .first()
    )


def shipment_for_organization(*, organization_id: int, shipment_id: int):
    return (
        Shipment.objects.filter(
            organization_id=organization_id,
            pk=shipment_id,
        )
        .select_related("customer", "origin_hub", "destination_hub")
        .prefetch_related("assignments")
        .first()
    )


def active_assignments_for_agent(*, organization_id: int, agent_id: int):
    return (
        Assignment.objects.filter(
            organization_id=organization_id,
            agent_id=agent_id,
            status=Assignment.Status.ACTIVE,
        )
        .select_related(
            "shipment",
            "shipment__origin_hub",
            "shipment__destination_hub",
        )
        .prefetch_related(
            "shipment__tracking_events",
            "shipment__assignments",
        )
        .order_by("-created_at")
    )


def ops_shipments_for_organization(organization_id: int):
    return (
        Shipment.objects.filter(organization_id=organization_id)
        .select_related("customer", "origin_hub", "destination_hub")
        .prefetch_related("tracking_events", "assignments")
    )


def agent_profiles_for_organization(organization_id: int):
    return (
        AgentProfile.objects.filter(organization_id=organization_id)
        .select_related("user", "hub")
        .order_by("hub__code", "user__email")
    )


def hub_exists_in_organization(*, organization_id: int, hub_id: int) -> bool:
    return Hub.objects.filter(
        organization_id=organization_id,
        pk=hub_id,
    ).exists()


def public_shipment_by_tracking_number(tracking_number: str):
    return (
        Shipment.objects.select_related("origin_hub", "destination_hub")
        .prefetch_related("tracking_events")
        .filter(tracking_number=tracking_number)
        .first()
    )


def live_shipment_for_organization(*, organization_id: int, shipment_id: int):
    return (
        Shipment.objects.filter(
            organization_id=organization_id,
            pk=shipment_id,
        )
        .select_related("customer", "origin_hub", "destination_hub")
        .first()
    )


def latest_location_ping_for_shipment(
    *,
    organization_id: int,
    shipment_id: int,
    after,
):
    return (
        LocationPing.objects.filter(
            organization_id=organization_id,
            agent__assignments__organization_id=organization_id,
            agent__assignments__shipment_id=shipment_id,
            agent__assignments__kind=Assignment.Kind.DELIVERY,
            agent__assignments__status=Assignment.Status.ACTIVE,
            recorded_at__gt=after,
        )
        .order_by("-recorded_at")
        .first()
    )


def hub_for_pincode(pincode: str, organization_id: int):
    return Hub.objects.filter(
        organization_id=organization_id,
        pincode_prefix=pincode[:3],
    ).first()


def ops_summary_for(
    *,
    organization_id: int,
    hub_id: int | None = None,
    now=None,
) -> dict:
    now = now or timezone.now()
    local_today = now.astimezone(KOLKATA).date()
    today_start = datetime.combine(local_today, time.min, tzinfo=KOLKATA)
    tomorrow_start = today_start + timedelta(days=1)
    start_7_days = today_start - timedelta(days=6)
    start_30_days = today_start - timedelta(days=29)

    status_counts = {
        f"status_{status.lower()}": Count(
            "pk",
            distinct=True,
            filter=Q(status=status),
        )
        for status in Shipment.Status.values
    }
    shipment_totals = Shipment.objects.filter(
        organization_id=organization_id,
    ).aggregate(
        total=Count("pk", distinct=True),
        active_assignments=Count(
            "assignments__pk",
            filter=Q(assignments__status=Assignment.Status.ACTIVE),
        ),
        **status_counts,
    )
    counts = {
        status: shipment_totals[f"status_{status.lower()}"]
        for status in Shipment.Status.values
    }

    outcome_counts = TrackingEvent.objects.filter(
        organization_id=organization_id,
        to_status__in=(
            Shipment.Status.DELIVERED,
            Shipment.Status.DELIVERY_FAILED,
        ),
        created_at__gte=start_30_days,
        created_at__lt=tomorrow_start,
    ).aggregate(
        delivered_today=Count(
            "shipment_id",
            distinct=True,
            filter=Q(
                to_status=Shipment.Status.DELIVERED,
                created_at__gte=today_start,
            ),
        ),
        failed_attempts_today=Count(
            "pk",
            filter=Q(
                to_status=Shipment.Status.DELIVERY_FAILED,
                created_at__gte=today_start,
            ),
        ),
        delivered_7_days=Count(
            "pk",
            filter=Q(
                to_status=Shipment.Status.DELIVERED,
                created_at__gte=start_7_days,
            ),
        ),
        failed_7_days=Count(
            "pk",
            filter=Q(
                to_status=Shipment.Status.DELIVERY_FAILED,
                created_at__gte=start_7_days,
            ),
        ),
        delivered_30_days=Count(
            "pk",
            filter=Q(
                to_status=Shipment.Status.DELIVERED,
                created_at__gte=start_30_days,
            ),
        ),
        failed_30_days=Count(
            "pk",
            filter=Q(
                to_status=Shipment.Status.DELIVERY_FAILED,
                created_at__gte=start_30_days,
            ),
        ),
    )

    agents = AgentProfile.objects.filter(
        organization_id=organization_id,
    ).select_related("user", "hub")
    if hub_id is not None:
        agents = agents.filter(hub_id=hub_id)
    agents = agents.annotate(
        active_assignments=Count(
            "user__assignments__pk",
            filter=Q(user__assignments__status=Assignment.Status.ACTIVE),
        ),
        pickup_assignments=Count(
            "user__assignments__pk",
            filter=Q(
                user__assignments__status=Assignment.Status.ACTIVE,
                user__assignments__kind=Assignment.Kind.PICKUP,
            ),
        ),
        delivery_assignments=Count(
            "user__assignments__pk",
            filter=Q(
                user__assignments__status=Assignment.Status.ACTIVE,
                user__assignments__kind=Assignment.Kind.DELIVERY,
            ),
        ),
    ).order_by("hub__code", "user__full_name", "user_id")
    agent_rows = [
        {
            "id": profile.id,
            "full_name": profile.user.full_name,
            "email": profile.user.email,
            "hub_id": profile.hub_id,
            "hub_code": profile.hub.code,
            "active_assignments": profile.active_assignments,
            "pickup_assignments": profile.pickup_assignments,
            "delivery_assignments": profile.delivery_assignments,
        }
        for profile in agents
    ]

    latest_event_at = (
        TrackingEvent.objects.filter(
            organization_id=organization_id,
            shipment_id=OuterRef("pk"),
        )
        .order_by("-created_at", "-pk")
        .values("created_at")[:1]
    )
    stale_rows = list(
        Shipment.objects.filter(
            organization_id=organization_id,
            status__in=[
                status
                for status in Shipment.Status.values
                if status not in TERMINAL_STATUSES
            ],
        )
        .annotate(
            last_event_at=Subquery(
                latest_event_at,
                output_field=DateTimeField(),
            ),
        )
        .annotate(
            last_activity_at=Coalesce(
                "last_event_at",
                F("created_at"),
                output_field=DateTimeField(),
            ),
        )
        .filter(last_activity_at__lte=now - timedelta(hours=24))
        .annotate(stale_total=Window(expression=Count("pk")))
        .order_by("last_activity_at", "pk")
        .values(
            "id",
            "tracking_number",
            "status",
            "last_activity_at",
            "stale_total",
        )[:STALE_SHIPMENT_LIMIT]
    )
    stale_count = stale_rows[0]["stale_total"] if stale_rows else 0
    stale_shipments = [
        {
            key: value
            for key, value in row.items()
            if key != "stale_total"
        }
        for row in stale_rows
    ]

    def success_rate(delivered: int, failed: int) -> float | None:
        denominator = delivered + failed
        if denominator == 0:
            return None
        return delivered * 100 / denominator

    return {
        "counts": counts,
        "total": shipment_totals["total"],
        "active_assignments": shipment_totals["active_assignments"],
        "delivered_today": outcome_counts["delivered_today"],
        "failed_attempts_today": outcome_counts["failed_attempts_today"],
        "success_rate_7d_percent": success_rate(
            outcome_counts["delivered_7_days"],
            outcome_counts["failed_7_days"],
        ),
        "success_rate_30d_percent": success_rate(
            outcome_counts["delivered_30_days"],
            outcome_counts["failed_30_days"],
        ),
        "stale_shipments_count": stale_count,
        "stale_shipments": stale_shipments,
        "agents": agent_rows,
    }
