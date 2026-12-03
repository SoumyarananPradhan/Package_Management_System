from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.generic import TemplateView
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
)

from config.health import healthz, readyz

urlpatterns = [
    path("healthz", healthz, name="healthz"),
    path("healthz/", healthz),
    path("readyz", readyz, name="readyz"),
    path("readyz/", readyz),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.shipments.urls")),
    path("api/v1/", include("apps.tracking.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
    re_path(
        r"^(?!api(?:/|$)|admin(?:/|$)|static(?:/|$)|healthz/?$|readyz/?$).*$",
        TemplateView.as_view(template_name="index.html"),
        name="spa",
    ),
]

if settings.ENABLE_ADMIN:
    urlpatterns.insert(4, path("admin/", admin.site.urls))
