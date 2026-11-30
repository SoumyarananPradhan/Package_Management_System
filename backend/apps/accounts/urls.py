from django.urls import path

from .views import CSRFView, LoginView, LogoutView, MeView, RegisterView

urlpatterns = [
    path("auth/csrf", CSRFView.as_view()),
    path("auth/register", RegisterView.as_view()),
    path("auth/login", LoginView.as_view()),
    path("auth/logout", LogoutView.as_view()),
    path("auth/me", MeView.as_view()),
]
