# Shipment indexes

- `shipment_customer_created_idx` (`customer`, `-created_at`) accelerates
  a customer's shipment history and newest-first ordering.
- `shipment_status_created_idx` (`status`, `-created_at`) accelerates
  operations queues filtered by status and ordered newest first.
- `shipment_dest_hub_status_idx` (`destination_hub`, `status`) accelerates
  destination-hub work queues that need rows of one status.
