from celery import shared_task

from apps.accounts.models import Organization

from .services import dispatch_outbox_batch


@shared_task
def dispatch_outbox():
    result = {"claimed": 0, "sent": 0, "failed": 0}
    for organization_id in Organization.objects.values_list("id", flat=True):
        batch_result = dispatch_outbox_batch(
            organization_id=organization_id,
        )
        for key in result:
            result[key] += batch_result[key]
    return result
