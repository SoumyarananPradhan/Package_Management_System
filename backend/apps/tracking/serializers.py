from rest_framework import serializers

from .models import Branch, Hub


class HubOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Hub
        fields = ("id", "name", "city")


class BranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = (
            "id",
            "branch_type",
            "parent_hub",
            "code",
            "name",
            "city",
            "pincode_prefix",
            "address",
            "lat",
            "lng",
            "is_active",
            "created_at",
        )
        read_only_fields = ("id", "created_at")

    def validate(self, attrs):
        branch_type = attrs.get(
            "branch_type",
            self.instance.branch_type if self.instance else None,
        )
        parent_hub = attrs.get(
            "parent_hub",
            self.instance.parent_hub if self.instance else None,
        )
        if branch_type == Branch.Type.HUB and parent_hub is not None:
            raise serializers.ValidationError(
                {"parent_hub": "A hub cannot have a parent."}
            )
        if branch_type == Branch.Type.SERVICE_POINT:
            if parent_hub is None:
                raise serializers.ValidationError(
                    {"parent_hub": "A service point requires a parent hub."}
                )
            if parent_hub.branch_type != Branch.Type.HUB:
                raise serializers.ValidationError(
                    {"parent_hub": "A service point parent must be a hub."}
                )
        return attrs


class LocationPingSerializer(serializers.Serializer):
    lat = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-90,
        max_value=90,
    )
    lng = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-180,
        max_value=180,
    )
