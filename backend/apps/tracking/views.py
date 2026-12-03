from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .serializers import HubOptionSerializer, LocationPingSerializer
from .selectors import hubs_for_organization
from .services import create_location_ping


class OpsHubsView(APIView):
    @extend_schema(responses=HubOptionSerializer(many=True))
    def get(self, request):
        if request.user.role not in ("OPS", "OWNER"):
            raise PermissionDenied("Only operations users may view hubs.")
        hubs = hubs_for_organization(request.user.organization_id)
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
