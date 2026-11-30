from django.conf import settings
from django.db import models
from django.db.models import Q

VALID_SHIPMENT_STATUSES = (
    "CREATED",
    "PICKUP_ASSIGNED",
    "CANCELLED",
    "PICKED_UP",
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "DELIVERY_FAILED",
    "RTO_IN_TRANSIT",
    "RETURNED",
)


class Shipment(models.Model):
    class Status(models.TextChoices):
        CREATED = "CREATED", "Created"
        PICKUP_ASSIGNED = "PICKUP_ASSIGNED", "Pickup assigned"
        CANCELLED = "CANCELLED", "Cancelled"
        PICKED_UP = "PICKED_UP", "Picked up"
        IN_TRANSIT = "IN_TRANSIT", "In transit"
        OUT_FOR_DELIVERY = "OUT_FOR_DELIVERY", "Out for delivery"
        DELIVERED = "DELIVERED", "Delivered"
        DELIVERY_FAILED = "DELIVERY_FAILED", "Delivery failed"
        RTO_IN_TRANSIT = "RTO_IN_TRANSIT", "RTO in transit"
        RETURNED = "RETURNED", "Returned"

    tracking_number = models.CharField(max_length=14, unique=True)
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="shipments",
    )
    status = models.CharField(
        max_length=24,
        choices=Status.choices,
        default=Status.CREATED,
    )
    sender_name = models.CharField(max_length=150)
    sender_phone = models.CharField(max_length=32)
    sender_address = models.CharField(max_length=500)
    sender_pincode = models.CharField(max_length=6)
    recipient_name = models.CharField(max_length=150)
    recipient_phone = models.CharField(max_length=32)
    recipient_address = models.CharField(max_length=500)
    recipient_pincode = models.CharField(max_length=6)
    origin_hub = models.ForeignKey(
        "tracking.Hub",
        on_delete=models.PROTECT,
        related_name="origin_shipments",
    )
    destination_hub = models.ForeignKey(
        "tracking.Hub",
        on_delete=models.PROTECT,
        related_name="destination_shipments",
    )
    weight_grams = models.PositiveIntegerField()
    declared_value_paise = models.BigIntegerField()
    price_paise = models.BigIntegerField()
    delivery_attempts = models.PositiveSmallIntegerField(default=0)
    otp_failed_tries = models.PositiveSmallIntegerField(default=0)
    out_for_delivery_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            # Customer history: filter by customer, then newest first.
            models.Index(
                fields=["customer", "-created_at"],
                name="shipment_customer_created_idx",
            ),
            # Operations: filter status, then newest first.
            models.Index(
                fields=["status", "-created_at"],
                name="shipment_status_created_idx",
            ),
            # Hub status queue: filter hub and status together.
            models.Index(
                fields=["destination_hub", "status"],
                name="shipment_dest_hub_status_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(weight_grams__gte=1) & Q(weight_grams__lte=30000),
                name="shipment_weight_1_to_30000",
            ),
            models.CheckConstraint(
                condition=Q(declared_value_paise__gte=0),
                name="shipment_declared_value_nonnegative",
            ),
            models.CheckConstraint(
                condition=Q(price_paise__gte=0),
                name="shipment_price_nonnegative",
            ),
            models.CheckConstraint(
                condition=Q(status__in=VALID_SHIPMENT_STATUSES),
                name="shipment_valid_status",
            ),
        ]


class IdempotencyKey(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="idempotency_keys",
    )
    key = models.CharField(max_length=255)
    request_hash = models.CharField(max_length=64)
    response_status = models.PositiveSmallIntegerField()
    response_body = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "key"],
                name="idempotency_user_key_unique",
            )
        ]


class Assignment(models.Model):
    class Kind(models.TextChoices):
        PICKUP = "PICKUP", "Pickup"
        DELIVERY = "DELIVERY", "Delivery"

    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    shipment = models.ForeignKey(
        Shipment,
        on_delete=models.CASCADE,
        related_name="assignments",
    )
    agent = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="assignments",
    )
    kind = models.CharField(max_length=10, choices=Kind.choices)
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.ACTIVE,
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_assignments",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["agent", "status"]),
            models.Index(fields=["shipment", "kind", "status"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["shipment", "kind"],
                condition=Q(status="ACTIVE"),
                name="assignment_one_active_per_shipment_kind",
            )
        ]


class OutboxMessage(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        SENT = "SENT", "Sent"
        FAILED = "FAILED", "Failed"

    event_type = models.CharField(max_length=100)
    shipment = models.ForeignKey(
        Shipment,
        on_delete=models.CASCADE,
        related_name="outbox_messages",
    )
    payload = models.JSONField(default=dict)
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.PENDING,
    )
    attempts = models.PositiveSmallIntegerField(default=0)
    available_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True)

    class Meta:
        indexes = [
            models.Index(
                fields=["status", "available_at"],
                name="outbox_status_available_idx",
            ),
        ]
