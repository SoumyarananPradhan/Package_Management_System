from django.urls import path

from .views import AgentLocationView, OpsHubsView

urlpatterns = [
    path("ops/hubs", OpsHubsView.as_view()),
    path("agent/location", AgentLocationView.as_view()),
]
