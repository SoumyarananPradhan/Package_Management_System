import re

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

TRACKING_NUMBER_RE = re.compile(r"^CT[0-9A-HJKMNP-TV-Z]{12}$")


class PublicTimelineItemSerializer(serializers.Serializer):
    status = serializers.CharField()
    public_note = serializers.CharField()
    time = serializers.DateTimeField()


class PublicTrackingSerializer(serializers.Serializer):
    tracking_number = serializers.CharField()
    status = serializers.CharField()
    origin_city = serializers.CharField(source="origin_hub.city")
    destination_city = serializers.CharField(source="destination_hub.city")
    timeline = serializers.SerializerMethodField()

    @extend_schema_field(PublicTimelineItemSerializer(many=True))
    def get_timeline(self, obj):
        return [
            {
                "status": event.to_status,
                "public_note": event.public_note,
                "time": event.created_at,
            }
            for event in obj.tracking_events.all()
        ]
