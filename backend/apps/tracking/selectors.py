from .models import Hub


def hubs_for_organization(organization_id: int):
    return Hub.objects.filter(
        organization_id=organization_id,
    ).order_by("name", "city", "id")
