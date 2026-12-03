from django.urls import path

from .views import (
    AgentTasksView,
    OpsAgentsView,
    OpsBulkAssignmentView,
    OpsShipmentsView,
    OpsSummaryView,
    PublicTrackingView,
    QuoteView,
    ShipmentAssignmentView,
    ShipmentDetailView,
    ShipmentListView,
    ShipmentLiveView,
    ShipmentTransitionView,
)

urlpatterns = [
    path("quotes", QuoteView.as_view()),
    path("shipments", ShipmentListView.as_view()),
    path("shipments/<int:shipment_id>", ShipmentDetailView.as_view()),
    path(
        "shipments/<int:shipment_id>/live",
        ShipmentLiveView.as_view(),
    ),
    path(
        "public/track/<str:tracking_number>",
        PublicTrackingView.as_view(),
    ),
    path(
        "shipments/<int:shipment_id>/transitions",
        ShipmentTransitionView.as_view(),
    ),
    path(
        "shipments/<int:shipment_id>/assignments",
        ShipmentAssignmentView.as_view(),
    ),
    path("agent/tasks", AgentTasksView.as_view()),
    path("ops/shipments", OpsShipmentsView.as_view()),
    path("ops/agents", OpsAgentsView.as_view()),
    path("ops/assignments/bulk", OpsBulkAssignmentView.as_view()),
    path("ops/summary", OpsSummaryView.as_view()),
]
