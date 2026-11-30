from django.db import OperationalError, connection
from django.http import JsonResponse


def healthz(_request):
    return JsonResponse({"status": "ok"})


def readyz(_request):
    try:
        connection.ensure_connection()
    except OperationalError:
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ok"})
