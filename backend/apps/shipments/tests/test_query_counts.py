from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.shipments.models import Assignment, Shipment
from apps.tracking.models import Hub


class ShipmentListQueryCountTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Query Org",
            slug="query-counts-test",
        )
        self.customer = user_model.objects.create_user(
            email="query-customer@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Customer",
        )
        self.ops = user_model.objects.create_user(
            email="query-ops@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="OPS",
            role=user_model.Role.OPS,
        )
        self.agent = user_model.objects.create_user(
            email="query-agent@example.com",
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
        self.client = APIClient()

    def create_task(self, index):
        shipment = Shipment.objects.create(
            organization=self.organization,
            tracking_number=f"CTQUERY{index:07d}",
            customer=self.customer,
            status=Shipment.Status.PICKUP_ASSIGNED,
            sender_name="Sender",
            sender_phone="999",
            sender_address="Sender Address",
            sender_pincode="500001",
            recipient_name="Recipient",
            recipient_phone="888",
            recipient_address="Recipient Address",
            recipient_pincode="500002",
            origin_hub=self.hub,
            destination_hub=self.hub,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=5000,
        )
        Assignment.objects.create(
            organization=self.organization,
            shipment=shipment,
            agent=self.agent,
            kind=Assignment.Kind.PICKUP,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.ops,
        )
        return shipment

    def query_count(self, path, user):
        self.client.force_authenticate(user)
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        return len(queries)

    def test_ops_list_query_count_does_not_grow_per_shipment(self):
        for index in range(1, 2):
            self.create_task(index)
        one = self.query_count("/api/v1/ops/shipments", self.ops)
        for index in range(2, 11):
            self.create_task(index)
        many = self.query_count("/api/v1/ops/shipments", self.ops)

        self.assertLessEqual(many, one + 1)

    def test_agent_tasks_query_count_does_not_grow_per_shipment(self):
        self.create_task(1)
        one = self.query_count("/api/v1/agent/tasks", self.agent)
        for index in range(2, 11):
            self.create_task(index)
        many = self.query_count("/api/v1/agent/tasks", self.agent)

        self.assertLessEqual(many, one + 1)
