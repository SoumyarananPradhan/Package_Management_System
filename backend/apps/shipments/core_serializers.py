from rest_framework import serializers

from .models import Assignment, Shipment


class TransitionSerializer(serializers.Serializer):
    to_status = serializers.CharField()
    otp = serializers.CharField(required=False, allow_blank=True)
    reason = serializers.CharField(required=False, allow_blank=True)
    hub_id = serializers.IntegerField(required=False, min_value=1)
    note = serializers.CharField(required=False, allow_blank=True)


class AssignmentSerializer(serializers.Serializer):
    agent_id = serializers.IntegerField(min_value=1)
    kind = serializers.ChoiceField(choices=Assignment.Kind.choices)
    replaces_assignment_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
        default=None,
    )


class BulkAssignmentItemSerializer(serializers.Serializer):
    shipment_id = serializers.IntegerField(min_value=1)
    replaces_assignment_id = serializers.IntegerField(
        min_value=1,
        required=True,
        allow_null=True,
    )


class BulkAssignmentSerializer(serializers.Serializer):
    agent_id = serializers.IntegerField(min_value=1)
    kind = serializers.ChoiceField(choices=Assignment.Kind.choices)
    items = BulkAssignmentItemSerializer(
        many=True,
        min_length=1,
        max_length=50,
    )

    def validate_items(self, items):
        shipment_ids = [item["shipment_id"] for item in items]
        if len(shipment_ids) != len(set(shipment_ids)):
            raise serializers.ValidationError(
                "Shipment IDs must be unique."
            )
        return items


class OpsAgentSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    user = serializers.IntegerField()
    email = serializers.EmailField()
    full_name = serializers.CharField()
    hub = serializers.IntegerField()
    hub_code = serializers.CharField()
    is_available = serializers.BooleanField()
    last_lat = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        allow_null=True,
    )
    last_lng = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        allow_null=True,
    )
    last_seen_at = serializers.DateTimeField(allow_null=True)


class OpsAgentAssignmentSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    full_name = serializers.CharField()
    email = serializers.EmailField()
    hub_id = serializers.IntegerField()
    hub_code = serializers.CharField()
    active_assignments = serializers.IntegerField()
    pickup_assignments = serializers.IntegerField()
    delivery_assignments = serializers.IntegerField()


class OpsStaleShipmentSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    tracking_number = serializers.CharField()
    status = serializers.ChoiceField(choices=Shipment.Status.choices)
    last_activity_at = serializers.DateTimeField()


class OpsSummaryQuerySerializer(serializers.Serializer):
    hub = serializers.IntegerField(min_value=1, required=False)


class OpsSummarySerializer(serializers.Serializer):
    counts = serializers.DictField(
        child=serializers.IntegerField(),
        help_text="Current shipment counts for every defined status.",
    )
    total = serializers.IntegerField(help_text="Current total shipment count.")
    active_assignments = serializers.IntegerField(
        help_text="Overall current count of active assignments.",
    )
    delivered_today = serializers.IntegerField(
        help_text="Distinct shipments delivered in the Asia/Kolkata calendar day.",
    )
    failed_attempts_today = serializers.IntegerField(
        help_text="Delivery-failed tracking events in the Asia/Kolkata calendar day.",
    )
    success_rate_7d_percent = serializers.FloatField(
        allow_null=True,
        help_text=(
            "Percent of delivery outcomes that were delivered across the "
            "current and preceding six Asia/Kolkata calendar dates; null "
            "when there are no outcomes."
        ),
    )
    success_rate_30d_percent = serializers.FloatField(
        allow_null=True,
        help_text=(
            "Percent of delivery outcomes that were delivered across the "
            "current and preceding 29 Asia/Kolkata calendar dates; null "
            "when there are no outcomes."
        ),
    )
    stale_shipments_count = serializers.IntegerField(
        help_text="Non-terminal shipments with no tracking activity for 24 hours.",
    )
    stale_shipments = OpsStaleShipmentSerializer(
        many=True,
        help_text="Up to 20 stale shipments, ordered oldest activity first.",
    )
    agents = OpsAgentAssignmentSummarySerializer(
        many=True,
        help_text="Agent assignment counts, optionally limited by profile hub.",
    )


class QuoteResponseSerializer(serializers.Serializer):
    price_paise = serializers.IntegerField(min_value=0)
    origin_hub_id = serializers.IntegerField()
    destination_hub_id = serializers.IntegerField()


class AssignmentResponseSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    shipment = serializers.IntegerField()
    agent = serializers.IntegerField()
    kind = serializers.CharField()
    status = serializers.CharField()


class BulkAssignmentErrorSerializer(serializers.Serializer):
    code = serializers.CharField()
    message = serializers.CharField()


class BulkAssignmentResultSerializer(serializers.Serializer):
    shipment_id = serializers.IntegerField()
    ok = serializers.BooleanField()
    assignment = AssignmentResponseSerializer(required=False)
    error = BulkAssignmentErrorSerializer(required=False)


class BulkAssignmentResponseSerializer(serializers.Serializer):
    results = BulkAssignmentResultSerializer(many=True)


class ShipmentLiveLocationSerializer(serializers.Serializer):
    lat = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
    )
    lng = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
    )
    recorded_at = serializers.DateTimeField()


class ShipmentLiveSerializer(serializers.Serializer):
    location = ShipmentLiveLocationSerializer(
        allow_null=True,
    )
    stale = serializers.BooleanField(
        allow_null=True,
    )


class ActiveAssignmentSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    agent = serializers.IntegerField()
    kind = serializers.CharField()
    status = serializers.CharField()


class ShipmentTimelineItemSerializer(serializers.Serializer):
    status = serializers.CharField()
    public_note = serializers.CharField()
    time = serializers.DateTimeField()


class ApiErrorDetailSerializer(serializers.Serializer):
    code = serializers.CharField()
    message = serializers.CharField()
    details = serializers.JSONField(
        allow_null=True,
    )


class ApiErrorSerializer(serializers.Serializer):
    error = ApiErrorDetailSerializer()
