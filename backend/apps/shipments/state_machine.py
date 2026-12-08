from apps.accounts.models import User

TRANSITIONS = {
    ("CREATED", "PICKUP_ASSIGNED"): {
        "roles": frozenset({User.Role.ADMIN, User.Role.OPS}),
        "required": frozenset(),
        "effect": "pickup_assignment",
        "internal": True,
    },
    ("CREATED", "CANCELLED"): {
        "roles": frozenset(
            {User.Role.CUSTOMER, User.Role.ADMIN, User.Role.OPS, User.Role.HUB_MANAGER}
        ),
        "required": frozenset(),
        "effect": "cancel_active",
    },
    ("PICKUP_ASSIGNED", "CANCELLED"): {
        "roles": frozenset(
            {User.Role.CUSTOMER, User.Role.ADMIN, User.Role.OPS, User.Role.HUB_MANAGER}
        ),
        "required": frozenset(),
        "effect": "cancel_active",
    },
    ("PICKUP_ASSIGNED", "PICKED_UP"): {
        "roles": frozenset({User.Role.AGENT}),
        "required": frozenset(),
        "effect": "complete_pickup",
        "assignment_kind": "PICKUP",
    },
    ("PICKED_UP", "IN_TRANSIT"): {
        "roles": frozenset({User.Role.ADMIN, User.Role.OPS, User.Role.HUB_MANAGER}),
        "required": frozenset({"hub_id"}),
        "effect": "set_hub",
    },
    ("IN_TRANSIT", "OUT_FOR_DELIVERY"): {
        "roles": frozenset({User.Role.AGENT}),
        "required": frozenset(),
        "effect": "out_for_delivery",
        "assignment_kind": "DELIVERY",
    },
    ("OUT_FOR_DELIVERY", "DELIVERED"): {
        "roles": frozenset({User.Role.AGENT}),
        "required": frozenset({"otp"}),
        "effect": "delivered",
        "assignment_kind": "DELIVERY",
    },
    ("OUT_FOR_DELIVERY", "DELIVERY_FAILED"): {
        "roles": frozenset({User.Role.AGENT}),
        "required": frozenset({"reason"}),
        "effect": "delivery_failed",
        "assignment_kind": "DELIVERY",
    },
    ("DELIVERY_FAILED", "OUT_FOR_DELIVERY"): {
        "roles": frozenset({User.Role.AGENT}),
        "required": frozenset(),
        "effect": "out_for_delivery",
        "assignment_kind": "DELIVERY",
    },
    ("DELIVERY_FAILED", "RTO_IN_TRANSIT"): {
        "roles": frozenset({User.Role.ADMIN, User.Role.OPS}),
        "required": frozenset(),
        "effect": "cancel_active",
    },
    ("RTO_IN_TRANSIT", "RETURNED"): {
        "roles": frozenset({User.Role.ADMIN, User.Role.OPS}),
        "required": frozenset(),
        "effect": "none",
    },
}
