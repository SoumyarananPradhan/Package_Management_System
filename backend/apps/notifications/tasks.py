from celery import shared_task

from .services import dispatch_outbox_batch


@shared_task
def dispatch_outbox():
    return dispatch_outbox_batch()
