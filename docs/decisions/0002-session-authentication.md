# ADR 0002: Session authentication

## Decision

Use Django REST Framework session authentication for the API.

## Rationale

The API specifies session behavior for unauthenticated requests and includes
CSRF and login/logout endpoints.
