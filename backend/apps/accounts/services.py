import hashlib
import secrets
from datetime import timedelta

from django.contrib.auth import authenticate
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from .audit import record_audit_event
from .models import Organization, OrganizationInvitation, User
from .selectors import organization_by_slug


def register_customer(
    *,
    email: str,
    full_name: str,
    password: str,
    organization_slug: str,
    phone: str = "",
):
    organization = organization_by_slug(organization_slug)
    if organization is None:
        raise ValueError("Organization portal not found.")
    try:
        return User.objects.create_user(
            email=email,
            password=password,
            organization=organization,
            full_name=full_name,
            phone=phone,
            role=User.Role.CUSTOMER,
        )
    except IntegrityError as exc:
        raise ValueError("A user with this email already exists.") from exc


def login_user(*, request, email: str, password: str, organization_slug: str):
    user = authenticate(request=request, username=email, password=password)
    if user is None or user.organization.slug != organization_slug:
        return None
    return user


@transaction.atomic
def register_organization(
    *,
    name: str,
    slug: str,
    email: str,
    full_name: str,
    password: str,
    phone: str = "",
    request_id: str,
):
    try:
        organization = Organization.objects.create(name=name, slug=slug)
        owner = User.objects.create_user(
            email=email,
            password=password,
            organization=organization,
            full_name=full_name,
            phone=phone,
            role=User.Role.OWNER,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {"organization": "The organization slug or email is already in use."}
        ) from exc
    record_audit_event(
        organization=organization,
        actor=owner,
        action="organization.created",
        target_type="organization",
        target_id=organization.id,
        request_id=request_id,
    )
    return owner


@transaction.atomic
def invite_member(
    *,
    inviter,
    email: str,
    role: str,
    accept_url: str,
    request_id: str,
):
    if inviter.role != User.Role.OWNER:
        raise PermissionDenied("Only organization owners may invite members.")
    if role not in (
        OrganizationInvitation.Role.OPS,
        OrganizationInvitation.Role.AGENT,
    ):
        raise ValidationError({"role": "Only OPS and AGENT may be invited."})
    normalized_email = email.strip().lower()
    if User.objects.filter(email__iexact=normalized_email).exists():
        raise ValidationError({"email": "An account already uses this email."})

    token = secrets.token_urlsafe(32)
    invitation = OrganizationInvitation.objects.create(
        organization=inviter.organization,
        email=normalized_email,
        role=role,
        token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
        invited_by=inviter,
        expires_at=timezone.now() + timedelta(days=7),
    )
    send_mail(
        subject="You are invited to Courier Tracker",
        message=f"Accept your invitation: {accept_url}?token={token}",
        from_email=None,
        recipient_list=[normalized_email],
        fail_silently=False,
    )
    record_audit_event(
        organization=inviter.organization,
        actor=inviter,
        action="invitation.created",
        target_type="invitation",
        target_id=invitation.id,
        request_id=request_id,
    )
    return invitation


@transaction.atomic
def accept_invitation(
    *,
    token: str,
    full_name: str,
    password: str,
    request_id: str,
):
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    invitation = (
        OrganizationInvitation.objects.select_for_update()
        .select_related("organization")
        .filter(token_hash=token_hash)
        .first()
    )
    if (
        invitation is None
        or invitation.accepted_at is not None
        or invitation.expires_at <= timezone.now()
    ):
        raise Http404
    try:
        user = User.objects.create_user(
            email=invitation.email,
            password=password,
            organization=invitation.organization,
            full_name=full_name,
            role=invitation.role,
        )
    except IntegrityError as exc:
        raise ValidationError(
            {"invitation": "The invited email already has an account."}
        ) from exc
    invitation.accepted_at = timezone.now()
    invitation.save(update_fields=["accepted_at"])
    record_audit_event(
        organization=invitation.organization,
        actor=user,
        action="invitation.accepted",
        target_type="user",
        target_id=user.id,
        request_id=request_id,
    )
    return user


@transaction.atomic
def change_member_role(
    *,
    owner,
    member_id: int,
    role: str,
    request_id: str,
):
    if owner.role != User.Role.OWNER:
        raise PermissionDenied("Only organization owners may change roles.")
    if role not in User.Role.values:
        raise ValidationError({"role": "Unknown role."})
    member = (
        User.objects.select_for_update()
        .filter(
            organization_id=owner.organization_id,
            pk=member_id,
        )
        .first()
    )
    if member is None:
        raise Http404
    if member.role == User.Role.OWNER and role != User.Role.OWNER:
        other_owners = User.objects.filter(
            organization_id=owner.organization_id,
            role=User.Role.OWNER,
        ).exclude(pk=member.pk)
        if not other_owners.exists():
            raise ValidationError(
                {"role": "An organization must retain at least one owner."}
            )
    if member.role == role:
        return member
    member.role = role
    member.save(update_fields=["role"])
    record_audit_event(
        organization=owner.organization,
        actor=owner,
        action="account.role_changed",
        target_type="user",
        target_id=member.id,
        request_id=request_id,
    )
    return member
