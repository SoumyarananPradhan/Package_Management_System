from datetime import timedelta

from django.utils import timezone

from .models import LocationPing


def prune_location_pings():
    cutoff = timezone.now() - timedelta(hours=24)
    deleted, _ = LocationPing.objects.filter(recorded_at__lt=cutoff).delete()
    return deleted
