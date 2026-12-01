from rest_framework import serializers

from .models import Hub


class HubOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Hub
        fields = ("id", "name", "city")


class LocationPingSerializer(serializers.Serializer):
    lat = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-90,
        max_value=90,
    )
    lng = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        min_value=-180,
        max_value=180,
    )
