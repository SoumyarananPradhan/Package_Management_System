from django.core.management.base import BaseCommand

from apps.notifications.services import dispatch_outbox_batch


class Command(BaseCommand):
    help = "Claim and dispatch a small batch of due notification outbox rows."

    def handle(self, *args, **options):
        result = dispatch_outbox_batch()
        self.stdout.write(self.style.SUCCESS(str(result)))
