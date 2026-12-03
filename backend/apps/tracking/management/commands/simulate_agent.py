from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import User
from apps.shipments.models import Assignment, Shipment

from ...models import LocationPing


class Command(BaseCommand):
    help = "Move one demo agent along a local delivery path."

    def add_arguments(self, parser):
        parser.add_argument("email")
        parser.add_argument("--points", type=int, default=5)

    def handle(self, *args, **options):
        email = options["email"]
        agent = User.objects.filter(email=email.lower(), role=User.Role.AGENT).first()
        if agent is None:
            raise CommandError("Agent not found.")
        active = (
            Assignment.objects.select_related(
                "shipment",
                "shipment__destination_hub",
            )
            .filter(
                agent=agent,
                kind=Assignment.Kind.DELIVERY,
                status=Assignment.Status.ACTIVE,
                shipment__status=Shipment.Status.OUT_FOR_DELIVERY,
            )
            .first()
        )
        if active is None:
            raise CommandError("Agent has no active OUT_FOR_DELIVERY shipment.")

        hub = active.shipment.destination_hub
        start_lat = float(hub.lat) - 0.01
        start_lng = float(hub.lng) - 0.01
        points = max(1, options["points"])
        for index in range(points):
            ratio = (index + 1) / points
            LocationPing.objects.create(
                organization_id=agent.organization_id,
                agent=agent,
                lat=start_lat + (0.02 * ratio),
                lng=start_lng + (0.02 * ratio),
            )
        self.stdout.write(
            self.style.SUCCESS(
                f"Created {points} demo location ping(s) for {email}."
            )
        )
