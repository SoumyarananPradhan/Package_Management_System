from datetime import timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from apps.accounts.models import Organization
from apps.shipments.idempotency import idempotent_request
from apps.shipments.models import IdempotencyKey


class IdempotencyExpiryTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(
            name="Idempotency Org",
            slug="idempotency-test",
        )
        self.user = get_user_model().objects.create_user(
            email="idempotency-expiry@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Idempotency Expiry",
        )

    def test_key_older_than_24_hours_is_available_for_a_new_request(self):
        record = IdempotencyKey.objects.create(
            organization=self.organization,
            user=self.user,
            key="expired-key",
            request_hash="old-hash",
            response_status=201,
            response_body={"old": True},
        )
        IdempotencyKey.objects.filter(pk=record.pk).update(
            created_at=timezone.now() - timedelta(hours=24, seconds=1)
        )
        calls = []

        result = idempotent_request(
            user=self.user,
            key="expired-key",
            request_hash="new-hash",
            work=lambda: (calls.append(True) or 202, {"new": True}),
        )

        self.assertEqual(result, (202, {"new": True}))
        self.assertEqual(calls, [True])
        stored = IdempotencyKey.objects.get(key="expired-key")
        self.assertEqual(stored.request_hash, "new-hash")

    def test_cleanup_deletes_expired_rows_and_keeps_recent_rows(self):
        old = IdempotencyKey.objects.create(
            organization=self.organization,
            user=self.user,
            key="old-key",
            request_hash="old-hash",
            response_status=201,
            response_body={},
        )
        recent = IdempotencyKey.objects.create(
            organization=self.organization,
            user=self.user,
            key="recent-key",
            request_hash="recent-hash",
            response_status=201,
            response_body={},
        )
        IdempotencyKey.objects.filter(pk=old.pk).update(
            created_at=timezone.now() - timedelta(hours=25)
        )
        output = StringIO()

        call_command("prune_idempotency_keys", stdout=output)

        self.assertFalse(IdempotencyKey.objects.filter(pk=old.pk).exists())
        self.assertTrue(IdempotencyKey.objects.filter(pk=recent.pk).exists())
        self.assertIn("1", output.getvalue())
