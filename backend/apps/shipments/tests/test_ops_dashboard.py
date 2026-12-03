from datetime import UTC, datetime, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.shipments.models import Assignment, Shipment
from apps.tracking.models import AgentProfile, Hub, TrackingEvent

KOLKATA = ZoneInfo("Asia/Kolkata")


@override_settings(SECURE_SSL_REDIRECT=False)
class OpsDashboardTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.organization = Organization.objects.create(
            name="Dashboard Org",
            slug="dashboard-test",
        )
        self.customer = user_model.objects.create_user(
            email="ops-dashboard-customer@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Customer",
        )
        self.ops = user_model.objects.create_user(
            email="ops-dashboard@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Operations",
            role=user_model.Role.OPS,
        )
        self.agent = user_model.objects.create_user(
            email="ops-dashboard-agent@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Agent One",
            role=user_model.Role.AGENT,
        )
        self.other_agent = user_model.objects.create_user(
            email="ops-dashboard-agent-two@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Agent Two",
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
        self.other_hub = Hub.objects.create(
            organization=self.organization,
            code="BLR",
            name="Bengaluru",
            city="Bengaluru",
            pincode_prefix="560",
            lat="12.971600",
            lng="77.594600",
        )
        AgentProfile.objects.create(
            organization=self.organization,
            user=self.agent,
            hub=self.hub,
        )
        AgentProfile.objects.create(
            organization=self.organization,
            user=self.other_agent,
            hub=self.other_hub,
        )
        self.client = APIClient()
        self.client.force_authenticate(self.ops)

    def create_shipment(
        self,
        index,
        status=Shipment.Status.CREATED,
        created_at=None,
        origin=None,
        destination=None,
    ):
        created_at = created_at or datetime.now(UTC)
        with patch("django.utils.timezone.now", return_value=created_at):
            return Shipment.objects.create(
                organization=self.organization,
                tracking_number=f"OPSDASH{index:07d}",
                customer=self.customer,
                status=status,
                sender_name="Sender",
                sender_phone="999",
                sender_address="Sender Address",
                sender_pincode="500001",
                recipient_name="Recipient",
                recipient_phone="888",
                recipient_address="Recipient Address",
                recipient_pincode="560001",
                origin_hub=origin or self.hub,
                destination_hub=destination or self.other_hub,
                weight_grams=500,
                declared_value_paise=100,
                price_paise=5000,
            )

    def create_event(self, shipment, to_status, created_at):
        with patch("django.utils.timezone.now", return_value=created_at):
            return TrackingEvent.objects.create(
                organization=self.organization,
                shipment=shipment,
                to_status=to_status,
                actor=self.ops,
            )

    def get_summary_at(self, now, query=""):
        with patch("django.utils.timezone.now", return_value=now):
            response = self.client.get(f"/api/v1/ops/summary{query}")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_outcome_metrics_use_kolkata_calendar_boundaries(self):
        now = datetime(2026, 3, 15, 12, 0, tzinfo=UTC)
        today_start = datetime(2026, 3, 15, 0, 0, tzinfo=KOLKATA)
        start_7_days = today_start - timedelta(days=6)
        start_30_days = today_start - timedelta(days=29)

        delivered_today = self.create_shipment(1)
        delivered_today_again = self.create_shipment(2)
        failed_today = self.create_shipment(3)
        delivered_at_7_day_start = self.create_shipment(4)
        failed_at_7_day_start = self.create_shipment(5)
        failed_before_7_days = self.create_shipment(6)
        delivered_at_30_day_start = self.create_shipment(7)
        failed_at_30_day_start = self.create_shipment(8)
        delivered_before_30_days = self.create_shipment(9)

        self.create_event(
            delivered_today,
            Shipment.Status.DELIVERED,
            today_start,
        )
        self.create_event(
            delivered_today,
            Shipment.Status.DELIVERED,
            today_start + timedelta(hours=1),
        )
        self.create_event(
            delivered_today_again,
            Shipment.Status.DELIVERED,
            today_start + timedelta(hours=2),
        )
        self.create_event(
            failed_today,
            Shipment.Status.DELIVERY_FAILED,
            today_start + timedelta(hours=3),
        )
        self.create_event(
            failed_today,
            Shipment.Status.DELIVERY_FAILED,
            today_start + timedelta(hours=4),
        )
        self.create_event(
            delivered_at_7_day_start,
            Shipment.Status.DELIVERED,
            start_7_days,
        )
        self.create_event(
            failed_at_7_day_start,
            Shipment.Status.DELIVERY_FAILED,
            start_7_days,
        )
        self.create_event(
            failed_before_7_days,
            Shipment.Status.DELIVERY_FAILED,
            start_7_days - timedelta(seconds=1),
        )
        self.create_event(
            delivered_at_30_day_start,
            Shipment.Status.DELIVERED,
            start_30_days,
        )
        self.create_event(
            failed_at_30_day_start,
            Shipment.Status.DELIVERY_FAILED,
            start_30_days,
        )
        self.create_event(
            delivered_before_30_days,
            Shipment.Status.DELIVERED,
            start_30_days - timedelta(seconds=1),
        )

        summary = self.get_summary_at(now)

        self.assertEqual(summary["delivered_today"], 2)
        self.assertEqual(summary["failed_attempts_today"], 2)
        self.assertAlmostEqual(summary["success_rate_7d_percent"], 4 / 7 * 100)
        self.assertEqual(summary["success_rate_30d_percent"], 50.0)

    def test_stale_list_uses_latest_event_cutoff_and_excludes_terminal_shipments(self):
        now = datetime(2026, 3, 15, 12, 0, tzinfo=UTC)
        at_cutoff = self.create_shipment(
            1,
            created_at=now - timedelta(hours=24),
        )
        stale_event_shipment = self.create_shipment(
            2,
            created_at=now - timedelta(days=2),
        )
        recently_active = self.create_shipment(
            3,
            created_at=now - timedelta(days=2),
        )
        terminal = self.create_shipment(
            4,
            status=Shipment.Status.DELIVERED,
            created_at=now - timedelta(days=2),
        )
        self.create_event(
            stale_event_shipment,
            Shipment.Status.PICKED_UP,
            now - timedelta(hours=25),
        )
        self.create_event(
            recently_active,
            Shipment.Status.IN_TRANSIT,
            now - timedelta(hours=23),
        )
        self.create_event(
            terminal,
            Shipment.Status.DELIVERED,
            now - timedelta(days=2),
        )

        summary = self.get_summary_at(now)

        self.assertEqual(summary["stale_shipments_count"], 2)
        self.assertEqual(
            [row["id"] for row in summary["stale_shipments"]],
            [stale_event_shipment.id, at_cutoff.id],
        )
        self.assertEqual(
            datetime.fromisoformat(
                summary["stale_shipments"][0]["last_activity_at"].replace(
                    "Z",
                    "+00:00",
                )
            ),
            now - timedelta(hours=25),
        )

    def test_empty_outcome_windows_return_null_rates(self):
        summary = self.get_summary_at(
            datetime(2026, 3, 15, 12, 0, tzinfo=UTC)
        )

        self.assertEqual(
            summary["counts"],
            {status: 0 for status in Shipment.Status.values},
        )
        self.assertEqual(summary["total"], 0)
        self.assertIsNone(summary["success_rate_7d_percent"])
        self.assertIsNone(summary["success_rate_30d_percent"])
        self.assertEqual(summary["delivered_today"], 0)
        self.assertEqual(summary["failed_attempts_today"], 0)

    def test_stale_list_is_bounded_and_count_remains_exact(self):
        now = datetime(2026, 3, 15, 12, 0, tzinfo=UTC)
        for index in range(23):
            self.create_shipment(
                100 + index,
                created_at=now - timedelta(hours=25, minutes=index),
            )

        summary = self.get_summary_at(now)

        self.assertEqual(summary["stale_shipments_count"], 23)
        self.assertEqual(len(summary["stale_shipments"]), 20)
        self.assertEqual(
            datetime.fromisoformat(
                summary["stale_shipments"][0]["last_activity_at"].replace(
                    "Z",
                    "+00:00",
                )
            ),
            now - timedelta(hours=25, minutes=22),
        )

    def test_agent_totals_include_zeroes_and_filter_by_agent_hub(self):
        pickup_shipment = self.create_shipment(10)
        delivery_shipment = self.create_shipment(11)
        Assignment.objects.create(
            organization=self.organization,
            shipment=pickup_shipment,
            agent=self.agent,
            kind=Assignment.Kind.PICKUP,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.ops,
        )
        Assignment.objects.create(
            organization=self.organization,
            shipment=delivery_shipment,
            agent=self.agent,
            kind=Assignment.Kind.DELIVERY,
            status=Assignment.Status.ACTIVE,
            assigned_by=self.ops,
        )
        completed_shipment = self.create_shipment(12)
        Assignment.objects.create(
            organization=self.organization,
            shipment=completed_shipment,
            agent=self.other_agent,
            kind=Assignment.Kind.PICKUP,
            status=Assignment.Status.COMPLETED,
            assigned_by=self.ops,
        )

        summary = self.get_summary_at(
            datetime(2026, 3, 15, 12, 0, tzinfo=UTC)
        )
        filtered = self.get_summary_at(
            datetime(2026, 3, 15, 12, 0, tzinfo=UTC),
            query=f"?hub={self.hub.id}",
        )

        self.assertEqual(summary["active_assignments"], 2)
        self.assertEqual(
            [
                (agent["full_name"], agent["active_assignments"])
                for agent in summary["agents"]
            ],
            [("Agent Two", 0), ("Agent One", 2)],
        )
        agent = filtered["agents"][0]
        self.assertEqual(
            agent["id"],
            AgentProfile.objects.get(user=self.agent).id,
        )
        self.assertEqual(agent["pickup_assignments"], 1)
        self.assertEqual(agent["delivery_assignments"], 1)
        self.assertEqual(filtered["total"], summary["total"])

    def test_summary_uses_a_fixed_four_queries(self):
        for index in range(20, 45):
            self.create_shipment(index)

        with CaptureQueriesContext(connection) as queries:
            response = self.client.get("/api/v1/ops/summary")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(queries), 4)

    def test_combined_hub_filter_matches_origin_or_destination(self):
        origin_match = self.create_shipment(
            50,
            origin=self.hub,
            destination=self.other_hub,
        )
        destination_match = self.create_shipment(
            51,
            origin=self.other_hub,
            destination=self.hub,
        )
        self.create_shipment(
            52,
            origin=self.other_hub,
            destination=self.other_hub,
        )

        response = self.client.get(
            f"/api/v1/ops/shipments?hub={self.hub.id}"
        )

        self.assertEqual(response.status_code, 200)
        self.assertCountEqual(
            [shipment["id"] for shipment in response.json()["results"]],
            [origin_match.id, destination_match.id],
        )
