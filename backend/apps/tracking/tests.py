import os

from django.core.management import call_command
from django.test import TestCase

from apps.accounts.models import User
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
