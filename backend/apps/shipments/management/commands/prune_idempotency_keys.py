from django.core.management.base import BaseCommand

from apps.shipments.services import prune_expired_idempotency_keys


class Command(BaseCommand):
    help = "Delete idempotency keys older than 24 hours."

    def handle(self, *args, **options):
        deleted = prune_expired_idempotency_keys()
        self.stdout.write(self.style.SUCCESS(f"Pruned {deleted} idempotency key(s)."))
