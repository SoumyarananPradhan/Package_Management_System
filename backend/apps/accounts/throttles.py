from django.conf import settings
from rest_framework.throttling import SimpleRateThrottle


def get_client_ip(request) -> str:
    remote_addr = request.META.get("REMOTE_ADDR") or "unknown"
    num_proxies = getattr(settings, "NUM_PROXIES", 0)
    if num_proxies <= 0:
        return remote_addr

    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if not forwarded_for:
        return remote_addr

    addresses = [
        address.strip()
        for address in forwarded_for.split(",")
        if address.strip()
    ]
    addresses.append(remote_addr)
    index = len(addresses) - num_proxies - 1
    if index < 0:
        return remote_addr
    return addresses[index]


class LoginThrottle(SimpleRateThrottle):
    scope = "login"

    def get_cache_key(self, request, view):
        ident = get_client_ip(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class RegisterThrottle(SimpleRateThrottle):
    scope = "register"

    def get_cache_key(self, request, view):
        ident = get_client_ip(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}
