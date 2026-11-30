from celery import shared_task

from .services import prune_location_pings as prune_location_ping_rows


@shared_task
def prune_location_pings():
    return prune_location_ping_rows()
