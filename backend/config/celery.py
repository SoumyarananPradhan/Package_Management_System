import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("courier_tracker")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()

app.conf.beat_schedule = {
    "dispatch-outbox-every-60-seconds": {
        "task": "apps.notifications.tasks.dispatch_outbox",
        "schedule": 60.0,
    },
    "prune-location-pings-every-60-seconds": {
        "task": "apps.tracking.tasks.prune_location_pings",
        "schedule": 60.0,
    },
    "prune-idempotency-keys-every-hour": {
        "task": "apps.shipments.tasks.prune_idempotency_keys",
        "schedule": 3600.0,
    },
}
