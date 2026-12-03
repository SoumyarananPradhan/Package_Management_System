import os

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import Organization, User
from apps.shipments.models import Assignment, Shipment
from apps.shipments.services import (
    assign_shipment,
    create_shipment,
    derive_delivery_otp,
    transition_shipment,
)
from apps.tracking.models import AgentProfile, Hub


class Command(BaseCommand):
    help = "Create or restore the demo hubs, users, and shipment fixtures."

    def handle(self, *args, **options):
        password = os.environ.get("SEED_PASSWORD")
        if not password:
            raise CommandError("SEED_PASSWORD must be set.")

        with transaction.atomic():
            self.organization, _ = Organization.objects.get_or_create(
                slug="demo",
                defaults={"name": "Demo Organization"},
            )
            hubs = self._seed_hubs()
            ops = self._seed_user(
                email="ops@courier.test",
                password=password,
                full_name="Demo Operations",
                role=User.Role.OPS,
            )
            agents = {}
            for code, hub in hubs.items():
                for index in (1, 2):
                    email = f"{code.lower()}-agent-{index}@courier.test"
                    agent = self._seed_user(
                        email=email,
                        password=password,
                        full_name=f"{code} Demo Agent {index}",
                        role=User.Role.AGENT,
                    )
                    AgentProfile.objects.update_or_create(
                        user=agent,
                        defaults={
                            "organization": self.organization,
                            "hub": hub,
                            "is_available": True,
                        },
                    )
                    agents[email] = agent

            customers = []
            for index in (1, 2):
                customers.append(
                    self._seed_user(
                        email=f"customer-{index}@courier.test",
                        password=password,
                        full_name=f"Demo Customer {index}",
                        role=User.Role.CUSTOMER,
                    )
                )

            self._seed_shipments(
                customer=customers[0],
                ops=ops,
                pickup_agent=agents["hyd-agent-1@courier.test"],
                delivery_agent=agents["blr-agent-1@courier.test"],
                origin=hubs["HYD"],
                destination=hubs["BLR"],
            )

        self.stdout.write(self.style.SUCCESS("Demo data is ready."))

    def _seed_hubs(self):
        hub_specs = [
            ("HYD", "Hyderabad Hub", "Hyderabad", "500", "17.385000", "78.486700"),
            ("BLR", "Bengaluru Hub", "Bengaluru", "560", "12.971600", "77.594600"),
            ("MAA", "Chennai Hub", "Chennai", "600", "13.082700", "80.270700"),
        ]
        hubs = {}
        for code, name, city, prefix, lat, lng in hub_specs:
            hub, _ = Hub.objects.update_or_create(
                organization=self.organization,
                code=code,
                defaults={
                    "name": name,
                    "city": city,
                    "pincode_prefix": prefix,
                    "lat": lat,
                    "lng": lng,
                },
            )
            hubs[code] = hub
        return hubs

    def _seed_user(self, *, email, password, full_name, role):
        user, _ = User.objects.update_or_create(
            email=email,
            defaults={
                "organization": self.organization,
                "full_name": full_name,
                "phone": "",
                "role": role,
                "is_staff": False,
                "is_superuser": False,
            },
        )
        if not user.check_password(password):
            user.set_password(password)
            user.save(update_fields=["password"])
        return user

    def _seed_shipments(
        self,
        *,
        customer,
        ops,
        pickup_agent,
        delivery_agent,
        origin,
        destination,
    ):
        for target_status in Shipment.Status.values:
            marker = f"Demo fixture shipment for {target_status}"
            if Shipment.objects.filter(
                customer=customer,
                sender_address=marker,
                status=target_status,
            ).exists():
                continue
            self._create_demo_shipment(
                target_status=target_status,
                marker=marker,
                customer=customer,
                ops=ops,
                pickup_agent=pickup_agent,
                delivery_agent=delivery_agent,
                origin=origin,
                destination=destination,
            )

    def _create_demo_shipment(
        self,
        *,
        target_status,
        marker,
        customer,
        ops,
        pickup_agent,
        delivery_agent,
        origin,
        destination,
    ):
        shipment = create_shipment(
            customer=customer,
            sender={
                "name": "Demo Sender",
                "phone": "+91 9000000001",
                "address": marker,
                "pincode": "500001",
            },
            recipient={
                "name": "Demo Recipient",
                "phone": "+91 9000000002",
                "address": "1 Sample Street",
                "pincode": "560001",
            },
            weight_grams=500,
            declared_value_paise=10000,
            origin_hub=origin,
            destination_hub=destination,
        )

        if target_status == Shipment.Status.CREATED:
            return
        if target_status == Shipment.Status.CANCELLED:
            self._transition(
                shipment=shipment,
                actor=customer,
                to_status=Shipment.Status.CANCELLED,
            )
            return

        assign_shipment(
            shipment_id=shipment.id,
            agent_id=pickup_agent.id,
            kind=Assignment.Kind.PICKUP,
            assigned_by=ops,
            replaces_assignment_id=None,
        )
        if target_status == Shipment.Status.PICKUP_ASSIGNED:
            return

        self._transition(
            shipment=shipment,
            actor=pickup_agent,
            to_status=Shipment.Status.PICKED_UP,
        )
        if target_status == Shipment.Status.PICKED_UP:
            return

        self._transition(
            shipment=shipment,
            actor=ops,
            to_status=Shipment.Status.IN_TRANSIT,
            hub_id=origin.id,
        )
        if target_status == Shipment.Status.IN_TRANSIT:
            return

        assign_shipment(
            shipment_id=shipment.id,
            agent_id=delivery_agent.id,
            kind=Assignment.Kind.DELIVERY,
            assigned_by=ops,
            replaces_assignment_id=None,
        )
        self._transition(
            shipment=shipment,
            actor=delivery_agent,
            to_status=Shipment.Status.OUT_FOR_DELIVERY,
        )
        if target_status == Shipment.Status.OUT_FOR_DELIVERY:
            return

        if target_status == Shipment.Status.DELIVERED:
            shipment.refresh_from_db(
                fields=["delivery_attempts", "out_for_delivery_at"]
            )
            self._transition(
                shipment=shipment,
                actor=delivery_agent,
                to_status=Shipment.Status.DELIVERED,
                otp=derive_delivery_otp(shipment),
            )
            return

        self._transition(
            shipment=shipment,
            actor=delivery_agent,
            to_status=Shipment.Status.DELIVERY_FAILED,
            reason="Demo recipient unavailable",
        )
        if target_status == Shipment.Status.DELIVERY_FAILED:
            return

        self._transition(
            shipment=shipment,
            actor=ops,
            to_status=Shipment.Status.RTO_IN_TRANSIT,
        )
        if target_status == Shipment.Status.RETURNED:
            self._transition(
                shipment=shipment,
                actor=ops,
                to_status=Shipment.Status.RETURNED,
            )

    def _transition(self, *, shipment, actor, to_status, **data):
        result = transition_shipment(
            shipment_id=shipment.id,
            actor=actor,
            to_status=to_status,
            data=data,
        )
        if not result["ok"]:
            raise CommandError(
                f"Could not seed shipment {shipment.id} to {to_status}."
            )
