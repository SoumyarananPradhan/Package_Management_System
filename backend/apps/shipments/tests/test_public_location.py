from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.shipments.models import Assignment, Shipment
from apps.tracking.models import AgentProfile, Hub, LocationPing


class PublicAndLocationTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Location Org",
            slug="location-test",
        )
        self.owner = user_model.objects.create_user(
            email="live-owner@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Live Owner",
        )
        self.other = user_model.objects.create_user(
            email="live-other@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Live Other",
        )
        self.agent = user_model.objects.create_user(
            email="live-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Live Agent",
            role=user_model.Role.AGENT,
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
            tracking_number="CT0123456789AB",
            customer=self.owner,
            status=Shipment.Status.OUT_FOR_DELIVERY,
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
            out_for_delivery_at=timezone.now() - timedelta(minutes=1),
        )
        self.profile = AgentProfile.objects.create(
            organization=self.organization,
            user=self.agent,
            hub=self.hub,
        )
        self.assignment = Assignment.objects.create(
            organization=self.organization,
            shipment=self.shipment,
            agent=self.agent,
            kind=Assignment.Kind.DELIVERY,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.owner,
        )
        self.client = APIClient()

    def test_public_allowlist_keys_exactly(self):
        response = self.client.get(
            f"/api/v1/public/track/{self.shipment.tracking_number}"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            set(response.data),
            {
                "tracking_number",
                "status",
                "origin_city",
                "destination_city",
                "timeline",
            },
        )

    def test_unknown_and_malformed_public_numbers_identical_404(self):
        unknown = self.client.get("/api/v1/public/track/CTZZZZZZZZZZZZ")
        malformed = self.client.get("/api/v1/public/track/not-a-number")
        self.assertEqual(unknown.status_code, 404)
        self.assertEqual(malformed.status_code, 404)

    def test_location_hidden_when_status_is_not_out_for_delivery(self):
        self.shipment.status = Shipment.Status.DELIVERED
        self.shipment.save(update_fields=["status"])
        self.client.force_authenticate(self.owner)
        response = self.client.get(
            f"/api/v1/shipments/{self.shipment.id}/live"
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["location"])

    def test_old_ping_is_returned_as_stale(self):
        ping = LocationPing.objects.create(
            organization=self.organization,
            agent=self.agent,
            lat="17.385000",
            lng="78.486700",
        )
        LocationPing.objects.filter(pk=ping.pk).update(
            recorded_at=timezone.now() - timedelta(minutes=3)
        )
        self.shipment.out_for_delivery_at = timezone.now() - timedelta(minutes=10)
        self.shipment.save(update_fields=["out_for_delivery_at"])
        self.client.force_authenticate(self.owner)
        response = self.client.get(
            f"/api/v1/shipments/{self.shipment.id}/live"
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNotNone(response.data["location"])
        self.assertTrue(response.data["stale"])

    def test_ping_newer_than_out_for_delivery_is_returned(self):
        ping = LocationPing.objects.create(
            organization=self.organization,
            agent=self.agent,
            lat="17.385000",
            lng="78.486700",
            recorded_at=timezone.now(),
        )
        self.client.force_authenticate(self.owner)
        response = self.client.get(
            f"/api/v1/shipments/{self.shipment.id}/live"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            str(response.data["location"]["lat"]),
            str(ping.lat),
        )
        self.assertFalse(response.data["stale"])

    def test_ping_before_out_for_delivery_is_hidden(self):
        ping = LocationPing.objects.create(
            organization=self.organization,
            agent=self.agent,
            lat="17.385000",
            lng="78.486700",
        )
        LocationPing.objects.filter(pk=ping.pk).update(
            recorded_at=self.shipment.out_for_delivery_at
            - timedelta(minutes=1)
        )
        self.client.force_authenticate(self.owner)
        response = self.client.get(
            f"/api/v1/shipments/{self.shipment.id}/live"
        )
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["location"])

    def test_non_owner_gets_404(self):
        self.client.force_authenticate(self.other)
        response = self.client.get(
            f"/api/v1/shipments/{self.shipment.id}/live"
        )
        self.assertEqual(response.status_code, 404)

    def test_agent_location_requires_active_out_for_delivery_assignment(self):
        self.shipment.status = Shipment.Status.IN_TRANSIT
        self.shipment.save(update_fields=["status"])
        self.client.force_authenticate(self.agent)
        response = self.client.post(
            "/api/v1/agent/location",
            {"lat": "17.385000", "lng": "78.486700"},
            format="json",
        )
        self.assertEqual(response.status_code, 409)

    def test_location_ping_locks_the_eligible_shipment_during_write(self):
        self.client.force_authenticate(self.agent)
        with CaptureQueriesContext(connection) as queries:
            response = self.client.post(
                "/api/v1/agent/location",
                {"lat": "17.385000", "lng": "78.486700"},
                format="json",
            )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(any("FOR UPDATE" in query["sql"].upper() for query in queries))
