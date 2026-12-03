import os
import threading
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import close_old_connections, connection
from django.test import TestCase, TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.shipments.idempotency import (
    IdempotencyConflict,
    canonical_request_hash,
    idempotent_request,
)
from apps.shipments.models import Shipment
from apps.shipments.pricing import calculate_price_paise
from apps.shipments.services import create_shipment, derive_delivery_otp
from apps.tracking.models import Hub


class PricingTests(TestCase):
    def test_prices_at_weight_boundaries(self):
        base = {"origin_hub_id": 1, "destination_hub_id": 1}
        self.assertEqual(calculate_price_paise(weight_grams=500, **base), 5000)
        self.assertEqual(calculate_price_paise(weight_grams=501, **base), 7000)
        self.assertEqual(calculate_price_paise(weight_grams=1001, **base), 9000)

    def test_cross_hub_adds_surcharge(self):
        self.assertEqual(
            calculate_price_paise(
                weight_grams=500,
                origin_hub_id=1,
                destination_hub_id=2,
            ),
            9000,
        )


class BookingModelSetupMixin:
    def setUp(self):
        super().setUp()
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Booking Org",
            slug="booking-test",
        )
        self.customer_a = user_model.objects.create_user(
            email="a@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Customer A",
        )
        self.customer_b = user_model.objects.create_user(
            email="b@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Customer B",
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

    def party(self, pincode):
        return {
            "name": "Test Person",
            "phone": "+91 9999999999",
            "address": "Test address",
            "pincode": pincode,
        }


class IdempotencyTests(BookingModelSetupMixin, TestCase):
    def test_replay_creates_one_row(self):
        calls = 0

        def work():
            nonlocal calls
            calls += 1
            shipment = create_shipment(
                customer=self.customer_a,
                sender=self.party("500001"),
                recipient=self.party("560001"),
                weight_grams=500,
                declared_value_paise=10000,
                origin_hub=self.origin,
                destination_hub=self.destination,
            )
            return 201, {"id": shipment.id}

        request_hash = canonical_request_hash(
            "POST",
            "/api/v1/shipments",
            {"weight_grams": 500},
        )
        first = idempotent_request(
            user=self.customer_a,
            key="repeat-key",
            request_hash=request_hash,
            work=work,
        )
        replay = idempotent_request(
            user=self.customer_a,
            key="repeat-key",
            request_hash=request_hash,
            work=work,
        )

        self.assertEqual(first, replay)
        self.assertEqual(calls, 1)
        self.assertEqual(Shipment.objects.count(), 1)

    def test_changed_body_returns_422(self):
        def work():
            shipment = create_shipment(
                customer=self.customer_a,
                sender=self.party("500001"),
                recipient=self.party("560001"),
                weight_grams=500,
                declared_value_paise=10000,
                origin_hub=self.origin,
                destination_hub=self.destination,
            )
            return 201, {"id": shipment.id}

        first_hash = canonical_request_hash(
            "POST",
            "/api/v1/shipments",
            {"weight_grams": 500},
        )
        idempotent_request(
            user=self.customer_a,
            key="changed-key",
            request_hash=first_hash,
            work=work,
        )
        changed_hash = canonical_request_hash(
            "POST",
            "/api/v1/shipments",
            {"weight_grams": 501},
        )
        with self.assertRaises(IdempotencyConflict):
            idempotent_request(
                user=self.customer_a,
                key="changed-key",
                request_hash=changed_hash,
                work=work,
            )

    def test_work_error_rolls_back_key_and_shipment(self):
        def failing_work():
            create_shipment(
                customer=self.customer_a,
                sender=self.party("500001"),
                recipient=self.party("560001"),
                weight_grams=500,
                declared_value_paise=10000,
                origin_hub=self.origin,
                destination_hub=self.destination,
            )
            raise RuntimeError("work failed")

        request_hash = canonical_request_hash(
            "POST",
            "/api/v1/shipments",
            {"weight_grams": 500},
        )
        with self.assertRaises(RuntimeError):
            idempotent_request(
                user=self.customer_a,
                key="rollback-key",
                request_hash=request_hash,
                work=failing_work,
            )

        self.assertEqual(Shipment.objects.count(), 0)
        self.assertFalse(
            self.customer_a.idempotency_keys.filter(key="rollback-key").exists()
        )


class ConcurrentIdempotencyTests(BookingModelSetupMixin, TransactionTestCase):
    reset_sequences = True

    def test_two_threads_create_one_shipment(self):
        barrier = threading.Barrier(2)
        results = []
        errors = []

        def worker():
            close_old_connections()
            try:
                barrier.wait()

                def work():
                    shipment = create_shipment(
                        customer=self.customer_a,
                        sender=self.party("500001"),
                        recipient=self.party("560001"),
                        weight_grams=500,
                        declared_value_paise=10000,
                        origin_hub=self.origin,
                        destination_hub=self.destination,
                    )
                    return 201, {"id": shipment.id}

                result = idempotent_request(
                    user=self.customer_a,
                    key="thread-key",
                    request_hash="a" * 64,
                    work=work,
                )
                results.append(result)
            except Exception as exc:
                errors.append(exc)
            finally:
                close_old_connections()

        threads = [threading.Thread(target=worker) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.assertEqual(errors, [])
        self.assertEqual(Shipment.objects.count(), 1)
        self.assertEqual(results[0], results[1])


class ShipmentApiTests(BookingModelSetupMixin, TestCase):
    def setUp(self):
        super().setUp()
        self.client = APIClient()
        self.client.force_authenticate(self.customer_a)

    def test_customer_b_cannot_read_customer_a_shipment(self):
        shipment = create_shipment(
            customer=self.customer_a,
            sender=self.party("500001"),
            recipient=self.party("560001"),
            weight_grams=500,
            declared_value_paise=10000,
            origin_hub=self.origin,
            destination_hub=self.destination,
        )
        self.client.force_authenticate(self.customer_b)
        response = self.client.get(f"/api/v1/shipments/{shipment.id}")
        self.assertEqual(response.status_code, 404)

    def test_delivery_otp_is_only_returned_by_eligible_customer_detail(self):
        shipment = create_shipment(
            customer=self.customer_a,
            sender=self.party("500001"),
            recipient=self.party("560001"),
            weight_grams=500,
            declared_value_paise=10000,
            origin_hub=self.origin,
            destination_hub=self.destination,
        )
        with patch.dict(
            os.environ,
            {"OTP_SECRET": "test-otp-secret"},
        ):
            shipment.status = Shipment.Status.OUT_FOR_DELIVERY
            shipment.delivery_attempts = 1
            shipment.out_for_delivery_at = timezone.now()
            shipment.save(
                update_fields=[
                    "status",
                    "delivery_attempts",
                    "out_for_delivery_at",
                ]
            )

            detail = self.client.get(f"/api/v1/shipments/{shipment.id}")
            self.assertEqual(
                detail.data["delivery_otp"],
                derive_delivery_otp(shipment),
            )
            self.assertEqual(detail["Cache-Control"], "no-store")

            self.client.force_authenticate(self.customer_b)
            non_owner_detail = self.client.get(f"/api/v1/shipments/{shipment.id}")
            self.assertEqual(non_owner_detail.status_code, 404)
            self.client.force_authenticate(self.customer_a)

            listing = self.client.get("/api/v1/shipments")
            self.assertNotIn(
                "delivery_otp",
                listing.data["results"][0],
            )

            shipment.otp_failed_tries = 5
            shipment.save(update_fields=["otp_failed_tries"])
            locked = self.client.get(f"/api/v1/shipments/{shipment.id}")
            self.assertIsNone(locked.data["delivery_otp"])

            shipment.otp_failed_tries = 0
            shipment.out_for_delivery_at = timezone.now() - timedelta(hours=13)
            shipment.save(update_fields=["otp_failed_tries", "out_for_delivery_at"])
            expired = self.client.get(f"/api/v1/shipments/{shipment.id}")
            self.assertIsNone(expired.data["delivery_otp"])

    def test_quote_and_booking_endpoints(self):
        quote = self.client.post(
            "/api/v1/quotes",
            {
                "weight_grams": 501,
                "sender_pincode": "500001",
                "recipient_pincode": "560001",
                "declared_value_paise": 10000,
            },
            format="json",
        )
        self.assertEqual(quote.status_code, 200)
        self.assertEqual(quote.data["price_paise"], 11000)

        body = {
            "sender": self.party("500001"),
            "recipient": self.party("560001"),
            "weight_grams": 501,
            "declared_value_paise": 10000,
        }
        first = self.client.post(
            "/api/v1/shipments",
            body,
            format="json",
            HTTP_IDEMPOTENCY_KEY="api-repeat-key",
        )
        replay = self.client.post(
            "/api/v1/shipments",
            body,
            format="json",
            HTTP_IDEMPOTENCY_KEY="api-repeat-key",
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(replay.status_code, 201)
        self.assertEqual(replay.data["id"], first.data["id"])
        self.assertEqual(Shipment.objects.count(), 1)

    def test_list_query_count_is_constant_with_row_count(self):
        small = []
        for _ in range(1):
            small.append(
                create_shipment(
                    customer=self.customer_a,
                    sender=self.party("500001"),
                    recipient=self.party("560001"),
                    weight_grams=500,
                    declared_value_paise=10000,
                    origin_hub=self.origin,
                    destination_hub=self.destination,
                )
            )
        with CaptureQueriesContext(connection) as one_row:
            response = self.client.get("/api/v1/shipments")
        self.assertEqual(response.status_code, 200)

        for _ in range(19):
            create_shipment(
                customer=self.customer_a,
                sender=self.party("500001"),
                recipient=self.party("560001"),
                weight_grams=500,
                declared_value_paise=10000,
                origin_hub=self.origin,
                destination_hub=self.destination,
            )
        with CaptureQueriesContext(connection) as twenty_rows:
            response = self.client.get("/api/v1/shipments")
        self.assertEqual(response.status_code, 200)
        self.assertLessEqual(len(twenty_rows), len(one_row) + 1)
