from django.core.management.base import BaseCommand

from apps.tracking.services import prune_location_pings


class Command(BaseCommand):
    help = "Delete location pings older than 24 hours."

    def handle(self, *args, **options):
        deleted = prune_location_pings()
        self.stdout.write(self.style.SUCCESS(f"Pruned {deleted} location ping(s)."))
