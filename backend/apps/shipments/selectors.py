from apps.accounts.models import User
from apps.shipments.models import Shipment
from apps.tracking.models import Hub


def shipment_queryset_for(user):
    if user.role == User.Role.OPS:
        return Shipment.objects.all()
    return Shipment.objects.filter(customer=user)


def shipment_visible_queryset_for(user):
    if user.role == User.Role.OPS:
        return Shipment.objects.all()
    if user.role == User.Role.CUSTOMER:
        return Shipment.objects.filter(customer=user)
    if user.role == User.Role.AGENT:
        return Shipment.objects.filter(
            assignments__agent=user,
            assignments__status="ACTIVE",
        ).distinct()
    return Shipment.objects.none()


def hub_for_pincode(pincode: str):
    return Hub.objects.filter(pincode_prefix=pincode[:3]).first()
