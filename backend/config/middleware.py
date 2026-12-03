import uuid


class RequestIdMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.audit_request_id = uuid.uuid4().hex
        response = self.get_response(request)
        response["X-Request-ID"] = request.audit_request_id
        return response
