from django.urls import path

from .views import (
    AuditEventListView,
    CompanySettingsView,
    CSRFView,
    LoginView,
    LogoutView,
    MeView,
    RegisterView,
    StaffAssignmentView,
    StaffListView,
)

urlpatterns = [
    path("auth/csrf", CSRFView.as_view()),
    path("auth/register", RegisterView.as_view()),
    path("auth/login", LoginView.as_view()),
    path("auth/logout", LogoutView.as_view()),
    path("auth/me", MeView.as_view()),
    path("admin/company-settings", CompanySettingsView.as_view()),
    path("admin/staff", StaffListView.as_view()),
    path("admin/staff/<int:member_id>", StaffAssignmentView.as_view()),
    path("admin/audit-events", AuditEventListView.as_view()),
]
