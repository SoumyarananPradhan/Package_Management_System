from django.db.models import Q
from django_filters import rest_framework as filters

from .models import Shipment


class ShipmentFilter(filters.FilterSet):
    status = filters.ChoiceFilter(choices=Shipment.Status.choices)
    origin_hub = filters.NumberFilter(field_name="origin_hub_id")
    destination_hub = filters.NumberFilter(field_name="destination_hub_id")
    tracking_number = filters.CharFilter(field_name="tracking_number")

    class Meta:
        model = Shipment
        fields = ("status", "origin_hub", "destination_hub", "tracking_number")


class OpsShipmentFilter(ShipmentFilter):
    hub = filters.NumberFilter(method="filter_route_hub")

    def filter_route_hub(self, queryset, name, value):
        return queryset.filter(
            Q(origin_hub_id=value) | Q(destination_hub_id=value)
        )

    class Meta:
        model = Shipment
        fields = ShipmentFilter.Meta.fields + ("hub",)
