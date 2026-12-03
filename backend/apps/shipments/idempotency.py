import hashlib
import json
from datetime import timedelta

from django.core.serializers.json import DjangoJSONEncoder
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException

from .models import IdempotencyKey

IDEMPOTENCY_KEY_TTL = timedelta(hours=24)


class IdempotencyConflict(APIException):
    status_code = 422
    default_detail = "This idempotency key was used with a different request."
    default_code = "idempotency_conflict"


def canonical_request_hash(method: str, path: str, body) -> str:
    canonical = json.dumps(
        body if isinstance(body, dict) else {},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    payload = f"{method.upper()} {path} {canonical}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def json_safe_response(response_body):
    return json.loads(
        json.dumps(
            response_body,
            cls=DjangoJSONEncoder,
            ensure_ascii=False,
        )
    )


def idempotent_request(*, user, key, request_hash, work):
    if not key:
        return work()

    with transaction.atomic():
        existing = (
            IdempotencyKey.objects.select_for_update()
            .filter(
                organization_id=user.organization_id,
                user=user,
                key=key,
            )
            .first()
        )
        if (
            existing is not None
            and existing.created_at <= timezone.now() - IDEMPOTENCY_KEY_TTL
        ):
            existing.delete()
            existing = None
        if existing is not None:
            if existing.request_hash != request_hash:
                raise IdempotencyConflict()
            return existing.response_status, existing.response_body

        try:
            with transaction.atomic():
                record = IdempotencyKey.objects.create(
                    organization_id=user.organization_id,
                    user=user,
                    key=key,
                    request_hash=request_hash,
                    response_status=202,
                    response_body={},
                )
        except IntegrityError as conflict:
            record = (
                IdempotencyKey.objects.select_for_update()
                .filter(
                    organization_id=user.organization_id,
                    user=user,
                    key=key,
                )
                .first()
            )
            if record is None:
                raise
            if record.request_hash != request_hash:
                raise IdempotencyConflict() from conflict
            return record.response_status, record.response_body

        response_status, response_body = work()
        response_body = json_safe_response(response_body)
        record.response_status = response_status
        record.response_body = response_body
        record.save(update_fields=["response_status", "response_body"])
        return response_status, response_body
