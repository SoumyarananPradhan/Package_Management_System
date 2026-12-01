from celery import shared_task

from .services import prune_expired_idempotency_keys


@shared_task
def prune_idempotency_keys():
    return prune_expired_idempotency_keys()
