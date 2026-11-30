import os

from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import User
from apps.tracking.models import AgentProfile, Hub


class Command(BaseCommand):
    help = "Create or update the demo hubs, agents and customers."

    def handle(self, *args, **options):
        password = os.environ.get("SEED_PASSWORD")
        if not password:
            raise CommandError("SEED_PASSWORD must be set.")

        hub_specs = [
            ("HYD", "Hyderabad Hub", "Hyderabad", "500", "17.385000", "78.486700"),
            ("BLR", "Bengaluru Hub", "Bengaluru", "560", "12.971600", "77.594600"),
            ("MAA", "Chennai Hub", "Chennai", "600", "13.082700", "80.270700"),
        ]
        hubs = {}
        for code, name, city, prefix, lat, lng in hub_specs:
            hub, _ = Hub.objects.update_or_create(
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

        ops, _ = User.objects.update_or_create(
            email="ops@courier.test",
            defaults={
                "full_name": "Demo Operations",
                "phone": "",
                "role": User.Role.OPS,
                "is_staff": True,
            },
        )
        ops.set_password(password)
        ops.save(update_fields=["password"])

        for code in ("HYD", "BLR", "MAA"):
            hub = hubs[code]
            for index in (1, 2):
                email = f"{code.lower()}-agent-{index}@courier.test"
                agent, _ = User.objects.update_or_create(
                    email=email,
                    defaults={
                        "full_name": f"{code} Demo Agent {index}",
                        "phone": "",
                        "role": User.Role.AGENT,
                        "is_staff": False,
                    },
                )
                agent.set_password(password)
                agent.save(update_fields=["password"])
                AgentProfile.objects.update_or_create(
                    user=agent,
                    defaults={"hub": hub, "is_available": True},
                )

        for index in (1, 2):
            email = f"customer-{index}@courier.test"
            customer, _ = User.objects.update_or_create(
                email=email,
                defaults={
                    "full_name": f"Demo Customer {index}",
                    "phone": "",
                    "role": User.Role.CUSTOMER,
                    "is_staff": False,
                },
            )
            customer.set_password(password)
            customer.save(update_fields=["password"])

        self.stdout.write(self.style.SUCCESS("Demo data is ready."))
