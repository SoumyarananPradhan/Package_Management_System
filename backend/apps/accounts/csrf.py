from rest_framework.authentication import CSRFCheck
from rest_framework.exceptions import PermissionDenied


class EnforceCSRFMixin:
    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        check = CSRFCheck(lambda request: None)
        check.process_request(request._request)
        reason = check.process_view(request._request, None, (), {})
        if reason:
            raise PermissionDenied(
                detail="CSRF validation failed.",
                code="csrf_failed",
            )
