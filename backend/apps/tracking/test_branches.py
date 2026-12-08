from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.tracking.models import Branch


class BranchApiTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.admin = user_model.objects.create_user(
            email="branch-admin@example.com",
            password="Strong-Password-123",
            full_name="Branch Admin",
            role=user_model.Role.ADMIN,
        )
        self.ops = user_model.objects.create_user(
            email="branch-ops@example.com",
            password="Strong-Password-123",
            full_name="Branch OPS",
            role=user_model.Role.OPS,
        )
        self.manager = user_model.objects.create_user(
            email="branch-manager@example.com",
            password="Strong-Password-123",
            full_name="Branch Manager",
            role=user_model.Role.HUB_MANAGER,
        )
        self.counter = user_model.objects.create_user(
            email="branch-counter@example.com",
            password="Strong-Password-123",
            full_name="Branch Counter",
            role=user_model.Role.COUNTER_STAFF,
        )
        self.finance = user_model.objects.create_user(
            email="branch-finance@example.com",
            password="Strong-Password-123",
            full_name="Branch Finance",
            role=user_model.Role.FINANCE,
        )
        self.customer = user_model.objects.create_user(
            email="branch-customer@example.com",
            password="Strong-Password-123",
            full_name="Branch Customer",
        )
        self.hub = Branch.objects.create(
            branch_type=Branch.Type.HUB,
            code="HYD",
            name="Hyderabad Hub",
            city="Hyderabad",
            pincode_prefix="500",
            address="1 Hub Road",
            lat="17.385000",
            lng="78.486700",
        )
        self.other_hub = Branch.objects.create(
            branch_type=Branch.Type.HUB,
            code="BLR",
            name="Bengaluru Hub",
            city="Bengaluru",
            pincode_prefix="560",
            address="2 Hub Road",
            lat="12.971600",
            lng="77.594600",
        )
        self.service_point = Branch.objects.create(
            branch_type=Branch.Type.SERVICE_POINT,
            parent_hub=self.hub,
            code="HYD-01",
            name="Hyderabad Counter",
            city="Hyderabad",
            pincode_prefix="501",
            address="3 Counter Road",
            lat="17.400000",
            lng="78.500000",
        )
        self.other_service_point = Branch.objects.create(
            branch_type=Branch.Type.SERVICE_POINT,
            parent_hub=self.other_hub,
            code="BLR-01",
            name="Bengaluru Counter",
            city="Bengaluru",
            pincode_prefix="561",
            address="4 Counter Road",
            lat="12.980000",
            lng="77.600000",
        )
        self.manager.branch = self.hub
        self.manager.save(update_fields=["branch"])
        self.counter.branch = self.service_point
        self.counter.save(update_fields=["branch"])
        self.client = APIClient()

    def test_branch_list_uses_role_scope(self):
        expected = {
            self.admin: {
                self.hub.id,
                self.other_hub.id,
                self.service_point.id,
                self.other_service_point.id,
            },
            self.ops: {
                self.hub.id,
                self.other_hub.id,
                self.service_point.id,
                self.other_service_point.id,
            },
            self.manager: {self.hub.id, self.service_point.id},
            self.counter: {self.service_point.id},
        }
        for user, branch_ids in expected.items():
            with self.subTest(role=user.role):
                self.client.force_authenticate(user)
                response = self.client.get("/api/v1/branches")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    {branch["id"] for branch in response.data},
                    branch_ids,
                )

        for user in (self.finance, self.customer):
            with self.subTest(role=user.role):
                self.client.force_authenticate(user)
                self.assertEqual(
                    self.client.get("/api/v1/branches").status_code,
                    403,
                )

    def test_hub_manager_cannot_read_another_hubs_branch(self):
        self.client.force_authenticate(self.manager)

        response = self.client.get(
            f"/api/v1/branches/{self.other_service_point.id}"
        )

        self.assertEqual(response.status_code, 404)

    def test_counter_and_agent_can_read_only_their_own_branch_scope(self):
        agent = get_user_model().objects.create_user(
            email="branch-scope-agent@example.com",
            password="Strong-Password-123",
            full_name="Branch Scope Agent",
            role=get_user_model().Role.AGENT,
            branch=self.hub,
        )

        self.client.force_authenticate(self.counter)
        self.assertEqual(
            self.client.get(
                f"/api/v1/branches/{self.service_point.id}"
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/branches/{self.other_service_point.id}"
            ).status_code,
            404,
        )

        self.client.force_authenticate(agent)
        self.assertEqual(
            self.client.get(f"/api/v1/branches/{self.hub.id}").status_code,
            200,
        )
        self.assertEqual(
            self.client.get(f"/api/v1/branches/{self.other_hub.id}").status_code,
            404,
        )

    def test_ops_hub_list_applies_the_same_branch_selector(self):
        self.client.force_authenticate(self.manager)

        response = self.client.get("/api/v1/ops/hubs")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [branch["id"] for branch in response.data],
            [self.hub.id],
        )

        self.client.force_authenticate(self.counter)
        counter_response = self.client.get("/api/v1/ops/hubs")
        self.assertEqual(counter_response.status_code, 200)
        self.assertEqual(counter_response.data, [])

    def test_only_admin_can_create_branches(self):
        payload = {
            "branch_type": Branch.Type.SERVICE_POINT,
            "parent_hub": self.hub.id,
            "code": "HYD-02",
            "name": "Second Hyderabad Counter",
            "city": "Hyderabad",
            "pincode_prefix": "502",
            "address": "5 Counter Road",
            "lat": "17.410000",
            "lng": "78.510000",
        }
        self.client.force_authenticate(self.admin)
        created = self.client.post(
            "/api/v1/branches",
            payload,
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["parent_hub"], self.hub.id)

        self.client.force_authenticate(self.manager)
        denied = self.client.post(
            "/api/v1/branches",
            {**payload, "code": "HYD-03"},
            format="json",
        )
        self.assertEqual(denied.status_code, 403)

    def test_service_point_must_have_a_hub_parent(self):
        self.client.force_authenticate(self.admin)

        response = self.client.post(
            "/api/v1/branches",
            {
                "branch_type": Branch.Type.SERVICE_POINT,
                "parent_hub": self.service_point.id,
                "code": "HYD-NESTED",
                "name": "Nested Counter",
                "city": "Hyderabad",
                "pincode_prefix": "503",
                "address": "6 Counter Road",
                "lat": "17.420000",
                "lng": "78.520000",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_agents_can_view_only_their_assigned_hub(self):
        agent = get_user_model().objects.create_user(
            email="branch-agent@example.com",
            password="Strong-Password-123",
            full_name="Branch Agent",
            role=get_user_model().Role.AGENT,
            branch=self.hub,
        )
        self.client.force_authenticate(agent)

        response = self.client.get("/api/v1/branches")

        self.assertEqual(response.status_code, 200)
        self.assertEqual([branch["id"] for branch in response.data], [self.hub.id])
