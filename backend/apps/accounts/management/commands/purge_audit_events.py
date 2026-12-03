from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounts.models import AuditEvent

AUDIT_RETENTION_DAYS = 365


class Command(BaseCommand):
    help = "Purge audit events older than the documented 365-day retention period."

    def handle(self, *args, **options):
        cutoff = timezone.now() - timedelta(days=AUDIT_RETENTION_DAYS)
        deleted, _details = AuditEvent.objects.purge_before(cutoff)
        self.stdout.write(
            self.style.SUCCESS(
                f"Purged {deleted} audit event(s) older than "
                f"{AUDIT_RETENTION_DAYS} days."
            )
        )
