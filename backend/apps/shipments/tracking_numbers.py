import secrets

CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def generate_tracking_number() -> str:
    suffix = "".join(secrets.choice(CROCKFORD_ALPHABET) for _ in range(12))
    return f"CT{suffix}"
