from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.shipments.models import Assignment, Shipment
from apps.tracking.models import AgentProfile, Hub


class EndpointRoleOwnershipTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Permission Org",
            slug="permission-test",
        )
        self.owner = user_model.objects.create_user(
            email="matrix-owner@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Owner",
        )
        self.other = user_model.objects.create_user(
            email="matrix-other@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Other customer",
        )
        self.agent = user_model.objects.create_user(
            email="matrix-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Agent",
            role=user_model.Role.AGENT,
        )
        self.stranger = user_model.objects.create_user(
            email="matrix-stranger@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Unassigned agent",
            role=user_model.Role.AGENT,
        )
        self.ops = user_model.objects.create_user(
            email="matrix-ops@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="OPS",
            role=user_model.Role.OPS,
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
        self.agent.branch = self.hub
        self.agent.save(update_fields=["branch"])
        self.stranger.branch = self.hub
        self.stranger.save(update_fields=["branch"])
        self.shipment = Shipment.objects.create(
            organization=self.organization,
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
            organization=self.organization,
            shipment=self.shipment,
            agent=self.agent,
            kind=Assignment.Kind.DELIVERY,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.ops,
        )
        AgentProfile.objects.create(
            organization=self.organization,
            user=self.agent,
            hub=self.hub,
        )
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

    def test_agent_tasks_include_each_assignment_kind(self):
        pickup = Shipment.objects.create(
            organization=self.organization,
            tracking_number="CTMATRIX000002",
            customer=self.owner,
            status=Shipment.Status.PICKUP_ASSIGNED,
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
        )
        Assignment.objects.create(
            organization=self.organization,
            shipment=pickup,
            agent=self.agent,
            kind=Assignment.Kind.PICKUP,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.ops,
        )

        self.client.force_authenticate(self.agent)
        response = self.client.get("/api/v1/agent/tasks")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            {task["tracking_number"]: task["task_kind"] for task in response.data},
            {
                self.shipment.tracking_number: Assignment.Kind.DELIVERY,
                pickup.tracking_number: Assignment.Kind.PICKUP,
            },
        )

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

    def test_legacy_organization_data_uses_single_company_scope(self):
        other_organization = Organization.objects.create(
            name="Other Permission Org",
            slug="other-permission-test",
        )
        user_model = get_user_model()
        other_customer = user_model.objects.create_user(
            email="other-org-customer@example.com",
            password="Strong-Password-123",
            organization=other_organization,
            full_name="Other Org Customer",
        )
        other_agent = user_model.objects.create_user(
            email="other-org-agent@example.com",
            password="Strong-Password-123",
            organization=other_organization,
            full_name="Other Org Agent",
            role=user_model.Role.AGENT,
        )
        other_hub = Hub.objects.create(
            organization=other_organization,
            code="OTH",
            name="Other Hub",
            city="Other City",
            pincode_prefix="700",
            lat="22.572600",
            lng="88.363900",
        )
        other_agent.branch = other_hub
        other_agent.save(update_fields=["branch"])
        other_shipment = Shipment.objects.create(
            organization=other_organization,
            tracking_number="CTOTHERORG0001",
            customer=other_customer,
            status=Shipment.Status.CREATED,
            sender_name="Sender",
            sender_phone="999",
            sender_address="Sender",
            sender_pincode="700001",
            recipient_name="Recipient",
            recipient_phone="888",
            recipient_address="Recipient",
            recipient_pincode="700002",
            origin_hub=other_hub,
            destination_hub=other_hub,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=5000,
        )
        AgentProfile.objects.create(
            organization=other_organization,
            user=other_agent,
            hub=other_hub,
        )
        self.client.force_authenticate(self.ops)

        ops_shipments = self.client.get("/api/v1/ops/shipments")
        self.assertEqual(ops_shipments.status_code, 200)
        self.assertIn(
            other_shipment.id,
            {row["id"] for row in ops_shipments.data["results"]},
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/shipments/{other_shipment.id}"
            ).status_code, 200,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/shipments/{other_shipment.id}/live"
            ).status_code, 200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/shipments/{self.shipment.id}/assignments",
                {
                    "agent_id": other_agent.id,
                    "kind": Assignment.Kind.PICKUP,
                    "replaces_assignment_id": None,
                },
                format="json",
            ).status_code, 409,
        )
        self.assertEqual(
            self.client.get(f"/api/v1/ops/summary?hub={other_hub.id}").status_code,
            200,
        )

    def test_hub_manager_shipment_reads_are_limited_to_the_assigned_hub(self):
        manager = get_user_model().objects.create_user(
            email="scoped-hub-manager@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Scoped Hub Manager",
            role=get_user_model().Role.HUB_MANAGER,
            branch=self.hub,
        )
        other_hub = Hub.objects.create(
            organization=self.organization,
            code="SCOPE",
            name="Other Hub",
            city="Other City",
            pincode_prefix="700",
            lat="22.572600",
            lng="88.363900",
        )
        other_shipment = Shipment.objects.create(
            organization=self.organization,
            tracking_number="CTSCOPE000001",
            customer=self.owner,
            status=Shipment.Status.CREATED,
            sender_name="Sender",
            sender_phone="999",
            sender_address="Sender",
            sender_pincode="700001",
            recipient_name="Recipient",
            recipient_phone="888",
            recipient_address="Recipient",
            recipient_pincode="700002",
            origin_hub=other_hub,
            destination_hub=other_hub,
            weight_grams=500,
            declared_value_paise=100,
            price_paise=5000,
        )
        self.client.force_authenticate(manager)

        listing = self.client.get("/api/v1/ops/shipments")

        self.assertEqual(listing.status_code, 200)
        self.assertIn(
            self.shipment.id,
            {row["id"] for row in listing.data["results"]},
        )
        self.assertNotIn(
            other_shipment.id,
            {row["id"] for row in listing.data["results"]},
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/shipments/{other_shipment.id}"
            ).status_code,
            404,
        )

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
