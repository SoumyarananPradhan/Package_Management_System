import os
import threading
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from apps.accounts.models import Organization
from apps.notifications.services import (
    claim_due_messages,
    dispatch_outbox_batch,
    send_outbox_message,
)
from apps.shipments.models import OutboxMessage, Shipment
from apps.shipments.services import derive_delivery_otp
from apps.tracking.models import Hub


class NotificationSetupMixin:
    def setUp(self):
        super().setUp()
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Notification Org",
            slug="notification-test",
        )
        self.customer = user_model.objects.create_user(
            email="notify@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Notify Customer",
        )
        self.hub = Hub.objects.create(
            organization=self.organization,
            code="HYD",
            name="Hyderabad",
            city="Hyderabad",
            pincode_prefix="500",
            lat="17.385000",
            lng="78.486700",
        )
        self.shipment = Shipment.objects.create(
            organization=self.organization,
            tracking_number="CTNOTIFY000001",
            customer=self.customer,
            status=Shipment.Status.CREATED,
            sender_name="Sender",
            sender_phone="999",
            sender_address="Address",
            sender_pincode="500001",
            recipient_name="Recipient",
            recipient_phone="888",
            recipient_address="Address",
            recipient_pincode="500002",
            origin_hub=self.hub,
            destination_hub=self.hub,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=5000,
        )


class OutboxDispatchTests(NotificationSetupMixin, TestCase):
    def test_successful_transition_writes_event_and_outbox_in_transaction(self):
        from apps.accounts.models import User
        from apps.shipments.models import Assignment
        from apps.shipments.services import transition_shipment
        from apps.tracking.models import AgentProfile, TrackingEvent

        agent = get_user_model().objects.create_user(
            email="outbox-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Outbox Agent",
            role=User.Role.AGENT,
        )
        AgentProfile.objects.create(
            organization=self.organization,
            user=agent,
            hub=self.hub,
        )
        self.shipment.status = Shipment.Status.IN_TRANSIT
        self.shipment.save(update_fields=["status"])
        Assignment.objects.create(
            organization=self.organization,
            shipment=self.shipment,
            agent=agent,
            kind=Assignment.Kind.DELIVERY,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.customer,
        )
        os.environ["OTP_SECRET"] = "test-otp-secret"

        result = transition_shipment(
            shipment_id=self.shipment.id,
            actor=agent,
            to_status=Shipment.Status.OUT_FOR_DELIVERY,
            data={},
        )

        self.assertTrue(result["ok"])
        self.assertEqual(
            OutboxMessage.objects.filter(shipment=self.shipment).count(),
            1,
        )
        self.assertEqual(
            TrackingEvent.objects.filter(shipment=self.shipment).count(),
            1,
        )
        message = OutboxMessage.objects.get(shipment=self.shipment)
        with patch.dict(os.environ, {"OTP_SECRET": "test-otp-secret"}):
            otp = derive_delivery_otp(self.shipment)
            self.assertNotIn("delivery_otp", message.payload)
            with self.assertLogs("apps.notifications.services", level="INFO") as logs:
                with override_settings(NOTIFICATION_CHANNEL="console"):
                    send_outbox_message(message)
        self.assertNotIn(otp, "\n".join(logs.output))
    def test_retry_backoff_then_failed_at_attempt_five(self):
        row = OutboxMessage.objects.create(
            organization=self.organization,
            event_type="shipment.delivered",
            shipment=self.shipment,
            payload={
                "shipment_id": self.shipment.id,
                "tracking_number": self.shipment.tracking_number,
                "to_status": "DELIVERED",
            },
        )
        with patch(
            "apps.notifications.services.send_outbox_message",
            side_effect=RuntimeError("mail down"),
        ):
            for _ in range(5):
                row.refresh_from_db()
                if row.status == OutboxMessage.Status.PENDING:
                    row.available_at = timezone.now()
                    row.save(update_fields=["available_at"])
                    dispatch_outbox_batch(
                        organization_id=self.organization.id,
                        limit=10,
                    )
        row.refresh_from_db()
        self.assertEqual(row.status, OutboxMessage.Status.FAILED)
        self.assertEqual(row.attempts, 5)
        self.assertTrue(row.last_error)

    def test_send_success_marks_sent(self):
        row = OutboxMessage.objects.create(
            organization=self.organization,
            event_type="shipment.created",
            shipment=self.shipment,
            payload={
                "shipment_id": self.shipment.id,
                "tracking_number": self.shipment.tracking_number,
            },
        )
        with patch("apps.notifications.services.send_outbox_message"):
            dispatch_outbox_batch(
                organization_id=self.organization.id,
                limit=10,
            )
        row.refresh_from_db()
        self.assertEqual(row.status, OutboxMessage.Status.SENT)
        self.assertIsNotNone(row.sent_at)

    def test_failed_transition_creates_no_outbox_row(self):
        before = OutboxMessage.objects.count()
        from apps.shipments.services import IllegalTransition, transition_shipment

        with self.assertRaises(IllegalTransition):
            transition_shipment(
                shipment_id=self.shipment.id,
                actor=self.customer,
                to_status="DELIVERED",
                data={"otp": "123456"},
            )
        self.assertEqual(OutboxMessage.objects.count(), before)


class OutboxConcurrencyTests(NotificationSetupMixin, TransactionTestCase):
    reset_sequences = True

    def test_concurrent_dispatchers_claim_disjoint_rows(self):
        for index in range(2):
            OutboxMessage.objects.create(
                organization=self.organization,
                event_type="shipment.created",
                shipment=self.shipment,
                payload={"shipment_id": self.shipment.id, "index": index},
            )
        claimed = []

        def worker():
            close_old_connections()
            try:
                ids = claim_due_messages(
                    organization_id=self.organization.id,
                    limit=2,
                )
                claimed.append(ids)
            finally:
                close_old_connections()

        threads = [
            threading.Thread(target=worker),
            threading.Thread(target=worker),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        flattened = [message_id for batch in claimed for message_id in batch]
        self.assertEqual(len(flattened), 2)
        self.assertEqual(len(set(flattened)), 2)
