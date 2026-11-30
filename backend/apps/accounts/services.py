from django.contrib.auth import authenticate
from django.db import IntegrityError

from .models import User


def register_customer(
    *,
    email: str,
    full_name: str,
    password: str,
    phone: str = "",
):
    try:
        return User.objects.create_user(
            email=email,
            password=password,
            full_name=full_name,
            phone=phone,
            role=User.Role.CUSTOMER,
        )
    except IntegrityError as exc:
        raise ValueError("A user with this email already exists.") from exc


def login_user(*, request, email: str, password: str):
    return authenticate(request=request, username=email, password=password)
