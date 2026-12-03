import os

from django.core.management import call_command
from django.test import TestCase
from django.urls import Resolver404, resolve

from apps.accounts.models import User
from apps.shipments.models import Shipment
from apps.tracking.models import AgentProfile, Hub


class SeedDemoTests(TestCase):
    def test_seed_demo_is_safe_to_run_twice(self):
        os.environ["SEED_PASSWORD"] = "Seed-Password-123"
        call_command("seed_demo")
        call_command("seed_demo")

        self.assertEqual(Hub.objects.count(), 3)
        self.assertEqual(AgentProfile.objects.count(), 6)
        self.assertEqual(
            User.objects.filter(role=User.Role.CUSTOMER).count(),
            2,
        )
        self.assertEqual(
            User.objects.filter(role=User.Role.OPS).count(),
            1,
        )
        customer = User.objects.get(email="customer-1@courier.test")
        shipments = Shipment.objects.filter(customer=customer)
        statuses = list(shipments.values_list("status", flat=True))
        self.assertCountEqual(statuses, Shipment.Status.values)
        self.assertEqual(len(statuses), len(Shipment.Status.values))
        for shipment in shipments:
            self.assertEqual(
                shipment.tracking_events.order_by("-created_at")
                .values_list("to_status", flat=True)
                .first(),
                shipment.status,
            )

        demo_users = User.objects.filter(email__in=[
            "ops@courier.test",
            "hyd-agent-1@courier.test",
            "blr-agent-1@courier.test",
            "customer-1@courier.test",
            "customer-2@courier.test",
        ])
        self.assertEqual(demo_users.count(), 5)
        self.assertFalse(demo_users.filter(is_staff=True).exists())
        self.assertFalse(demo_users.filter(is_superuser=True).exists())
        self.assertFalse(User.objects.filter(is_superuser=True).exists())


class PublicDemoUrlTests(TestCase):
    def test_admin_is_not_exposed_in_demo(self):
        with self.assertRaises(Resolver404):
            resolve("/admin/")
