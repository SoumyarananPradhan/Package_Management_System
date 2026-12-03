from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.shipments.models import Assignment, Shipment
from apps.tracking.models import Hub


class AgentDetailAccessTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Detail Org",
            slug="detail-test",
        )
        self.owner = user_model.objects.create_user(
            email="detail-owner@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Owner",
        )
        self.agent = user_model.objects.create_user(
            email="detail-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Agent",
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
            tracking_number="CTDETAIL000001",
            customer=self.owner,
            status=Shipment.Status.PICKUP_ASSIGNED,
            sender_name="Sender Private",
            sender_phone="999",
            sender_address="Sender Address",
            sender_pincode="500001",
            recipient_name="Recipient Private",
            recipient_phone="888",
            recipient_address="Recipient Address",
            recipient_pincode="500002",
            origin_hub=self.hub,
            destination_hub=self.hub,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=5000,
        )
        self.assignment = Assignment.objects.create(
            organization=self.organization,
            shipment=self.shipment,
            agent=self.agent,
            kind=Assignment.Kind.PICKUP,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.owner,
        )
        self.client = APIClient()
        self.client.force_authenticate(self.agent)

    def test_active_agent_can_see_contact_details_for_their_task(self):
        response = self.client.get(f"/api/v1/shipments/{self.shipment.id}")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["recipient_phone"], "888")

    def test_completed_agent_assignment_cannot_read_details_or_contacts(self):
        self.assignment.status = Assignment.Status.COMPLETED
        self.assignment.save(update_fields=["status"])

        response = self.client.get(f"/api/v1/shipments/{self.shipment.id}")

        self.assertEqual(response.status_code, 404)
        self.assertNotIn("recipient_phone", response.data)
