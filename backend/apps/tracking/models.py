from django.conf import settings
from django.db import models


class AppendOnlyTrackingEventQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise RuntimeError("Tracking events are append-only.")

    def delete(self):
        raise RuntimeError("Tracking events are append-only.")


class AppendOnlyTrackingEventManager(models.Manager):
    def get_queryset(self):
        return AppendOnlyTrackingEventQuerySet(self.model, using=self._db)


class Hub(models.Model):
    code = models.CharField(max_length=16, unique=True)
    name = models.CharField(max_length=100)
    city = models.CharField(max_length=100)
    pincode_prefix = models.CharField(max_length=3, unique=True)
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lng = models.DecimalField(max_digits=9, decimal_places=6)

    def __str__(self):
        return f"{self.code} - {self.city}"


class AgentProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="agent_profile",
    )
    hub = models.ForeignKey(Hub, on_delete=models.PROTECT, related_name="agents")
    is_available = models.BooleanField(default=True)
    last_lat = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )
    last_lng = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )
    last_seen_at = models.DateTimeField(null=True, blank=True)


class LocationPing(models.Model):
    agent = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="location_pings",
    )
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lng = models.DecimalField(max_digits=9, decimal_places=6)
    recorded_at = models.DateTimeField(auto_now_add=True)


class TrackingEvent(models.Model):
    objects = AppendOnlyTrackingEventManager()
    shipment = models.ForeignKey(
        "shipments.Shipment",
        on_delete=models.PROTECT,
        related_name="tracking_events",
    )
    from_status = models.CharField(max_length=24, null=True, blank=True)
    to_status = models.CharField(max_length=24)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        related_name="+",
    )
    hub = models.ForeignKey(
        Hub,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    public_note = models.CharField(max_length=500, blank=True)
    internal_note = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("created_at",)
        indexes = [
            models.Index(fields=["shipment", "created_at"]),
        ]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise RuntimeError("Tracking events are append-only.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise RuntimeError("Tracking events are append-only.")

