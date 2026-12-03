from django.core.management.base import BaseCommand

from apps.accounts.models import Organization
from apps.notifications.services import dispatch_outbox_batch


class Command(BaseCommand):
    help = "Claim and dispatch a small batch of due notification outbox rows."

    def handle(self, *args, **options):
        result = {"claimed": 0, "sent": 0, "failed": 0}
        for organization_id in Organization.objects.values_list("id", flat=True):
            batch_result = dispatch_outbox_batch(
                organization_id=organization_id,
            )
            for key in result:
                result[key] += batch_result[key]
        self.stdout.write(self.style.SUCCESS(str(result)))
