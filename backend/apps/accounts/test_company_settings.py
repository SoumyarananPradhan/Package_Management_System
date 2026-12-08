from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import CompanySettings
from apps.tracking.models import Branch


class CompanySettingsApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.admin = user_model.objects.create_user(
            email="settings-admin@example.com",
            password="Strong-Password-123",
            full_name="Settings Admin",
            role=user_model.Role.ADMIN,
        )
        self.ops = user_model.objects.create_user(
            email="settings-ops@example.com",
            password="Strong-Password-123",
            full_name="Settings OPS",
            role=user_model.Role.OPS,
        )
        self.hub = Branch.objects.create(
            branch_type=Branch.Type.HUB,
            code="SET-HUB",
            name="Settings Hub",
            city="Test City",
            pincode_prefix="610",
            address="1 Settings Road",
            lat="13.000000",
            lng="80.000000",
        )
        self.service_point = Branch.objects.create(
            branch_type=Branch.Type.SERVICE_POINT,
            parent_hub=self.hub,
            code="SET-SP",
            name="Settings Counter",
            city="Test City",
            pincode_prefix="611",
            address="2 Settings Road",
            lat="13.010000",
            lng="80.010000",
        )
        self.client = APIClient()

    def test_settings_are_singleton_and_have_approved_defaults(self):
        settings = CompanySettings.get_solo()

        self.assertEqual(settings.pk, 1)
        self.assertEqual(settings.pickup_sla_hours, 4)
        self.assertEqual(settings.hub_dispatch_sla_hours, 6)
        self.assertEqual(settings.out_for_delivery_sla_hours, 12)
        self.assertEqual(settings.discrepancy_threshold_paise, 5000)
        self.assertTrue(
            CompanySettings.objects.filter(pk=1).exists()
        )
        with self.assertRaises(ValidationError):
            CompanySettings(pk=2).save()

    def test_admin_can_update_settings_and_ops_is_denied(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(
            "/api/v1/admin/company-settings",
            {"pickup_sla_hours": 5, "require_staff_totp": False},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        settings = CompanySettings.get_solo()
        self.assertEqual(settings.pickup_sla_hours, 5)
        self.assertFalse(settings.require_staff_totp)

        self.client.force_authenticate(self.ops)
        denied = self.client.patch(
            "/api/v1/admin/company-settings",
            {"pickup_sla_hours": 7},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)

    def test_admin_can_assign_staff_role_and_branch(self):
        user_model = get_user_model()
        staff = user_model.objects.create_user(
            email="settings-staff@example.com",
            password="Strong-Password-123",
            full_name="Settings Staff",
            role=user_model.Role.OPS,
        )
        self.client.force_authenticate(self.admin)

        response = self.client.patch(
            f"/api/v1/admin/staff/{staff.id}",
            {
                "role": user_model.Role.COUNTER_STAFF,
                "branch": self.service_point.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        staff.refresh_from_db()
        self.assertEqual(staff.role, user_model.Role.COUNTER_STAFF)
        self.assertEqual(staff.branch_id, self.service_point.id)

    def test_staff_role_must_match_branch_type(self):
        user_model = get_user_model()
        staff = user_model.objects.create_user(
            email="settings-manager@example.com",
            password="Strong-Password-123",
            full_name="Settings Manager",
            role=user_model.Role.OPS,
        )
        self.client.force_authenticate(self.admin)

        response = self.client.patch(
            f"/api/v1/admin/staff/{staff.id}",
            {
                "role": user_model.Role.HUB_MANAGER,
                "branch": self.service_point.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
