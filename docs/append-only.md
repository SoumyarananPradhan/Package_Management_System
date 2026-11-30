# Append-only TrackingEvent

`TrackingEvent` is append-only at the application level:

- model `save()` rejects updates once a primary key exists;
- model `delete()` rejects deletion;
- custom queryset `update()` and `delete()` reject mutations;
- Django admin disables change and delete permissions.

There is also a PostgreSQL trigger for database-side protection, but the
application-level guards and trigger should not be described as a universal
or cryptographic audit guarantee. Direct SQL, migration operators, or an
administrative database process can still bypass application guards.
