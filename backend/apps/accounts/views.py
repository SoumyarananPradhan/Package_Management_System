from django.contrib.auth import login, logout
from django.middleware.csrf import get_token
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .audit import record_audit_event
from .csrf import EnforceCSRFMixin
from .models import User
from .permissions import IsOwner
from .selectors import (
    audit_events_for_organization,
    organization_by_slug,
    user_by_email_for_organization,
)
from .serializers import (
    AcceptInvitationSerializer,
    AuditEventSerializer,
    AuditFilterSerializer,
    CSRFResponseSerializer,
    EmptySerializer,
    LoginSerializer,
    OrganizationInvitationSerializer,
    RegisterOrganizationSerializer,
    RegisterSerializer,
    RoleChangeSerializer,
    UserSerializer,
)
from .services import (
    accept_invitation,
    change_member_role,
    invite_member,
    login_user,
    register_customer,
    register_organization,
)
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
        try:
            user = register_customer(**serializer.validated_data)
        except ValueError as exc:
            raise serializers.ValidationError(
                {"organization_slug": [str(exc)]}
            ) from exc
        login(request, user)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class RegisterOrganizationView(EnforceCSRFMixin, APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (RegisterThrottle,)

    @extend_schema(
        request=RegisterOrganizationSerializer,
        responses={201: UserSerializer},
    )
    def post(self, request):
        serializer = RegisterOrganizationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        owner = register_organization(
            **serializer.validated_data,
            request_id=request.audit_request_id,
        )
        login(request, owner)
        return Response(
            UserSerializer(owner).data,
            status=status.HTTP_201_CREATED,
        )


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
            organization = organization_by_slug(
                serializer.validated_data["organization_slug"],
            )
            account = None
            if organization is not None:
                account = user_by_email_for_organization(
                    organization_id=organization.id,
                    email=serializer.validated_data["email"],
                )
            record_audit_event(
                organization=organization,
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
            organization=user.organization,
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


class OrganizationInvitationView(APIView):
    permission_classes = (IsAuthenticated, IsOwner)

    @extend_schema(
        request=OrganizationInvitationSerializer,
        responses={201: OpenApiResponse(description="Invitation sent.")},
    )
    def post(self, request):
        serializer = OrganizationInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation = invite_member(
            inviter=request.user,
            accept_url=request.build_absolute_uri("/accept-invitation"),
            request_id=request.audit_request_id,
            **serializer.validated_data,
        )
        return Response(
            {
                "id": invitation.id,
                "role": invitation.role,
                "expires_at": invitation.expires_at,
            },
            status=status.HTTP_201_CREATED,
        )


class AcceptInvitationView(EnforceCSRFMixin, APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (RegisterThrottle,)

    @extend_schema(request=AcceptInvitationSerializer, responses={201: UserSerializer})
    def post(self, request):
        serializer = AcceptInvitationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = accept_invitation(
            **serializer.validated_data,
            request_id=request.audit_request_id,
        )
        login(request, user)
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class MemberRoleView(APIView):
    permission_classes = (IsAuthenticated, IsOwner)

    @extend_schema(request=RoleChangeSerializer, responses=UserSerializer)
    def patch(self, request, member_id):
        serializer = RoleChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member = change_member_role(
            owner=request.user,
            member_id=member_id,
            role=serializer.validated_data["role"],
            request_id=request.audit_request_id,
        )
        return Response(UserSerializer(member).data)


class AuditEventListView(GenericAPIView):
    permission_classes = (IsAuthenticated, IsOwner)
    serializer_class = AuditEventSerializer

    @extend_schema(
        parameters=[],
        responses=AuditEventSerializer(many=True),
    )
    def get(self, request):
        filters = AuditFilterSerializer(data=request.query_params)
        filters.is_valid(raise_exception=True)
        queryset = audit_events_for_organization(
            request.user.organization_id,
        )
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
