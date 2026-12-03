from django.urls import path

from .views import (
    AcceptInvitationView,
    AuditEventListView,
    CSRFView,
    LoginView,
    LogoutView,
    MemberRoleView,
    MeView,
    OrganizationInvitationView,
    RegisterOrganizationView,
    RegisterView,
)

urlpatterns = [
    path("auth/csrf", CSRFView.as_view()),
    path("auth/register", RegisterView.as_view()),
    path("auth/register-organization", RegisterOrganizationView.as_view()),
    path("auth/login", LoginView.as_view()),
    path("auth/invitations/accept", AcceptInvitationView.as_view()),
    path("auth/logout", LogoutView.as_view()),
    path("auth/me", MeView.as_view()),
    path("org/invitations", OrganizationInvitationView.as_view()),
    path("org/members/<int:member_id>/role", MemberRoleView.as_view()),
    path("org/audit-events", AuditEventListView.as_view()),
]
