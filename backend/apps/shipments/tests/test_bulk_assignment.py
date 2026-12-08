import threading

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.test import TestCase, TransactionTestCase
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.shipments.idempotency import idempotent_request
from apps.shipments.models import Assignment, Shipment
from apps.shipments.services import (
    StaleAssignment,
    assign_shipment,
    bulk_assign_shipments,
)
from apps.tracking.models import AgentProfile, Hub


class BulkAssignmentSetupMixin:
    def setUp(self):
        super().setUp()
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Bulk Org",
            slug="bulk-test",
        )
        self.customer = user_model.objects.create_user(
            email="bulk-customer@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Bulk Customer",
        )
        self.ops = user_model.objects.create_user(
            email="bulk-ops@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Bulk OPS",
            role=user_model.Role.OPS,
        )
        self.agent = user_model.objects.create_user(
            email="bulk-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Bulk Agent",
            role=user_model.Role.AGENT,
        )
        self.hub = Hub.objects.create(
            organization=self.organization,
            code="BUL",
            name="Bulk Hub",
            city="Bulk City",
            pincode_prefix="501",
            lat="17.385000",
            lng="78.486700",
        )
        self.agent.branch = self.hub
        self.agent.save(update_fields=["branch"])
        AgentProfile.objects.create(
            organization=self.organization,
            user=self.agent,
            hub=self.hub,
        )
        self.client = APIClient()

    def make_shipment(self, tracking_number, status=Shipment.Status.CREATED):
        return Shipment.objects.create(
            organization=self.organization,
            tracking_number=tracking_number,
            customer=self.customer,
            status=status,
            sender_name="Sender",
            sender_phone="999",
            sender_address="Sender",
            sender_pincode="501001",
            recipient_name="Recipient",
            recipient_phone="888",
            recipient_address="Recipient",
            recipient_pincode="501002",
            origin_hub=self.hub,
            destination_hub=self.hub,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=5000,
        )

    def request_body(self, shipments):
        return {
            "kind": Assignment.Kind.PICKUP,
            "agent_id": self.agent.id,
            "items": [
                {"shipment_id": shipment.id, "replaces_assignment_id": None}
                for shipment in shipments
            ],
        }


class BulkAssignmentApiTests(BulkAssignmentSetupMixin, TestCase):
    def test_partial_failure_is_saved_and_replayed(self):
        valid = self.make_shipment("CTBULK00000001")
        invalid = self.make_shipment(
            "CTBULK00000002",
            status=Shipment.Status.IN_TRANSIT,
        )
        self.client.force_authenticate(self.ops)
        body = self.request_body([valid, invalid])

        first = self.client.post(
            "/api/v1/ops/assignments/bulk",
            body,
            format="json",
            HTTP_IDEMPOTENCY_KEY="bulk-partial-key",
        )
        replay = self.client.post(
            "/api/v1/ops/assignments/bulk",
            body,
            format="json",
            HTTP_IDEMPOTENCY_KEY="bulk-partial-key",
        )

        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.data, replay.data)
        self.assertEqual(
            [item["ok"] for item in first.data["results"]],
            [True, False],
        )
        self.assertEqual(
            first.data["results"][1]["error"]["code"],
            "illegal_transition",
        )
        valid.refresh_from_db()
        invalid.refresh_from_db()
        self.assertEqual(valid.status, Shipment.Status.PICKUP_ASSIGNED)
        self.assertEqual(invalid.status, Shipment.Status.IN_TRANSIT)
        self.assertEqual(
            Assignment.objects.filter(status=Assignment.Status.ACTIVE).count(),
            1,
        )

    def test_requires_ops_idempotency_key_and_unique_shipment_ids(self):
        shipment = self.make_shipment("CTBULK00000003")
        body = self.request_body([shipment])
        for user in (self.customer, self.agent):
            self.client.force_authenticate(user)
            denied = self.client.post(
                "/api/v1/ops/assignments/bulk",
                body,
                format="json",
                HTTP_IDEMPOTENCY_KEY=f"denied-{user.id}",
            )
            self.assertEqual(denied.status_code, 403)

        self.client.force_authenticate(self.ops)
        missing_key = self.client.post(
            "/api/v1/ops/assignments/bulk",
            body,
            format="json",
        )
        self.assertEqual(missing_key.status_code, 400)
        duplicate_body = self.request_body([shipment, shipment])
        duplicate = self.client.post(
            "/api/v1/ops/assignments/bulk",
            duplicate_body,
            format="json",
            HTTP_IDEMPOTENCY_KEY="duplicate-key",
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertFalse(
            self.ops.idempotency_keys.filter(key="duplicate-key").exists()
        )

    def test_rejects_more_than_fifty_items(self):
        self.client.force_authenticate(self.ops)
        response = self.client.post(
            "/api/v1/ops/assignments/bulk",
            {
                "kind": Assignment.Kind.PICKUP,
                "agent_id": self.agent.id,
                "items": [
                    {"shipment_id": index, "replaces_assignment_id": None}
                    for index in range(1, 52)
                ],
            },
            format="json",
            HTTP_IDEMPOTENCY_KEY="too-many-key",
        )
        self.assertEqual(response.status_code, 400)


class BulkAndSingleAssignmentConcurrencyTests(
    BulkAssignmentSetupMixin,
    TransactionTestCase,
):
    reset_sequences = True

    def test_bulk_and_single_assignment_finish_without_deadlock(self):
        first = self.make_shipment("CTBULKRACE0001")
        second = self.make_shipment("CTBULKRACE0002")
        barrier = threading.Barrier(2)
        outcomes = []

        def bulk_worker():
            close_old_connections()
            try:
                barrier.wait()

                def work():
                    return 200, bulk_assign_shipments(
                        items=[
                            {
                                "shipment_id": second.id,
                                "replaces_assignment_id": None,
                            },
                            {
                                "shipment_id": first.id,
                                "replaces_assignment_id": None,
                            },
                        ],
                        agent_id=self.agent.id,
                        kind=Assignment.Kind.PICKUP,
                        assigned_by=self.ops,
                    )

                outcomes.append(
                    (
                        "bulk",
                        idempotent_request(
                            user=self.ops,
                            key="bulk-race-key",
                            request_hash="c" * 64,
                            work=work,
                        ),
                    )
                )
            except Exception as exc:
                outcomes.append(("bulk-error", exc.__class__.__name__))
            finally:
                close_old_connections()

        def single_worker():
            close_old_connections()
            try:
                barrier.wait()
                assignment = assign_shipment(
                    shipment_id=second.id,
                    agent_id=self.agent.id,
                    kind=Assignment.Kind.PICKUP,
                    assigned_by=self.ops,
                    replaces_assignment_id=None,
                )
                outcomes.append(("single", assignment.id))
            except Exception as exc:
                if isinstance(exc, StaleAssignment):
                    outcomes.append(("single-stale", exc.__class__.__name__))
                else:
                    outcomes.append(("single-error", exc.__class__.__name__))
            finally:
                close_old_connections()

        threads = [
            threading.Thread(target=bulk_worker),
            threading.Thread(target=single_worker),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=10)

        self.assertFalse(any(thread.is_alive() for thread in threads))
        self.assertEqual(len(outcomes), 2, outcomes)
        self.assertEqual(
            {name for name, _result in outcomes} & {"bulk", "bulk-error"},
            {"bulk"},
            outcomes,
        )
        self.assertNotIn("single-error", {name for name, _result in outcomes})
        bulk_result = next(result for name, result in outcomes if name == "bulk")
        self.assertTrue(any(item["ok"] for item in bulk_result[1]["results"]))
        self.assertEqual(
            Assignment.objects.filter(
                shipment=second,
                kind=Assignment.Kind.PICKUP,
                status=Assignment.Status.ACTIVE,
            ).count(),
            1,
        )
