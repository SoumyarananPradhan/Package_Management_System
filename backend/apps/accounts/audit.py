from .models import AuditEvent


def record_audit_event(
    *,
    organization,
    actor,
    action: str,
    request_id: str,
    target_type: str = "",
    target_id: int | str | None = None,
):
    if (
        organization is not None
        and actor is not None
        and actor.organization_id != organization.id
    ):
        raise ValueError("Audit actor must belong to the event organization.")
    return AuditEvent.objects.create(
        organization=organization,
        actor=actor,
        action=action,
        target_type=target_type,
        target_id="" if target_id is None else str(target_id),
        request_id=request_id,
    )
