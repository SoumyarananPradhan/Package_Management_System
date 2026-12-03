from datetime import timedelta

from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .core_serializers import (
    ActiveAssignmentSerializer,
    ShipmentTimelineItemSerializer,
)
from .models import Assignment, Shipment
from .selectors import hub_for_pincode


class PartySerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=32)
    address = serializers.CharField(max_length=500)
    pincode = serializers.RegexField(regex=r"^\d{6}$")


class QuoteSerializer(serializers.Serializer):
    weight_grams = serializers.IntegerField(min_value=1, max_value=30000)
    sender_pincode = serializers.RegexField(regex=r"^\d{6}$")
    recipient_pincode = serializers.RegexField(regex=r"^\d{6}$")
    declared_value_paise = serializers.IntegerField(min_value=0)

    def validate(self, attrs):
        organization_id = self.context["request"].user.organization_id
        origin = hub_for_pincode(attrs["sender_pincode"], organization_id)
        destination = hub_for_pincode(
            attrs["recipient_pincode"],
            organization_id,
        )
        if origin is None:
            raise serializers.ValidationError(
                {"sender_pincode": "Unknown pincode prefix."}
            )
        if destination is None:
            raise serializers.ValidationError(
                {"recipient_pincode": "Unknown pincode prefix."}
            )
        attrs["_origin"] = origin
        attrs["_destination"] = destination
        return attrs


class CreateShipmentSerializer(serializers.Serializer):
    sender = PartySerializer()
    recipient = PartySerializer()
    weight_grams = serializers.IntegerField(min_value=1, max_value=30000)
    declared_value_paise = serializers.IntegerField(min_value=0)

    def validate(self, attrs):
        organization_id = self.context["request"].user.organization_id
        origin = hub_for_pincode(
            attrs["sender"]["pincode"],
            organization_id,
        )
        destination = hub_for_pincode(
            attrs["recipient"]["pincode"],
            organization_id,
        )
        if origin is None:
            raise serializers.ValidationError(
                {"sender": {"pincode": ["Unknown pincode prefix."]}}
            )
        if destination is None:
            raise serializers.ValidationError(
                {"recipient": {"pincode": ["Unknown pincode prefix."]}}
            )
        attrs["_origin"] = origin
        attrs["_destination"] = destination
        return attrs


class ShipmentSerializer(serializers.ModelSerializer):
    origin_hub = serializers.PrimaryKeyRelatedField(read_only=True)
    destination_hub = serializers.PrimaryKeyRelatedField(read_only=True)
    allowed_transitions = serializers.SerializerMethodField()
    active_assignments = serializers.SerializerMethodField()
    timeline = serializers.SerializerMethodField()

    def to_representation(self, instance):
        representation = super().to_representation(instance)
        request = self.context.get("request")
        if request is not None and request.user.role == "AGENT":
            has_active_task = any(
                assignment.agent_id == request.user.id
                and assignment.status == "ACTIVE"
                for assignment in instance.assignments.all()
            )
            if not has_active_task:
                for field in (
                    "sender_name",
                    "sender_phone",
                    "sender_address",
                    "sender_pincode",
                    "recipient_name",
                    "recipient_phone",
                    "recipient_address",
                    "recipient_pincode",
                ):
                    representation.pop(field, None)
        return representation

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_allowed_transitions(self, obj):
        request = self.context.get("request")
        if request is None:
            return []
        from .services import allowed_transitions_for

        return allowed_transitions_for(obj, request.user)

    @extend_schema_field(ActiveAssignmentSerializer(many=True))
    def get_active_assignments(self, obj):
        request = self.context.get("request")
        if request is None or request.user.role not in ("OPS", "OWNER"):
            return []
        return [
            {
                "id": assignment.id,
                "agent": assignment.agent_id,
                "kind": assignment.kind,
                "status": assignment.status,
            }
            for assignment in obj.assignments.all()
            if assignment.status == "ACTIVE"
        ]

    @extend_schema_field(ShipmentTimelineItemSerializer(many=True))
    def get_timeline(self, obj):
        return [
            {
                "status": event.to_status,
                "public_note": event.public_note,
                "time": event.created_at,
            }
            for event in obj.tracking_events.all()
        ]

    class Meta:
        model = Shipment
        fields = (
            "id",
            "tracking_number",
            "customer",
            "status",
            "sender_name",
            "sender_phone",
            "sender_address",
            "sender_pincode",
            "recipient_name",
            "recipient_phone",
            "recipient_address",
            "recipient_pincode",
            "origin_hub",
            "destination_hub",
            "weight_grams",
            "declared_value_paise",
            "price_paise",
            "delivery_attempts",
            "otp_failed_tries",
            "out_for_delivery_at",
            "created_at",
            "updated_at",
            "allowed_transitions",
            "active_assignments",
            "timeline",
        )
        read_only_fields = fields


class AgentTaskSerializer(ShipmentSerializer):
    task_kind = serializers.SerializerMethodField()

    @extend_schema_field(serializers.ChoiceField(choices=Assignment.Kind.choices))
    def get_task_kind(self, obj):
        return self.context["task_kind_by_shipment"][obj.pk]

    class Meta(ShipmentSerializer.Meta):
        fields = (*ShipmentSerializer.Meta.fields, "task_kind")
        read_only_fields = fields


class ShipmentDetailSerializer(ShipmentSerializer):
    delivery_otp = serializers.SerializerMethodField()

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_delivery_otp(self, obj):
        request = self.context.get("request")
        if (
            request is None
            or request.user.role != "CUSTOMER"
            or request.user.id != obj.customer_id
            or obj.status != Shipment.Status.OUT_FOR_DELIVERY
            or obj.out_for_delivery_at is None
            or obj.otp_failed_tries >= 5
            or timezone.now() >= obj.out_for_delivery_at + timedelta(hours=12)
        ):
            return None

        from .services import derive_delivery_otp

        return derive_delivery_otp(obj)

    class Meta(ShipmentSerializer.Meta):
        fields = (*ShipmentSerializer.Meta.fields, "delivery_otp")
        read_only_fields = fields
