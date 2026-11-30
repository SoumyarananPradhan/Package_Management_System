from rest_framework import serializers

from .models import Assignment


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


class OpsSummarySerializer(serializers.Serializer):
    counts = serializers.DictField(child=serializers.IntegerField())
    total = serializers.IntegerField()
    active_assignments = serializers.IntegerField()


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
