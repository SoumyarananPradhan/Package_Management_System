from django.urls import path

from .views import (
    AgentLocationView,
    BranchDetailView,
    BranchListView,
    OpsHubsView,
)

urlpatterns = [
    path("branches", BranchListView.as_view()),
    path("branches/<int:branch_id>", BranchDetailView.as_view()),
    path("ops/hubs", OpsHubsView.as_view()),
    path("agent/location", AgentLocationView.as_view()),
]
