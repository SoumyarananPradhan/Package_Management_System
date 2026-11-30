from django.urls import path

from .views import AgentLocationView

urlpatterns = [
    path("agent/location", AgentLocationView.as_view()),
]
