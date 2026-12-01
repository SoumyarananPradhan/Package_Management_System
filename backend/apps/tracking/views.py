from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .models import Hub, LocationPing
from .serializers import HubOptionSerializer, LocationPingSerializer


class OpsHubsView(APIView):
    @extend_schema(responses=HubOptionSerializer(many=True))
    def get(self, request):
        if request.user.role != "OPS":
            raise PermissionDenied("Only operations users may view hubs.")
        hubs = Hub.objects.order_by("name", "city", "id")
        return Response(HubOptionSerializer(hubs, many=True).data)


class AgentLocationThrottle(SimpleRateThrottle):
    scope = "agent_location"

    def get_cache_key(self, request, view):
        ident = getattr(request.user, "pk", self.get_ident(request))
        return self.cache_format % {"scope": self.scope, "ident": ident}


class LocationConflict(APIException):
    status_code = 409
    default_detail = "Location updates are allowed only while out for delivery."
    default_code = "location_conflict"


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
        from apps.shipments.models import Assignment, Shipment
        active_delivery = Assignment.objects.filter(
            agent=request.user,
            kind=Assignment.Kind.DELIVERY,
            status=Assignment.Status.ACTIVE,
            shipment__status=Shipment.Status.OUT_FOR_DELIVERY,
        ).exists()
        if not active_delivery:
            raise LocationConflict()
        ping = LocationPing.objects.create(
            agent=request.user,
            lat=serializer.validated_data["lat"],
            lng=serializer.validated_data["lng"],
        )
        profile = request.user.agent_profile
        profile.last_lat = ping.lat
        profile.last_lng = ping.lng
        profile.last_seen_at = timezone.now()
        profile.save(update_fields=["last_lat", "last_lng", "last_seen_at"])
        return Response(LocationPingSerializer(ping).data, status=201)
