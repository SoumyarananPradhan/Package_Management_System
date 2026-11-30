from math import ceil


def calculate_price_paise(
    *,
    weight_grams: int,
    origin_hub_id: int,
    destination_hub_id: int,
) -> int:
    if weight_grams < 1 or weight_grams > 30000:
        raise ValueError("Weight must be between 1 and 30000 grams.")

    price = 5000
    if weight_grams > 500:
        price += ceil((weight_grams - 500) / 500) * 2000
    if origin_hub_id != destination_hub_id:
        price += 4000
    return price
