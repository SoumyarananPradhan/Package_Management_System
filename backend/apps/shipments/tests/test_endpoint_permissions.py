from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.shipments.models import Assignment, Shipment
from apps.tracking.models import AgentProfile, Hub


class EndpointRoleOwnershipTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(
            email="matrix-owner@example.com",
            password="Strong-Password-123",
            full_name="Owner",
        )
        self.other = user_model.objects.create_user(
            email="matrix-other@example.com",
            password="Strong-Password-123",
            full_name="Other customer",
        )
        self.agent = user_model.objects.create_user(
            email="matrix-agent@example.com",
            password="Strong-Password-123",
            full_name="Agent",
            role=user_model.Role.AGENT,
        )
        self.stranger = user_model.objects.create_user(
            email="matrix-stranger@example.com",
            password="Strong-Password-123",
            full_name="Unassigned agent",
            role=user_model.Role.AGENT,
        )
        self.ops = user_model.objects.create_user(
            email="matrix-ops@example.com",
            password="Strong-Password-123",
            full_name="OPS",
            role=user_model.Role.OPS,
        )
        self.hub = Hub.objects.create(
            code="HYD",
            name="Hyderabad",
            city="Hyderabad",
            pincode_prefix="500",
            lat="17.385000",
            lng="78.486700",
        )
        self.shipment = Shipment.objects.create(
            tracking_number="CTMATRIX000001",
            customer=self.owner,
            status=Shipment.Status.OUT_FOR_DELIVERY,
            sender_name="Sender",
            sender_phone="999",
            sender_address="Sender",
            sender_pincode="500001",
            recipient_name="Recipient",
            recipient_phone="888",
            recipient_address="Recipient",
            recipient_pincode="500002",
            origin_hub=self.hub,
            destination_hub=self.hub,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=5000,
            out_for_delivery_at=timezone.now(),
        )
        Assignment.objects.create(
            shipment=self.shipment,
            agent=self.agent,
            kind=Assignment.Kind.DELIVERY,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.ops,
        )
        AgentProfile.objects.create(user=self.agent, hub=self.hub)
        self.client = APIClient()

    def test_shipments_list_is_customer_or_ops_only(self):
        for user in (self.owner, self.ops):
            self.client.force_authenticate(user)
            with self.subTest(role=user.role):
                self.assertEqual(self.client.get("/api/v1/shipments").status_code, 200)

        self.client.force_authenticate(self.agent)
        self.assertEqual(self.client.get("/api/v1/shipments").status_code, 403)

    def test_detail_is_limited_to_owner_assigned_agent_and_ops(self):
        path = f"/api/v1/shipments/{self.shipment.id}"
        for user in (self.owner, self.agent, self.ops):
            self.client.force_authenticate(user)
            with self.subTest(role=user.role):
                self.assertEqual(self.client.get(path).status_code, 200)

        for user in (self.other, self.stranger):
            self.client.force_authenticate(user)
            with self.subTest(user=user.email):
                self.assertEqual(self.client.get(path).status_code, 404)

    def test_live_location_is_owner_or_ops_only(self):
        path = f"/api/v1/shipments/{self.shipment.id}/live"
        for user in (self.owner, self.ops):
            self.client.force_authenticate(user)
            with self.subTest(role=user.role):
                self.assertEqual(self.client.get(path).status_code, 200)

        for user in (self.other, self.agent, self.stranger):
            self.client.force_authenticate(user)
            with self.subTest(user=user.email):
                self.assertEqual(self.client.get(path).status_code, 404)

    def test_ops_endpoints_deny_customer_and_agent(self):
        paths = (
            "/api/v1/ops/shipments",
            "/api/v1/ops/agents",
            "/api/v1/ops/hubs",
            "/api/v1/ops/summary",
        )
        for path in paths:
            for user in (self.owner, self.agent):
                self.client.force_authenticate(user)
                with self.subTest(path=path, role=user.role):
                    self.assertEqual(self.client.get(path).status_code, 403)

    def test_agent_tasks_deny_customer_and_ops(self):
        for user in (self.owner, self.ops):
            self.client.force_authenticate(user)
            with self.subTest(role=user.role):
                self.assertEqual(
                    self.client.get("/api/v1/agent/tasks").status_code,
                    403,
                )

        self.client.force_authenticate(self.agent)
        self.assertEqual(self.client.get("/api/v1/agent/tasks").status_code, 200)

    def test_location_submission_is_agent_only(self):
        body = {"lat": "17.385000", "lng": "78.486700"}
        for user in (self.owner, self.other, self.ops):
            self.client.force_authenticate(user)
            with self.subTest(user=user.email):
                self.assertEqual(
                    self.client.post("/api/v1/agent/location", body).status_code,
                    403,
                )

        self.client.force_authenticate(self.agent)
        response = self.client.post("/api/v1/agent/location", body)
        self.assertEqual(response.status_code, 201)

        self.client.force_authenticate(self.stranger)
        response = self.client.post("/api/v1/agent/location", body)
        self.assertEqual(response.status_code, 409)

    def test_shipment_creation_is_customer_only(self):
        body = {
            "sender": {
                "name": "Sender",
                "phone": "+91 9999999999",
                "address": "Sender address",
                "pincode": "500001",
            },
            "recipient": {
                "name": "Recipient",
                "phone": "+91 8888888888",
                "address": "Recipient address",
                "pincode": "500002",
            },
            "weight_grams": 500,
            "declared_value_paise": 100,
        }
        for user in (self.agent, self.ops):
            self.client.force_authenticate(user)
            with self.subTest(role=user.role):
                response = self.client.post(
                    "/api/v1/shipments",
                    body,
                    format="json",
                    HTTP_IDEMPOTENCY_KEY=f"not-customer-{user.id}",
                )
                self.assertEqual(response.status_code, 403)

    def test_assignment_creation_is_ops_only(self):
        body = {
            "agent_id": self.agent.id,
            "kind": "DELIVERY",
            "replaces_assignment_id": 1,
        }
        for user in (self.owner, self.agent, self.other):
            self.client.force_authenticate(user)
            with self.subTest(role=user.role, user=user.email):
                response = self.client.post(
                    f"/api/v1/shipments/{self.shipment.id}/assignments",
                    body,
                    format="json",
                )
                self.assertEqual(response.status_code, 403)
