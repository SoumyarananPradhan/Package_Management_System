const statusLabels: Record<string, string> = {
  CREATED: "Created",
  PICKUP_ASSIGNED: "Pickup assigned",
  PICKED_UP: "Picked up",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERY_FAILED: "Delivery failed",
  DELIVERED: "Delivered",
  RTO_IN_TRANSIT: "Return to origin in transit",
  RETURNED: "Returned",
  CANCELLED: "Cancelled",
};

export function humanizeStatus(status: string) {
  return statusLabels[status] ?? status.toLowerCase().replaceAll("_", " ");
}
