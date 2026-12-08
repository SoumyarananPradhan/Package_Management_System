from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.audit import record_audit_event
from apps.accounts.models import AuditEvent, Organization


class AuditLogTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Audit Org",
            slug="audit-test",
        )
        self.other_organization = Organization.objects.create(
            name="Other Org",
            slug="other-audit-test",
        )
        self.admin = user_model.objects.create_user(
            email="audit-admin@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Audit Admin",
            role=user_model.Role.ADMIN,
        )
        self.ops = user_model.objects.create_user(
            email="audit-ops@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Audit OPS",
            role=user_model.Role.OPS,
        )
        self.other_admin = user_model.objects.create_user(
            email="other-audit-admin@example.com",
            password="Strong-Password-123",
            organization=self.other_organization,
            full_name="Other Admin",
            role=user_model.Role.ADMIN,
        )
        self.client = APIClient()

    def event(self, *, organization=None, actor=None, action="ops.test", **kwargs):
        return record_audit_event(
            organization=organization or self.organization,
            actor=actor,
            action=action,
            request_id=kwargs.get("request_id", "request-test-id"),
            target_type=kwargs.get("target_type", "shipment"),
            target_id=kwargs.get("target_id", "42"),
        )

    def test_admin_reads_company_events_with_filters_and_pagination(self):
        matching = self.event(actor=self.ops, action="shipment.assigned")
        for index in range(22):
            self.event(
                actor=self.admin,
                action="shipment.cancelled" if index == 0 else "ops.test",
                target_id=index + 100,
                request_id=f"request-{index}",
            )
        self.event(
            organization=self.other_organization,
            actor=self.other_admin,
            action="shipment.assigned",
        )
        self.client.force_authenticate(self.admin)

        response = self.client.get(
            "/api/v1/admin/audit-events",
            {
                "action": "shipment.assigned",
                "actor_id": self.ops.id,
                "target_type": "shipment",
                "page_size": 10,
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], matching.id)
        self.assertNotIn("organization_id", response.data["results"][0])
        serialized = str(response.data)
        self.assertNotIn(self.ops.email, serialized)
        self.assertNotIn(self.ops.phone, serialized)

        paginated = self.client.get(
            "/api/v1/admin/audit-events",
            {"page_size": 10},
        )
        self.assertEqual(paginated.data["count"], 24)
        self.assertEqual(len(paginated.data["results"]), 10)
        self.assertIsNotNone(paginated.data["next"])

    def test_only_admins_can_read_audit_events(self):
        self.client.force_authenticate(self.ops)

        response = self.client.get("/api/v1/admin/audit-events")

        self.assertEqual(response.status_code, 403)

    def test_audit_list_query_count_does_not_grow_with_rows(self):
        self.event(actor=self.admin)
        self.client.force_authenticate(self.admin)
        with CaptureQueriesContext(connection) as one_queries:
            one_response = self.client.get("/api/v1/admin/audit-events")
        self.assertEqual(one_response.status_code, 200)

        for index in range(15):
            self.event(actor=self.admin, request_id=f"more-{index}")
        with CaptureQueriesContext(connection) as many_queries:
            many_response = self.client.get("/api/v1/admin/audit-events")
        self.assertEqual(many_response.status_code, 200)
        self.assertLessEqual(len(many_queries), len(one_queries) + 1)

    def test_event_cannot_be_updated_or_deleted_through_application_queryset(self):
        event = self.event(actor=self.admin)

        event.action = "changed"
        with self.assertRaises(RuntimeError):
            event.save()
        with self.assertRaises(RuntimeError):
            AuditEvent.objects.filter(pk=event.pk).update(action="changed")
        with self.assertRaises(RuntimeError):
            AuditEvent.objects.filter(pk=event.pk).delete()
        with self.assertRaises(RuntimeError):
            event.delete()

        event.refresh_from_db()
        self.assertEqual(event.action, "ops.test")

    def test_retention_command_purges_only_events_older_than_365_days(self):
        with patch(
            "django.utils.timezone.now",
            return_value=timezone.now() - timedelta(days=366),
        ):
            old_event = self.event(actor=self.admin, request_id="old")
            recent_event = self.event(actor=self.admin, request_id="recent")
        output = []

        call_command(
            "purge_audit_events",
            stdout=type("Output", (), {"write": output.append})(),
        )

        self.assertFalse(AuditEvent.objects.filter(pk=old_event.pk).exists())
        self.assertTrue(AuditEvent.objects.filter(pk=recent_event.pk).exists())
        self.assertIn("1", "".join(output))

    def test_unknown_login_failure_is_recorded_without_email_or_tenant_leak(self):
        response = self.client.post(
            "/api/v1/auth/login",
            {
                "email": "not-registered@example.com",
                "organization_slug": self.organization.slug,
                "password": "Wrong-Password-123",
            },
            format="json",
        )

        event = AuditEvent.objects.get(action="auth.login.failed")
        self.assertEqual(response.status_code, 400)
        self.assertIsNone(event.organization_id)
        self.assertIsNone(event.actor_id)
        self.assertEqual(event.target_id, "")
        self.assertNotIn("not-registered@example.com", str(event.__dict__))
        self.assertEqual(response["X-Request-ID"], event.request_id)

    def test_staff_role_change_is_audited(self):
        self.client.force_authenticate(self.admin)
        role_response = self.client.patch(
            f"/api/v1/admin/staff/{self.ops.id}",
            {"role": "FINANCE", "branch": None},
            format="json",
        )
        self.assertEqual(role_response.status_code, 200)
        self.assertTrue(
            AuditEvent.objects.filter(
                actor=self.admin,
                action="account.branch_role_changed",
                target_id=str(self.ops.id),
            ).exists()
        )
