from django.contrib.auth import authenticate
from django.db import IntegrityError, transaction
from django.http import Http404
from rest_framework.exceptions import ValidationError

from .audit import record_audit_event
from .models import User


def register_customer(
    *,
    email: str,
    full_name: str,
    password: str,
    phone: str = "",
):
    if User.objects.filter(email__iexact=email).exists():
        raise ValidationError(
            {"email": "A user with this email already exists."}
        )
    try:
        return User.objects.create_user(
            email=email,
            password=password,
            full_name=full_name,
            phone=phone,
            role=User.Role.CUSTOMER,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {"email": "A user with this email already exists."}
        ) from exc


def login_user(*, request, email: str, password: str):
    return authenticate(request=request, username=email, password=password)


@transaction.atomic
def assign_staff_role(
    *,
    actor,
    member_id: int,
    role: str,
    branch,
    request_id: str,
):
    member = User.objects.select_for_update().filter(pk=member_id).first()
    if member is None or member.role == User.Role.CUSTOMER:
        raise Http404

    if (
        member.role == User.Role.ADMIN
        and role != User.Role.ADMIN
        and not User.objects.filter(
            role=User.Role.ADMIN,
            is_active=True,
        ).exclude(pk=member.pk).exists()
    ):
        raise ValidationError(
            {"role": "The company must retain at least one active ADMIN."}
        )

    if member.role == role and member.branch_id == getattr(branch, "id", None):
        return member

    member.role = role
    member.branch = branch
    member.save(update_fields=["role", "branch"])
    record_audit_event(
        organization=None,
        actor=actor,
        action="account.branch_role_changed",
        target_type="user",
        target_id=member.id,
        request_id=request_id,
    )
    return member
