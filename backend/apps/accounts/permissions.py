from rest_framework.permissions import BasePermission

from .models import User


class RolePermission(BasePermission):
    roles = frozenset()

    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in self.roles
        )


class IsAdmin(RolePermission):
    roles = frozenset({User.Role.ADMIN})


class IsCustomer(RolePermission):
    roles = frozenset({User.Role.CUSTOMER})


class IsAgent(RolePermission):
    roles = frozenset({User.Role.AGENT})


class IsOps(RolePermission):
    roles = frozenset({User.Role.ADMIN, User.Role.OPS})


class CanViewBranches(RolePermission):
    roles = frozenset(
        {
            User.Role.ADMIN,
            User.Role.HUB_MANAGER,
            User.Role.COUNTER_STAFF,
            User.Role.OPS,
            User.Role.AGENT,
        }
    )
