from django.db.models import Q

from apps.accounts.models import User

from .models import Hub


def branches_for_user(user):
    branches = Hub.objects.all()
    if user.role in (User.Role.ADMIN, User.Role.OPS):
        return branches.order_by("code", "id")
    if user.role == User.Role.HUB_MANAGER and user.branch_id is not None:
        return branches.filter(
            Q(pk=user.branch_id) | Q(parent_hub_id=user.branch_id),
            is_active=True,
        ).order_by("code", "id")
    if user.role == User.Role.COUNTER_STAFF and user.branch_id is not None:
        return branches.filter(pk=user.branch_id, is_active=True)
    if user.role == User.Role.AGENT and user.branch_id is not None:
        return branches.filter(pk=user.branch_id, is_active=True)
    return branches.none()


def branch_for_user(*, user, branch_id: int):
    return (
        branches_for_user(user)
        .select_related("parent_hub")
        .filter(pk=branch_id)
        .first()
    )


