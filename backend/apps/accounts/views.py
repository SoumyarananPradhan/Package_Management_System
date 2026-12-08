from django.contrib.auth import login, logout
from django.middleware.csrf import get_token
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .audit import record_audit_event
from .csrf import EnforceCSRFMixin
from .models import CompanySettings
from .permissions import IsAdmin
from .selectors import audit_events, staff_users, user_by_email
from .serializers import (
    AuditEventSerializer,
    AuditFilterSerializer,
    CompanySettingsSerializer,
    CSRFResponseSerializer,
    EmptySerializer,
    LoginSerializer,
    RegisterSerializer,
    StaffAssignmentSerializer,
    UserSerializer,
)
from .services import assign_staff_role, login_user, register_customer
from .throttles import LoginThrottle, RegisterThrottle


class CSRFView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)

    @extend_schema(responses=CSRFResponseSerializer)
    def get(self, request):
        get_token(request)
        return Response({"detail": "CSRF cookie set."})


class RegisterView(EnforceCSRFMixin, APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (RegisterThrottle,)

    @extend_schema(
        request=RegisterSerializer,
        responses={201: UserSerializer},
    )
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = register_customer(**serializer.validated_data)
        login(request, user)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class LoginView(EnforceCSRFMixin, APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (LoginThrottle,)

    @extend_schema(
        request=LoginSerializer,
        responses={200: UserSerializer},
    )
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = login_user(request=request, **serializer.validated_data)
        if user is None:
            account = user_by_email(serializer.validated_data["email"])
            record_audit_event(
                organization=None,
                actor=None,
                action="auth.login.failed",
                target_type="user" if account is not None else "",
                target_id=account.id if account is not None else None,
                request_id=request.audit_request_id,
            )
            return Response(
                {
                    "error": {
                        "code": "invalid_credentials",
                        "message": "Invalid email or password.",
                        "details": None,
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        record_audit_event(
            organization=None,
            actor=user,
            action="auth.login.succeeded",
            target_type="user",
            target_id=user.id,
            request_id=request.audit_request_id,
        )
        login(request, user)
        return Response(UserSerializer(user).data)


class LogoutView(APIView):
    serializer_class = EmptySerializer
    permission_classes = (IsAuthenticated,)

    @extend_schema(responses={204: OpenApiResponse(description="Logged out.")})
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(responses=UserSerializer)
    def get(self, request):
        return Response(UserSerializer(request.user).data)


class CompanySettingsView(GenericAPIView):
    permission_classes = (IsAuthenticated, IsAdmin)
    serializer_class = CompanySettingsSerializer

    @extend_schema(responses=CompanySettingsSerializer)
    def get(self, request):
        return Response(self.get_serializer(CompanySettings.get_solo()).data)

    @extend_schema(
        request=CompanySettingsSerializer,
        responses=CompanySettingsSerializer,
    )
    def patch(self, request):
        settings = CompanySettings.get_solo()
        serializer = self.get_serializer(
            settings,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class StaffListView(GenericAPIView):
    permission_classes = (IsAuthenticated, IsAdmin)
    serializer_class = UserSerializer

    def get(self, request):
        staff = staff_users()
        page = self.paginate_queryset(staff)
        if page is not None:
            return self.get_paginated_response(
                self.get_serializer(page, many=True).data,
            )
        return Response(self.get_serializer(staff, many=True).data)


class StaffAssignmentView(GenericAPIView):
    permission_classes = (IsAuthenticated, IsAdmin)
    serializer_class = StaffAssignmentSerializer

    @extend_schema(request=StaffAssignmentSerializer, responses=UserSerializer)
    def patch(self, request, member_id):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member = assign_staff_role(
            actor=request.user,
            member_id=member_id,
            role=serializer.validated_data["role"],
            branch=serializer.validated_data["branch"],
            request_id=request.audit_request_id,
        )
        return Response(UserSerializer(member).data)


class AuditEventListView(GenericAPIView):
    permission_classes = (IsAuthenticated, IsAdmin)
    serializer_class = AuditEventSerializer

    @extend_schema(
        parameters=[],
        responses=AuditEventSerializer(many=True),
    )
    def get(self, request):
        filters = AuditFilterSerializer(data=request.query_params)
        filters.is_valid(raise_exception=True)
        queryset = audit_events()
        values = filters.validated_data
        if "action" in values:
            queryset = queryset.filter(action=values["action"])
        if "actor_id" in values:
            queryset = queryset.filter(actor_id=values["actor_id"])
        if "target_type" in values:
            queryset = queryset.filter(target_type=values["target_type"])
        if "from_time" in values:
            queryset = queryset.filter(created_at__gte=values["from_time"])
        if "to_time" in values:
            queryset = queryset.filter(created_at__lte=values["to_time"])
        page = self.paginate_queryset(queryset)
        if page is not None:
            return self.get_paginated_response(
                self.get_serializer(page, many=True).data,
            )
        return Response(self.get_serializer(queryset, many=True).data)
