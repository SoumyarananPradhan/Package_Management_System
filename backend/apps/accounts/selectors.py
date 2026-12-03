from .models import AuditEvent, Organization, User


def organization_by_slug(slug: str):
    return Organization.objects.filter(slug=slug).first()


def audit_events_for_organization(organization_id: int):
    return (
        AuditEvent.objects.filter(organization_id=organization_id)
        .select_related("actor")
        .order_by("-created_at", "-id")
    )


def organization_users(organization_id: int):
    return User.objects.filter(organization_id=organization_id)


def user_by_email_for_organization(*, organization_id: int, email: str):
    return User.objects.filter(
        organization_id=organization_id,
        email__iexact=email,
    ).first()
