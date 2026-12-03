from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.tracking.models import Hub


class OpsHubsApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Hub Org",
            slug="hub-test",
        )
        self.ops = user_model.objects.create_user(
            email="hub-ops@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Hub Ops",
            role=user_model.Role.OPS,
        )
        self.customer = user_model.objects.create_user(
            email="hub-customer@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Hub Customer",
        )
        self.hub = Hub.objects.create(
            organization=self.organization,
            code="HYD",
            name="Hyderabad Central",
            city="Hyderabad",
            pincode_prefix="500",
            lat="17.385000",
            lng="78.486700",
        )
        self.client = APIClient()

    def test_ops_can_list_hubs_with_names_and_cities(self):
        self.client.force_authenticate(self.ops)

        response = self.client.get("/api/v1/ops/hubs")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data,
            [{"id": self.hub.id, "name": "Hyderabad Central", "city": "Hyderabad"}],
        )

    def test_non_ops_cannot_list_hubs(self):
        self.client.force_authenticate(self.customer)

        response = self.client.get("/api/v1/ops/hubs")

        self.assertEqual(response.status_code, 403)
