from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class AppendOnlyTrackingEventQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise RuntimeError("Tracking events are append-only.")

    def delete(self):
        raise RuntimeError("Tracking events are append-only.")


class AppendOnlyTrackingEventManager(models.Manager):
    def get_queryset(self):
        return AppendOnlyTrackingEventQuerySet(self.model, using=self._db)


class Hub(models.Model):
    class Type(models.TextChoices):
        HUB = "HUB", "Hub"
        SERVICE_POINT = "SERVICE_POINT", "Service point"

    organization = models.ForeignKey(
        "accounts.Organization",
        on_delete=models.PROTECT,
        related_name="hubs",
        null=True,
        blank=True,
    )
    branch_type = models.CharField(
        max_length=16,
        choices=Type.choices,
        default=Type.HUB,
    )
    parent_hub = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        related_name="service_points",
        null=True,
        blank=True,
    )
    code = models.CharField(max_length=16)
    name = models.CharField(max_length=100)
    city = models.CharField(max_length=100)
    pincode_prefix = models.CharField(max_length=3, null=True, blank=True)
    address = models.CharField(max_length=300, blank=True, default="")
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lng = models.DecimalField(max_digits=9, decimal_places=6)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "id"],
                name="hub_org_id_unique",
            ),
            models.UniqueConstraint(
                fields=["organization", "code"],
                name="hub_org_code_unique",
            ),
            models.UniqueConstraint(
                fields=["organization", "pincode_prefix"],
                name="hub_org_prefix_unique",
            ),
            models.UniqueConstraint(
                fields=["code"],
                name="branch_code_unique",
            ),
            models.UniqueConstraint(
                fields=["pincode_prefix"],
                condition=Q(branch_type="HUB"),
                name="branch_hub_prefix_unique",
            ),
            models.CheckConstraint(
                condition=(
                    Q(branch_type="HUB", parent_hub__isnull=True)
                    | Q(branch_type="SERVICE_POINT", parent_hub__isnull=False)
                ),
                name="branch_parent_matches_type",
            ),
        ]

    def __str__(self):
        return f"{self.code} - {self.city}"

    def clean(self):
        from django.core.exceptions import ValidationError

        if self.branch_type == self.Type.HUB and self.parent_hub_id is not None:
            raise ValidationError({"parent_hub": "A hub cannot have a parent."})
        if self.branch_type == self.Type.SERVICE_POINT:
            if self.parent_hub_id is None:
                raise ValidationError(
                    {"parent_hub": "A service point requires a parent hub."}
                )
            parent_type = (
                Hub.objects.filter(pk=self.parent_hub_id)
                .values_list("branch_type", flat=True)
                .first()
            )
            if parent_type != self.Type.HUB:
                raise ValidationError(
                    {"parent_hub": "A service point parent must be a hub."}
                )


Branch = Hub


class AgentProfile(models.Model):
    organization = models.ForeignKey(
        "accounts.Organization",
        on_delete=models.PROTECT,
        related_name="agent_profiles",
        null=True,
        blank=True,
    )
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
    organization = models.ForeignKey(
        "accounts.Organization",
        on_delete=models.PROTECT,
        related_name="location_pings",
        null=True,
        blank=True,
    )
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
    organization = models.ForeignKey(
        "accounts.Organization",
        on_delete=models.PROTECT,
        related_name="tracking_events",
        null=True,
        blank=True,
    )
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
            models.Index(
                fields=["organization", "shipment", "created_at"],
                name="tracking_org_ship_created_idx",
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "id"],
                name="tracking_event_org_id_unique",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise RuntimeError("Tracking events are append-only.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise RuntimeError("Tracking events are append-only.")

