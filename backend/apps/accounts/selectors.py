from .models import AuditEvent, User


def audit_events():
    return AuditEvent.objects.select_related("actor").order_by(
        "-created_at",
        "-id",
    )


def staff_users():
    return (
        User.objects.exclude(role=User.Role.CUSTOMER)
        .select_related("branch")
        .order_by("email")
    )


def user_by_email(email: str):
    return User.objects.filter(email__iexact=email).first()
