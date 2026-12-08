from datetime import timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from apps.shipments.models import Assignment, Shipment

from .models import Branch, LocationPing


class LocationConflict(APIException):
    status_code = 409
    default_detail = "Location updates are allowed only while out for delivery."
    default_code = "location_conflict"


@transaction.atomic
def save_branch(*, data, branch=None):
    branch = branch or Branch(organization=None)
    for field, value in data.items():
        setattr(branch, field, value)
    branch.organization = None
    try:
        branch.full_clean()
        branch.save()
    except DjangoValidationError as exc:
        raise ValidationError(exc.message_dict) from exc
    except IntegrityError as exc:
        raise ValidationError(
            {"code": "Branch code or hub serviceability prefix is already used."}
        ) from exc
    return branch


@transaction.atomic
def create_location_ping(*, agent, lat, lng):
    eligible_shipments = list(
        Shipment.objects.select_for_update()
        .filter(
            status=Shipment.Status.OUT_FOR_DELIVERY,
            assignments__agent=agent,
            assignments__kind=Assignment.Kind.DELIVERY,
            assignments__status=Assignment.Status.ACTIVE,
        )
        .order_by("pk")
        .values_list("pk", flat=True)
    )
    if not eligible_shipments:
        raise LocationConflict()

    ping = LocationPing.objects.create(
        organization=None,
        agent=agent,
        lat=lat,
        lng=lng,
    )
    profile = agent.agent_profile
    profile.last_lat = ping.lat
    profile.last_lng = ping.lng
    profile.last_seen_at = timezone.now()
    profile.save(update_fields=["last_lat", "last_lng", "last_seen_at"])
    return ping


def prune_location_pings():
    cutoff = timezone.now() - timedelta(hours=24)
    deleted, _ = LocationPing.objects.filter(recorded_at__lt=cutoff).delete()
    return deleted
