from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import AuditEvent, OrganizationInvitation, User


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "full_name", "phone", "role", "organization_id")
        read_only_fields = ("id", "email", "role", "organization_id")


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    organization_slug = serializers.SlugField(max_length=80)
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
    organization_slug = serializers.SlugField(max_length=80)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value):
        return value.strip().lower()


class RegisterOrganizationSerializer(serializers.Serializer):
    organization_name = serializers.CharField(max_length=150)
    organization_slug = serializers.SlugField(max_length=80)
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


class OrganizationInvitationSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=OrganizationInvitation.Role.choices)

    def validate_email(self, value):
        return value.strip().lower()


class AcceptInvitationSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=128, write_only=True)
    full_name = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_password(self, value):
        try:
            password_validation.validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value


class RoleChangeSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=User.Role.choices)


class AuditEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditEvent
        fields = (
            "id",
            "actor_id",
            "action",
            "target_type",
            "target_id",
            "organization_id",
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
