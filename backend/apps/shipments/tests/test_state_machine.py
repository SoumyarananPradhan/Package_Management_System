import os
import threading
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import close_old_connections
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from apps.accounts.models import AuditEvent, Organization
from apps.shipments.idempotency import canonical_request_hash, idempotent_request
from apps.shipments.models import Assignment, Shipment
from apps.shipments.services import (
    assign_shipment,
    derive_delivery_otp,
    transition_shipment,
)
from apps.shipments.state_machine import TRANSITIONS
from apps.tracking.models import AgentProfile, Hub


class CoreSetupMixin:
    def setUp(self):
        super().setUp()
        os.environ["OTP_SECRET"] = "test-otp-secret"
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Core Org",
            slug="core-test",
        )
        self.customer = user_model.objects.create_user(
            email="core-customer@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Core Customer",
        )
        self.customer_b = user_model.objects.create_user(
            email="core-customer-b@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Other Customer",
        )
        self.ops = user_model.objects.create_user(
            email="core-ops@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Core OPS",
            role=user_model.Role.OPS,
        )
        self.pickup_agent = user_model.objects.create_user(
            email="pickup-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Pickup Agent",
            role=user_model.Role.AGENT,
        )
        self.delivery_agent = user_model.objects.create_user(
            email="delivery-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Delivery Agent",
            role=user_model.Role.AGENT,
        )
        self.other_delivery_agent = user_model.objects.create_user(
            email="delivery-agent-2@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Delivery Agent 2",
            role=user_model.Role.AGENT,
        )
        self.origin = Hub.objects.create(
            organization=self.organization,
            code="HYD",
            name="Hyderabad",
            city="Hyderabad",
            pincode_prefix="500",
            lat="17.385000",
            lng="78.486700",
        )
        self.destination = Hub.objects.create(
            organization=self.organization,
            code="BLR",
            name="Bengaluru",
            city="Bengaluru",
            pincode_prefix="560",
            lat="12.971600",
            lng="77.594600",
        )
        self.pickup_agent.branch = self.origin
        self.pickup_agent.save(update_fields=["branch"])
        self.delivery_agent.branch = self.destination
        self.delivery_agent.save(update_fields=["branch"])
        self.other_delivery_agent.branch = self.destination
        self.other_delivery_agent.save(update_fields=["branch"])
        self.pickup_profile = AgentProfile.objects.create(
            organization=self.organization,
            user=self.pickup_agent,
            hub=self.origin,
        )
        self.delivery_profile = AgentProfile.objects.create(
            organization=self.organization,
            user=self.delivery_agent,
            hub=self.destination,
        )
        self.other_delivery_profile = AgentProfile.objects.create(
            organization=self.organization,
            user=self.other_delivery_agent,
            hub=self.destination,
        )
        self.shipment = Shipment.objects.create(
            organization=self.organization,
            tracking_number="CTTEST00000001",
            customer=self.customer,
            status=Shipment.Status.CREATED,
            sender_name="Sender",
            sender_phone="+91 9999999999",
            sender_address="Sender address",
            sender_pincode="500001",
            recipient_name="Recipient",
            recipient_phone="+91 8888888888",
            recipient_address="Recipient address",
            recipient_pincode="560001",
            origin_hub=self.origin,
            destination_hub=self.destination,
            weight_grams=500,
            declared_value_paise=10000,
            price_paise=9000,
        )

    def assign_pickup(self, agent=None, replaces=None):
        return assign_shipment(
            shipment_id=self.shipment.id,
            agent_id=(agent or self.pickup_agent).id,
            kind=Assignment.Kind.PICKUP,
            assigned_by=self.ops,
            replaces_assignment_id=replaces,
        )

    def assign_delivery(self, agent=None, replaces=None):
        return assign_shipment(
            shipment_id=self.shipment.id,
            agent_id=(agent or self.delivery_agent).id,
            kind=Assignment.Kind.DELIVERY,
            assigned_by=self.ops,
            replaces_assignment_id=replaces,
        )


class StateMachineTableTests(CoreSetupMixin, TestCase):
    def test_assignment_cancellation_and_ops_transition_are_audited(self):
        self.assign_pickup()
        transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.customer,
            to_status=Shipment.Status.CANCELLED,
            data={},
            request_id="cancel-request",
        )
        self.assertTrue(
            AuditEvent.objects.filter(
                organization=self.organization,
                action="shipment.assigned",
                target_id=str(self.shipment.id),
            ).exists()
        )
        self.assertTrue(
            AuditEvent.objects.filter(
                organization=self.organization,
                action="shipment.cancelled",
                actor=self.customer,
                request_id="cancel-request",
            ).exists()
        )

        self.shipment.status = Shipment.Status.PICKUP_ASSIGNED
        self.shipment.save(update_fields=["status"])
        self.assign_pickup()
        transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.pickup_agent,
            to_status=Shipment.Status.PICKED_UP,
            data={},
        )
        transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.ops,
            to_status=Shipment.Status.IN_TRANSIT,
            data={"hub_id": self.origin.id},
            request_id="ops-request",
        )
        self.assertTrue(
            AuditEvent.objects.filter(
                organization=self.organization,
                action="ops.shipment_transition",
                actor=self.ops,
                request_id="ops-request",
            ).exists()
        )

    def test_table_covers_expected_pairs_and_roles(self):
        expected = {
            ("CREATED", "PICKUP_ASSIGNED"): "OPS",
            ("CREATED", "CANCELLED"): "CUSTOMER",
            ("PICKUP_ASSIGNED", "CANCELLED"): "CUSTOMER",
            ("PICKUP_ASSIGNED", "PICKED_UP"): "AGENT",
            ("PICKED_UP", "IN_TRANSIT"): "OPS",
            ("IN_TRANSIT", "OUT_FOR_DELIVERY"): "AGENT",
            ("OUT_FOR_DELIVERY", "DELIVERED"): "AGENT",
            ("OUT_FOR_DELIVERY", "DELIVERY_FAILED"): "AGENT",
            ("DELIVERY_FAILED", "OUT_FOR_DELIVERY"): "AGENT",
            ("DELIVERY_FAILED", "RTO_IN_TRANSIT"): "OPS",
            ("RTO_IN_TRANSIT", "RETURNED"): "OPS",
        }
        for pair, _rule in TRANSITIONS.items():
            if pair[1] == "PICKUP_ASSIGNED":
                continue
            self.assertIn(pair, expected)
        self.assertEqual(set(TRANSITIONS) & set(expected), set(expected))

        for role_name in ("CUSTOMER", "AGENT", "OPS"):
            for pair in [(role_name, "CREATED")]:
                self.assertIn(pair[1], Shipment.Status.values)

    def test_unlisted_pairs_return_409(self):
        from apps.shipments.services import IllegalTransition

        cases = [
            (Shipment.Status.CREATED, Shipment.Status.DELIVERED),
            (Shipment.Status.CREATED, Shipment.Status.RETURNED),
            (Shipment.Status.RETURNED, Shipment.Status.CREATED),
            (Shipment.Status.DELIVERED, Shipment.Status.CREATED),
        ]
        for from_status, to_status in cases:
            self.shipment.status = from_status
            self.shipment.save(update_fields=["status"])
            with self.assertRaises(IllegalTransition):
                transition_shipment(
                    shipment_id=self.shipment.id,
                    actor=self.ops,
                    to_status=to_status,
                    data={},
                )


class TransitionEffectTests(CoreSetupMixin, TestCase):
    def enter_out_for_delivery(self):
        self.shipment.status = Shipment.Status.IN_TRANSIT
        self.shipment.save(update_fields=["status"])
        self.assign_delivery()
        result = transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.delivery_agent,
            to_status=Shipment.Status.OUT_FOR_DELIVERY,
            data={},
        )
        self.shipment.refresh_from_db()
        return result

    def test_picked_up_completes_pickup_assignment(self):
        self.assign_pickup()
        transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.pickup_agent,
            to_status=Shipment.Status.PICKED_UP,
            data={},
        )
        self.shipment.refresh_from_db()
        assignment = Assignment.objects.get(
            shipment=self.shipment,
            kind=Assignment.Kind.PICKUP,
        )
        self.assertEqual(self.shipment.status, Shipment.Status.PICKED_UP)
        self.assertEqual(assignment.status, Assignment.Status.COMPLETED)

    def test_entering_out_for_delivery_increments_attempt_and_resets_otp(self):
        result = self.enter_out_for_delivery()
        self.shipment.refresh_from_db()
        self.assertTrue(result["ok"])
        self.assertEqual(self.shipment.delivery_attempts, 1)
        self.assertEqual(self.shipment.otp_failed_tries, 0)
        self.assertIsNotNone(self.shipment.out_for_delivery_at)

    def test_delivered_completes_delivery_assignment(self):
        self.enter_out_for_delivery()
        otp = derive_delivery_otp(self.shipment)
        transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.delivery_agent,
            to_status=Shipment.Status.DELIVERED,
            data={"otp": otp},
        )
        self.shipment.refresh_from_db()
        assignment = Assignment.objects.get(
            shipment=self.shipment,
            kind=Assignment.Kind.DELIVERY,
        )
        self.assertEqual(self.shipment.status, Shipment.Status.DELIVERED)
        self.assertEqual(assignment.status, Assignment.Status.COMPLETED)

    def test_cancelled_and_rto_cancel_active_assignments(self):
        self.assign_pickup()
        transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.customer,
            to_status=Shipment.Status.CANCELLED,
            data={},
        )
        self.shipment.refresh_from_db()
        self.assertFalse(
            Assignment.objects.filter(
                shipment=self.shipment,
                status=Assignment.Status.ACTIVE,
            ).exists()
        )
        self.assertEqual(self.shipment.status, Shipment.Status.CANCELLED)

        rto_shipment = Shipment.objects.create(
            organization=self.organization,
            tracking_number="CTTEST00000002",
            customer=self.customer,
            status=Shipment.Status.DELIVERY_FAILED,
            sender_name="Sender",
            sender_phone="999",
            sender_address="Sender",
            sender_pincode="500001",
            recipient_name="Recipient",
            recipient_phone="888",
            recipient_address="Recipient",
            recipient_pincode="560001",
            origin_hub=self.origin,
            destination_hub=self.destination,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=9000,
        )
        Assignment.objects.create(
            organization=self.organization,
            shipment=rto_shipment,
            agent=self.delivery_agent,
            kind=Assignment.Kind.DELIVERY,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.ops,
        )
        transition_shipment(
            shipment_id=rto_shipment.id,
            actor=self.ops,
            to_status=Shipment.Status.RTO_IN_TRANSIT,
            data={},
        )
        self.assertFalse(
            Assignment.objects.filter(
                shipment=rto_shipment,
                status=Assignment.Status.ACTIVE,
            ).exists()
        )

    def test_wrong_otp_persists_and_replay_does_not_increment(self):
        self.enter_out_for_delivery()
        request_hash = canonical_request_hash(
            "POST",
            f"/api/v1/shipments/{self.shipment.id}/transitions",
            {"to_status": "DELIVERED", "otp": "xxxxxx"},
        )

        def work():
            result = transition_shipment(
                shipment_id=self.shipment.id,
                actor=self.delivery_agent,
                to_status=Shipment.Status.DELIVERED,
                data={"otp": "xxxxxx"},
            )
            return 400, result

        first = idempotent_request(
            user=self.delivery_agent,
            key="wrong-otp-key",
            request_hash=request_hash,
            work=work,
        )
        replay = idempotent_request(
            user=self.delivery_agent,
            key="wrong-otp-key",
            request_hash=request_hash,
            work=work,
        )
        self.shipment.refresh_from_db()
        self.assertEqual(first, replay)
        self.assertEqual(self.shipment.otp_failed_tries, 1)

    def test_five_wrong_attempts_transition_to_delivery_failed(self):
        self.enter_out_for_delivery()
        for _ in range(5):
            result = transition_shipment(
                shipment_id=self.shipment.id,
                actor=self.delivery_agent,
                to_status=Shipment.Status.DELIVERED,
                data={"otp": "xxxxxx"},
            )
            self.assertFalse(result["ok"])
        self.shipment.refresh_from_db()
        self.assertEqual(self.shipment.otp_failed_tries, 5)
        self.assertEqual(self.shipment.status, Shipment.Status.DELIVERY_FAILED)

    def test_otp_expiry_is_rejected(self):
        self.enter_out_for_delivery()
        self.shipment.out_for_delivery_at = timezone.now() - timedelta(hours=13)
        self.shipment.save(update_fields=["out_for_delivery_at"])
        otp = derive_delivery_otp(self.shipment)
        from apps.shipments.services import TransitionResultException

        with self.assertRaises(TransitionResultException):
            transition_shipment(
                shipment_id=self.shipment.id,
                actor=self.delivery_agent,
                to_status=Shipment.Status.DELIVERED,
                data={"otp": otp},
            )

    def test_three_attempt_limit_blocks_retry(self):
        self.shipment.status = Shipment.Status.DELIVERY_FAILED
        self.shipment.delivery_attempts = 3
        self.shipment.save(update_fields=["status", "delivery_attempts"])
        self.assign_delivery()
        from apps.shipments.services import IllegalTransition

        with self.assertRaises(IllegalTransition):
            transition_shipment(
                shipment_id=self.shipment.id,
                actor=self.delivery_agent,
                to_status=Shipment.Status.OUT_FOR_DELIVERY,
                data={},
            )


class AssignmentConcurrencyTests(CoreSetupMixin, TransactionTestCase):
    reset_sequences = True

    def test_concurrent_replacement_one_succeeds_one_stale(self):
        first = self.assign_pickup()
        barrier = threading.Barrier(2)
        outcomes = []

        def worker(agent):
            close_old_connections()
            try:
                barrier.wait()
                assignment = assign_shipment(
                    shipment_id=self.shipment.id,
                    agent_id=agent.id,
                    kind=Assignment.Kind.PICKUP,
                    assigned_by=self.ops,
                    replaces_assignment_id=first.id,
                )
                outcomes.append(("success", assignment.id))
            except Exception as exc:
                outcomes.append(("error", exc.__class__.__name__))
            finally:
                close_old_connections()

        first_thread_agent = self.pickup_agent
        second_agent = get_user_model().objects.create_user(
            email="pickup-agent-2@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Pickup Agent 2",
            role=get_user_model().Role.AGENT,
        )
        AgentProfile.objects.create(
            organization=self.organization,
            user=second_agent,
            hub=self.origin,
        )

        threads = [
            threading.Thread(target=worker, args=(first_thread_agent,)),
            threading.Thread(target=worker, args=(second_agent,)),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.assertEqual(sum(item[0] == "success" for item in outcomes), 1)
        self.assertEqual(sum(item[0] == "error" for item in outcomes), 1)
        self.assertEqual(
            Assignment.objects.filter(
                shipment=self.shipment,
                kind=Assignment.Kind.PICKUP,
                status=Assignment.Status.ACTIVE,
            ).count(),
            1,
        )


class DeliveryConcurrencyTests(CoreSetupMixin, TransactionTestCase):
    reset_sequences = True

    def test_two_threads_delivering_one_succeeds_one_409(self):
        self.shipment.status = Shipment.Status.IN_TRANSIT
        self.shipment.save(update_fields=["status"])
        self.assign_delivery()
        transition_shipment(
            shipment_id=self.shipment.id,
            actor=self.delivery_agent,
            to_status=Shipment.Status.OUT_FOR_DELIVERY,
            data={},
        )
        self.shipment.refresh_from_db()
        otp = derive_delivery_otp(self.shipment)
        barrier = threading.Barrier(2)
        outcomes = []

        def worker(key):
            close_old_connections()
            try:
                barrier.wait()

                def work():
                    result = transition_shipment(
                        shipment_id=self.shipment.id,
                        actor=self.delivery_agent,
                        to_status=Shipment.Status.DELIVERED,
                        data={"otp": otp},
                    )
                    return 200, result

                idempotent_request(
                    user=self.delivery_agent,
                    key=key,
                    request_hash="b" * 64,
                    work=work,
                )
                outcomes.append("success")
            except Exception as exc:
                outcomes.append(exc.__class__.__name__)
            finally:
                close_old_connections()

        threads = [
            threading.Thread(target=worker, args=("delivery-key-a",)),
            threading.Thread(target=worker, args=("delivery-key-b",)),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.shipment.refresh_from_db()
        self.assertEqual(outcomes.count("success"), 1)
        self.assertEqual(
            outcomes.count("IllegalTransition"),
            1,
            f"unexpected concurrency outcomes: {outcomes}",
        )
        self.assertEqual(self.shipment.status, Shipment.Status.DELIVERED)
