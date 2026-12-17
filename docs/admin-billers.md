# Admin API for billers (FR-6)

All endpoints need an `admin` login. Every change writes an audit record (FR-25).
Billers and services are disabled, never deleted, so old payments keep their history.
A disabled biller disappears from `GET /billers`, but payments already sent can still
be re-queried because the adapter is found by `adapter_key`, not by `is_active`.

| Method and path | Does |
|---|---|
| `GET /admin/billers` | all billers and services, including disabled |
| `POST /admin/billers` | add a biller `{name, adapterKey}`; the adapter must exist in code |
| `PATCH /admin/billers/{billerId}` | rename |
| `POST /admin/billers/{billerId}/disable` and `/enable` | hide or show |
| `POST /admin/billers/{billerId}/services` | add a service with `requiredFields` |
| `PATCH /admin/billers/services/{serviceId}` | edit a service and its fields |
| `POST /admin/billers/services/{serviceId}/disable` and `/enable` | hide or show |
