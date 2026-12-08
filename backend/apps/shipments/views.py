from datetime import timedelta

from django.http import Http404
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsCustomer

from .core_serializers import (
    AssignmentResponseSerializer,
    AssignmentSerializer,
    BulkAssignmentResponseSerializer,
    BulkAssignmentSerializer,
    OpsAgentSerializer,
    OpsSummaryQuerySerializer,
    OpsSummarySerializer,
    QuoteResponseSerializer,
    ShipmentLiveSerializer,
    TransitionSerializer,
)
from .filters import OpsShipmentFilter, ShipmentFilter
from .idempotency import canonical_request_hash, idempotent_request
from .models import Shipment
from .public_tracking import TRACKING_NUMBER_RE, PublicTrackingSerializer
from .selectors import (
    active_assignments_for_agent,
    agent_profiles_for_user,
    branch_exists_for_user,
    latest_location_ping_for_shipment,
    live_shipment_for_user,
    ops_summary_for,
    public_shipment_by_tracking_number,
    shipment_detail_for_user,
    shipment_for_user,
    shipment_queryset_for,
)
from .serializers import (
    AgentTaskSerializer,
    CreateShipmentSerializer,
    QuoteSerializer,
    ShipmentDetailSerializer,
    ShipmentSerializer,
)
from .services import (
    assign_shipment,
    bulk_assign_shipments,
    create_shipment,
    transition_shipment,
)


class QuoteView(APIView):
    @extend_schema(
        request=QuoteSerializer,
        responses={200: QuoteResponseSerializer},
    )
    def post(self, request):
        if request.user.role == User.Role.FINANCE:
            raise PermissionDenied("Finance cannot request shipment quotes.")
        serializer = QuoteSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        origin = serializer.validated_data["_origin"]
        destination = serializer.validated_data["_destination"]
        from .pricing import calculate_price_paise
        price = calculate_price_paise(
            weight_grams=serializer.validated_data["weight_grams"],
            origin_hub_id=origin.id,
            destination_hub_id=destination.id,
        )
        return Response(
            {
                "price_paise": price,
                "origin_hub_id": origin.id,
                "destination_hub_id": destination.id,
            }
        )


class ShipmentListView(GenericAPIView):
    filter_backends = (DjangoFilterBackend,)
    filterset_class = ShipmentFilter
    serializer_class = ShipmentSerializer
    @extend_schema(responses=ShipmentSerializer(many=True))
    def get(self, request):
        if request.user.role not in (
            User.Role.CUSTOMER,
            User.Role.ADMIN,
            User.Role.OPS,
            User.Role.HUB_MANAGER,
            User.Role.AGENT,
            User.Role.FINANCE,
        ):
            raise PermissionDenied(
                "Only customers and operations may list shipments."
            )
        queryset = shipment_queryset_for(request.user).select_related(
            "customer",
            "origin_hub",
            "destination_hub",
        ).prefetch_related("tracking_events", "assignments")
        for backend in list(self.filter_backends):
            queryset = backend().filter_queryset(request, queryset, self)
        page = self.paginate_queryset(queryset)
        if page is not None:
            return self.get_paginated_response(ShipmentSerializer(page, many=True).data)
        return Response(ShipmentSerializer(queryset, many=True).data)

    @extend_schema(
        request=CreateShipmentSerializer,
        responses={201: ShipmentSerializer},
    )
    def post(self, request):
        if not request.headers.get("Idempotency-Key"):
            from rest_framework.exceptions import ValidationError

            raise ValidationError({"Idempotency-Key": "This header is required."})
        if not IsCustomer().has_permission(request, self):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Only customers can create shipments.")

        serializer = CreateShipmentSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        idempotency_key = request.headers.get("Idempotency-Key")
        request_hash = canonical_request_hash(
            request.method,
            request.path,
            request.data,
        )
        origin = serializer.validated_data["_origin"]
        destination = serializer.validated_data["_destination"]

        def work():
            shipment = create_shipment(
                customer=request.user,
                sender=serializer.validated_data["sender"],
                recipient=serializer.validated_data["recipient"],
                weight_grams=serializer.validated_data["weight_grams"],
                declared_value_paise=serializer.validated_data["declared_value_paise"],
                origin_hub=origin,
                destination_hub=destination,
            )
            body = ShipmentSerializer(shipment).data
            return status.HTTP_201_CREATED, body

        response_status, body = idempotent_request(
            user=request.user,
            key=idempotency_key,
            request_hash=request_hash,
            work=work,
        )
        return Response(body, status=response_status)


class ShipmentDetailView(APIView):
    @extend_schema(responses=ShipmentDetailSerializer)
    def get(self, request, shipment_id):
        shipment = shipment_detail_for_user(
            user=request.user,
            shipment_id=shipment_id,
        )
        if shipment is None:
            raise Http404
        response = Response(
            ShipmentDetailSerializer(
                shipment,
                context={"request": request},
            ).data
        )
        response["Cache-Control"] = "no-store"
        return response


class ShipmentTransitionView(APIView):
    @extend_schema(request=TransitionSerializer, responses={200: ShipmentSerializer})
    def post(self, request, shipment_id):
        idempotency_key = request.headers.get("Idempotency-Key")
        if not idempotency_key:
            raise ValidationError({"Idempotency-Key": "This header is required."})
        serializer = TransitionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_hash = canonical_request_hash(
            request.method,
            request.path,
            request.data,
        )
        data = dict(serializer.validated_data)
        data["otp"] = str(data.get("otp", "")) if "otp" in data else None
        data["hub_id"] = (
            data["hub_id"] if "hub_id" in data else None
        )

        def work():
            result = transition_shipment(
                shipment_id=shipment_id,
                actor=request.user,
                to_status=data["to_status"],
                data=data,
                request_id=request.audit_request_id,
            )
            if not result["ok"]:
                return status.HTTP_400_BAD_REQUEST, {
                    "code": result["code"],
                    "otp_failed_tries": result.get("otp_failed_tries"),
                }
            shipment = shipment_for_user(
                user=request.user,
                shipment_id=shipment_id,
            )
            if shipment is None:
                raise Http404
            return status.HTTP_200_OK, ShipmentSerializer(
                shipment,
                context={"request": request},
            ).data

        response_status, body = idempotent_request(
            user=request.user,
            key=idempotency_key,
            request_hash=request_hash,
            work=work,
        )
        if response_status == status.HTTP_400_BAD_REQUEST:
            return Response(
                {
                    "error": {
                        "code": body["code"],
                        "message": "Shipment transition failed.",
                        "details": {
                            key: value
                            for key, value in body.items()
                            if key != "code"
                        },
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(body, status=response_status)


class ShipmentAssignmentView(APIView):
    @extend_schema(
        request=AssignmentSerializer,
        responses={201: AssignmentResponseSerializer},
    )
    def post(self, request, shipment_id):
        serializer = AssignmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assignment = assign_shipment(
            shipment_id=shipment_id,
            agent_id=serializer.validated_data["agent_id"],
            kind=serializer.validated_data["kind"],
            assigned_by=request.user,
            replaces_assignment_id=serializer.validated_data[
                "replaces_assignment_id"
            ],
            request_id=request.audit_request_id,
        )
        return Response(
            {
                "id": assignment.id,
                "shipment": assignment.shipment_id,
                "agent": assignment.agent_id,
                "kind": assignment.kind,
                "status": assignment.status,
            },
            status=status.HTTP_201_CREATED,
        )


class OpsBulkAssignmentView(APIView):
    @extend_schema(
        parameters=[
            OpenApiParameter(
                name="Idempotency-Key",
                type=str,
                location=OpenApiParameter.HEADER,
                required=True,
            ),
        ],
        request=BulkAssignmentSerializer,
        responses={200: BulkAssignmentResponseSerializer},
    )
    def post(self, request):
        if request.user.role not in (
            User.Role.ADMIN,
            User.Role.OPS,
            User.Role.HUB_MANAGER,
        ):
            raise PermissionDenied("Only operations users may assign shipments.")
        idempotency_key = request.headers.get("Idempotency-Key")
        if not idempotency_key:
            raise ValidationError(
                {"Idempotency-Key": "This header is required."}
            )

        serializer = BulkAssignmentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_hash = canonical_request_hash(
            request.method,
            request.path,
            request.data,
        )
        data = serializer.validated_data

        def work():
            return status.HTTP_200_OK, bulk_assign_shipments(
                items=data["items"],
                agent_id=data["agent_id"],
                kind=data["kind"],
                assigned_by=request.user,
                request_id=request.audit_request_id,
            )

        response_status, body = idempotent_request(
            user=request.user,
            key=idempotency_key,
            request_hash=request_hash,
            work=work,
        )
        return Response(body, status=response_status)


class AgentTasksView(APIView):
    @extend_schema(responses=AgentTaskSerializer(many=True))
    def get(self, request):
        if request.user.role != "AGENT":
            raise PermissionDenied("Only agents may view tasks.")
        assignments = active_assignments_for_agent(
            agent_id=request.user.id,
        )
        task_assignments = list(assignments)
        shipments = [assignment.shipment for assignment in task_assignments]
        return Response(
            AgentTaskSerializer(
                shipments,
                many=True,
                context={
                    "request": request,
                    "task_kind_by_shipment": {
                        assignment.shipment_id: assignment.kind
                        for assignment in task_assignments
                    },
                },
            ).data
        )


class OpsShipmentsView(GenericAPIView):
    filter_backends = (DjangoFilterBackend,)
    filterset_class = OpsShipmentFilter
    serializer_class = ShipmentSerializer

    @extend_schema(responses=ShipmentSerializer(many=True))
    def get(self, request):
        if request.user.role not in (
            User.Role.ADMIN,
            User.Role.OPS,
            User.Role.HUB_MANAGER,
            User.Role.FINANCE,
        ):
            raise PermissionDenied("Only operations users may view this.")
        queryset = shipment_queryset_for(request.user).select_related(
            "customer",
            "origin_hub",
            "destination_hub",
        ).prefetch_related("tracking_events", "assignments")
        for backend in list(self.filter_backends):
            queryset = backend().filter_queryset(request, queryset, self)
        page = self.paginate_queryset(queryset)
        if page is not None:
            return self.get_paginated_response(
                ShipmentSerializer(
                    page,
                    many=True,
                    context={"request": request},
                ).data
            )
        return Response(
            ShipmentSerializer(
                queryset,
                many=True,
                context={"request": request},
            ).data
        )


class OpsAgentsView(APIView):
    @extend_schema(responses={200: OpsAgentSerializer(many=True)})
    def get(self, request):
        if request.user.role not in (
            User.Role.ADMIN,
            User.Role.OPS,
            User.Role.HUB_MANAGER,
        ):
            raise PermissionDenied("Only operations users may view agents.")
        profiles = agent_profiles_for_user(request.user)
        return Response(
            [
                {
                    "id": profile.id,
                    "user": profile.user_id,
                    "email": profile.user.email,
                    "full_name": profile.user.full_name,
                    "hub": profile.hub_id,
                    "hub_code": profile.hub.code,
                    "is_available": profile.is_available,
                    "last_lat": profile.last_lat,
                    "last_lng": profile.last_lng,
                    "last_seen_at": profile.last_seen_at,
                }
                for profile in profiles
            ]
        )


class OpsSummaryView(APIView):
    @extend_schema(
        parameters=[
            OpenApiParameter(
                name="hub",
                type=int,
                location=OpenApiParameter.QUERY,
                required=False,
                description=(
                    "Limit agent assignment totals to agents based at this hub."
                ),
            ),
        ],
        responses={200: OpsSummarySerializer},
    )
    def get(self, request):
        if request.user.role not in (User.Role.ADMIN, User.Role.OPS):
            raise PermissionDenied("Only operations users may view summary.")
        query_serializer = OpsSummaryQuerySerializer(data=request.query_params)
        query_serializer.is_valid(raise_exception=True)
        hub_id = query_serializer.validated_data.get("hub")
        if hub_id is not None and not branch_exists_for_user(
            user=request.user,
            branch_id=hub_id,
        ):
            raise Http404
        return Response(
            ops_summary_for(
                hub_id=hub_id,
            )
        )


class PublicTrackingThrottle(SimpleRateThrottle):
    scope = "public_tracking"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class PublicTrackingView(APIView):
    authentication_classes = ()
    permission_classes = ()
    throttle_classes = (PublicTrackingThrottle,)

    @extend_schema(responses=PublicTrackingSerializer)
    def get(self, request, tracking_number):
        if not TRACKING_NUMBER_RE.fullmatch(tracking_number):
            raise Http404
        shipment = public_shipment_by_tracking_number(
            tracking_number,
        )
        if shipment is None:
            raise Http404
        return Response(
            PublicTrackingSerializer(shipment).data
        )


class ShipmentLiveView(APIView):
    @extend_schema(responses={200: ShipmentLiveSerializer})
    def get(self, request, shipment_id):
        shipment = live_shipment_for_user(
            user=request.user,
            shipment_id=shipment_id,
        )
        if shipment is None:
            raise Http404
        if shipment.status != Shipment.Status.OUT_FOR_DELIVERY:
            return Response({"location": None, "stale": None})
        ping = latest_location_ping_for_shipment(
            shipment_id=shipment.id,
            after=shipment.out_for_delivery_at,
        )
        if ping is None:
            return Response({"location": None, "stale": True})
        stale = timezone.now() - ping.recorded_at > timedelta(minutes=2)
        return Response(
            {
                "location": {
                    "lat": ping.lat,
                    "lng": ping.lng,
                    "recorded_at": ping.recorded_at,
                },
                "stale": stale,
            }
        )
