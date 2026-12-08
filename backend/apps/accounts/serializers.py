from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.tracking.models import Branch

from .models import AuditEvent, CompanySettings, User

STAFF_ROLES = (
    User.Role.ADMIN,
    User.Role.HUB_MANAGER,
    User.Role.COUNTER_STAFF,
    User.Role.OPS,
    User.Role.FINANCE,
    User.Role.AGENT,
)


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "id",
            "email",
            "full_name",
            "phone",
            "role",
            "branch",
        )
        read_only_fields = ("id", "email", "role", "branch")


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    full_name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        return value.strip().lower()

    def validate_password(self, value):
        try:
            password_validation.validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        return value.strip().lower()


class StaffAssignmentSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=STAFF_ROLES)
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.filter(is_active=True),
        allow_null=True,
    )

    def validate(self, attrs):
        role = attrs["role"]
        branch = attrs["branch"]
        branch_roles = {
            User.Role.HUB_MANAGER: Branch.Type.HUB,
            User.Role.AGENT: Branch.Type.HUB,
            User.Role.COUNTER_STAFF: Branch.Type.SERVICE_POINT,
        }
        expected_type = branch_roles.get(role)
        if expected_type is None and branch is not None:
            raise serializers.ValidationError(
                {"branch": "This role must not have a branch assignment."}
            )
        if expected_type is not None and branch is None:
            raise serializers.ValidationError(
                {"branch": "This role requires a branch assignment."}
            )
        if branch is not None and branch.branch_type != expected_type:
            raise serializers.ValidationError(
                {"branch": "The branch type does not match the selected role."}
            )
        return attrs


class CompanySettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanySettings
        fields = (
            "discrepancy_threshold_paise",
            "pickup_sla_hours",
            "hub_dispatch_sla_hours",
            "out_for_delivery_sla_hours",
            "require_staff_totp",
        )

    def validate(self, attrs):
        for field in (
            "pickup_sla_hours",
            "hub_dispatch_sla_hours",
            "out_for_delivery_sla_hours",
        ):
            if attrs.get(field, getattr(self.instance, field, 1)) < 1:
                raise serializers.ValidationError(
                    {field: "The SLA must be at least one hour."}
                )
        return attrs


class AuditEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditEvent
        fields = (
            "id",
            "actor_id",
            "action",
            "target_type",
            "target_id",
            "created_at",
            "request_id",
        )
        read_only_fields = fields


class AuditFilterSerializer(serializers.Serializer):
    action = serializers.CharField(max_length=64, required=False)
    actor_id = serializers.IntegerField(min_value=1, required=False)
    target_type = serializers.CharField(max_length=64, required=False)
    from_time = serializers.DateTimeField(required=False)
    to_time = serializers.DateTimeField(required=False)

    def validate(self, attrs):
        start = attrs.get("from_time")
        end = attrs.get("to_time")
        if start is not None and end is not None and start > end:
            raise serializers.ValidationError(
                {"from_time": "Must be earlier than or equal to to_time."}
            )
        return attrs


class CSRFResponseSerializer(serializers.Serializer):
    detail = serializers.CharField()


class EmptySerializer(serializers.Serializer):
    pass
