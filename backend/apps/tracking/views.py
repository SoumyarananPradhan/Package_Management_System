from django.http import Http404
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import GenericAPIView
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.accounts.permissions import CanViewBranches, IsAdmin

from .models import Branch
from .selectors import branch_for_user, branches_for_user
from .serializers import (
    BranchSerializer,
    HubOptionSerializer,
    LocationPingSerializer,
)
from .services import create_location_ping, save_branch


class BranchListView(GenericAPIView):
    serializer_class = BranchSerializer

    def get_permissions(self):
        permission_class = (
            IsAdmin if self.request.method == "POST" else CanViewBranches
        )
        return [permission_class()]

    @extend_schema(responses=BranchSerializer(many=True))
    def get(self, request):
        branches = branches_for_user(request.user).select_related("parent_hub")
        return Response(BranchSerializer(branches, many=True).data)

    @extend_schema(request=BranchSerializer, responses={201: BranchSerializer})
    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        branch = save_branch(data=serializer.validated_data)
        return Response(
            self.get_serializer(branch).data,
            status=201,
        )


class BranchDetailView(GenericAPIView):
    serializer_class = BranchSerializer

    def get_permissions(self):
        permission_class = (
            IsAdmin if self.request.method == "PATCH" else CanViewBranches
        )
        return [permission_class()]

    def get(self, request, branch_id):
        branch = branch_for_user(user=request.user, branch_id=branch_id)
        if branch is None:
            raise Http404
        return Response(self.get_serializer(branch).data)

    @extend_schema(request=BranchSerializer, responses=BranchSerializer)
    def patch(self, request, branch_id):
        branch = Branch.objects.filter(pk=branch_id).first()
        if branch is None:
            raise Http404
        serializer = self.get_serializer(branch, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        branch = save_branch(
            branch=branch,
            data=serializer.validated_data,
        )
        return Response(self.get_serializer(branch).data)


class OpsHubsView(APIView):
    permission_classes = (CanViewBranches,)

    @extend_schema(responses=HubOptionSerializer(many=True))
    def get(self, request):
        hubs = branches_for_user(request.user).filter(
            branch_type=Branch.Type.HUB,
        )
        return Response(HubOptionSerializer(hubs, many=True).data)


class AgentLocationThrottle(SimpleRateThrottle):
    scope = "agent_location"

    def get_cache_key(self, request, view):
        ident = getattr(request.user, "pk", self.get_ident(request))
        return self.cache_format % {"scope": self.scope, "ident": ident}


class AgentLocationView(APIView):
    throttle_classes = (AgentLocationThrottle,)
    @extend_schema(
        request=LocationPingSerializer,
        responses={201: LocationPingSerializer},
    )
    def post(self, request):
        if request.user.role != "AGENT":
            raise PermissionDenied("Only agents may submit location.")
        serializer = LocationPingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ping = create_location_ping(
            agent=request.user,
            lat=serializer.validated_data["lat"],
            lng=serializer.validated_data["lng"],
        )
        return Response(LocationPingSerializer(ping).data, status=201)
