import os

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import CompanySettings, User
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
            company_settings = CompanySettings.get_solo()
            company_settings.require_staff_totp = False
            company_settings.save(update_fields=["require_staff_totp"])
            hubs, service_points = self._seed_branches()
            self._seed_user(
                email="admin@courier.test",
                password=password,
                full_name="Demo Admin",
                role=User.Role.ADMIN,
            )
            ops = self._seed_user(
                email="ops@courier.test",
                password=password,
                full_name="Demo Operations",
                role=User.Role.OPS,
            )
            self._seed_user(
                email="hub-manager@courier.test",
                password=password,
                full_name="Demo Hub Manager",
                role=User.Role.HUB_MANAGER,
                branch=hubs["HYD"],
            )
            self._seed_user(
                email="finance@courier.test",
                password=password,
                full_name="Demo Finance",
                role=User.Role.FINANCE,
            )
            for code, branch in service_points.items():
                self._seed_user(
                    email=f"{code.lower()}-counter@courier.test",
                    password=password,
                    full_name=f"{code} Counter Staff",
                    role=User.Role.COUNTER_STAFF,
                    branch=branch,
                )
            agents = {}
            for code, hub in hubs.items():
                email = f"{code.lower()}-agent@courier.test"
                agent = self._seed_user(
                    email=email,
                    password=password,
                    full_name=f"{code} Demo Agent",
                    role=User.Role.AGENT,
                    branch=hub,
                )
                AgentProfile.objects.update_or_create(
                    user=agent,
                    defaults={
                        "organization": None,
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
                pickup_agent=agents["hyd-agent@courier.test"],
                delivery_agent=agents["blr-agent@courier.test"],
                origin=hubs["HYD"],
                destination=hubs["BLR"],
            )

        self.stdout.write(self.style.SUCCESS("Demo data is ready."))

    def _seed_branches(self):
        hub_specs = [
            ("HYD", "Hyderabad Hub", "Hyderabad", "500", "17.385000", "78.486700"),
            ("BLR", "Bengaluru Hub", "Bengaluru", "560", "12.971600", "77.594600"),
        ]
        hubs = {}
        for code, name, city, prefix, lat, lng in hub_specs:
            hub, _ = Hub.objects.update_or_create(
                code=code,
                defaults={
                    "organization": None,
                    "branch_type": Hub.Type.HUB,
                    "parent_hub": None,
                    "name": name,
                    "city": city,
                    "pincode_prefix": prefix,
                    "address": f"1 {city} Main Road",
                    "lat": lat,
                    "lng": lng,
                    "is_active": True,
                },
            )
            hubs[code] = hub
        point_specs = [
            ("HYD-01", "Hyderabad Counter 1", "Hyderabad", "501", hubs["HYD"]),
            ("HYD-02", "Hyderabad Counter 2", "Hyderabad", "502", hubs["HYD"]),
            ("BLR-01", "Bengaluru Counter 1", "Bengaluru", "561", hubs["BLR"]),
        ]
        service_points = {}
        for code, name, city, prefix, parent in point_specs:
            branch, _ = Hub.objects.update_or_create(
                code=code,
                defaults={
                    "organization": None,
                    "branch_type": Hub.Type.SERVICE_POINT,
                    "parent_hub": parent,
                    "name": name,
                    "city": city,
                    "pincode_prefix": prefix,
                    "address": f"2 {city} Market Road",
                    "lat": parent.lat,
                    "lng": parent.lng,
                    "is_active": True,
                },
            )
            service_points[code] = branch
        return hubs, service_points

    def _seed_user(self, *, email, password, full_name, role, branch=None):
        user, _ = User.objects.update_or_create(
            email=email,
            defaults={
                "organization": None,
                "branch": branch,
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
