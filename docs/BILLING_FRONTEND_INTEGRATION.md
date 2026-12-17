# Billing Integration Guide for Frontend and Provider Developers

This guide documents the venue billing connection setup, the Scan & Dine frontend APIs, the server-to-server billing contract, and the current table-create failure observed during integration testing.

## 1. Services and base URLs

The frontend calls Scan & Dine. Scan & Dine calls the billing provider server-to-server.

```text
Frontend -> Scan & Dine: http://localhost:8080/api/v1/...
Scan & Dine -> Billing:  BILLING_BASE_URL + provider path
```

Configure the Scan & Dine server environment:

```env
BILLING_BASE_URL=https://api-dev.nexserve.tech/api/integration
BILLING_TIMEOUT_MS=10000
BILLING_CREDENTIAL_ENCRYPTION_KEY=<64 hex characters for a 32-byte key>
BILLING_DEBUG=false
```

For local billing development, `BILLING_BASE_URL=http://localhost:4000/api/integration` is allowed outside production. Make sure the provider process actually listens on port `4000`.

### GitHub Actions deployment configuration

In the GitHub repository, open **Settings → Secrets and variables → Actions** and add:

| GitHub setting | Name | Example/value |
| --- | --- | --- |
| Repository variable | `BILLING_BASE_URL` | `https://api-dev.nexserve.tech/api/integration` (set the correct URL for the deployment environment) |
| Repository variable | `BILLING_TIMEOUT_MS` | `10000` (defaults to `10000`) |
| Repository variable | `BILLING_DEBUG` | `false` (defaults to `false`; temporarily set `true` for masked diagnostics) |
| Repository secret | `BILLING_CREDENTIAL_ENCRYPTION_KEY` | Exactly 64 hexadecimal characters representing a 32-byte key |

The deploy workflow copies these values into the generated server `.env`. The encryption key must remain stable: changing it makes existing encrypted venue credentials unreadable. Venue-specific billing API keys and HMAC secrets are saved through the connection API and encrypted in MongoDB; they do not belong in GitHub Actions variables.

## 2. Connect or disconnect a venue

All three connection endpoints require a Scan & Dine JWT, the venue ID header, and a venue-admin account. The JWT venue must match `x-venue-id`. Saving a connection requires an active or trial subscription on the PRO or ENTERPRISE plan.

### Read connection metadata

```http
GET {{scanDineBaseUrl}}/api/v1/billing/connection
Authorization: Bearer {{scanDineJwt}}
x-venue-id: {{venueId}}
```

Example success response:

```json
{
  "success": true,
  "message": "Billing connection fetched successfully",
  "data": {
    "configured": true,
    "provider": "HMAC_BILLING",
    "enabled": true,
    "restaurantId": "6a2434a5ad214d0eac1cb515",
    "updatedAt": "2026-12-17T10:00:00.000Z"
  }
}
```

Secrets are never returned by this endpoint.

### Save or replace credentials

```http
PUT {{scanDineBaseUrl}}/api/v1/billing/connection
Authorization: Bearer {{scanDineJwt}}
x-venue-id: {{venueId}}
Content-Type: application/json
```

```json
{
  "provider": "HMAC_BILLING",
  "enabled": true,
  "restaurantId": "6a2434a5ad214d0eac1cb515",
  "apiKey": "<billing API key>",
  "hmacSecret": "<billing HMAC secret>"
}
```

`restaurantId` is required for a shared SaaS key. It may be omitted only when the provider uses a per-restaurant integration key. The API key and HMAC secret are encrypted before storage. Each save replaces the stored credentials.

Example success response has the same metadata shape as `GET`. It never includes `apiKey` or `hmacSecret`.

### Disconnect

```http
DELETE {{scanDineBaseUrl}}/api/v1/billing/connection
Authorization: Bearer {{scanDineJwt}}
x-venue-id: {{venueId}}
```

Example success response:

```json
{
  "success": true,
  "message": "Billing connection deleted successfully",
  "data": {
    "configured": false,
    "enabled": false
  }
}
```

## 3. Billing provider authentication headers

Scan & Dine generates these headers for each outbound provider request:

```http
Content-Type: application/json
X-API-Key: <saved billing API key>
X-Timestamp: <current Unix time in milliseconds>
X-Signature: <lowercase hex HMAC-SHA256 signature>
X-Restaurant-Id: <saved restaurantId, when configured>
```

`X-Restaurant-Id` is omitted for a per-restaurant provider key when no restaurant ID was saved. Do not ask the frontend to send these provider headers; they are server-to-server credentials.

The signed canonical value is:

```text
${timestamp}.${restaurantId}.${METHOD}.${pathWithQuery}.${rawBody}
```

The HMAC secret is the SHA-256 HMAC key. `pathWithQuery` is the complete path, such as `/api/integration/tables`. `rawBody` is the exact JSON string sent; it is empty for requests without a body. The HMAC digest is hex encoded. Do not reserialize the body after signing.

Example for table creation:

```text
1797484501394.6a2434a5ad214d0eac1cb515.POST./api/integration/tables.{"tableNumber":"001","capacity":4,"isActive":true}
```

Never log or return the full API key, HMAC secret, or signature. Enable temporary request diagnostics with `BILLING_DEBUG=true`; the debug output masks the API key and redacts the signature.

## 4. Frontend APIs by module

All routes below are mounted under `/api/v1`. The frontend authenticates to Scan & Dine, not directly to the billing provider. Admin APIs require `Authorization: Bearer {{scanDineJwt}}` and `x-venue-id: {{venueId}}` unless marked public. Request and success responses use the standard Scan & Dine JSON envelope:

```json
{
  "success": true,
  "message": "...",
  "data": {}
}
```

### Categories

| Method | Frontend endpoint | Connected provider operation | Current connected behavior |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/menu/categories` | `GET /api/integration/categories` | Implemented |
| POST | `/api/v1/admin/menu/categories` | Not defined in provider contract | Returns 501 |
| PUT | `/api/v1/admin/menu/categories/:id` | Not defined in provider contract | Returns 501 |
| DELETE | `/api/v1/admin/menu/categories/:id` | Not defined in provider contract | Returns 501 |

### Products / menu items

The same menu-item routes are also mounted at `/api/v1/menu-items`.

| Method | Frontend endpoint | Connected provider operation | Current connected behavior |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/menu/items` | `GET /api/integration/products` | Implemented |
| GET | `/api/v1/admin/menu/items/:id` | `GET /api/integration/products/:id` | Implemented |
| PATCH | `/api/v1/admin/menu/items/:id/availability` | `PATCH /api/integration/products/:id/toggle-availability` | Implemented |
| PATCH | `/api/v1/admin/menu/items/:id/stock` | Same availability operation | Implemented |
| POST | `/api/v1/admin/menu/items` | Not defined in provider contract | Returns 501 |
| PUT | `/api/v1/admin/menu/items/:id` | Not defined in provider contract | Returns 501 |
| DELETE | `/api/v1/admin/menu/items/:id` | Not defined in provider contract | Returns 501 |

The provider product-list filters are `page`, `limit`, `category`, `search`, and `availableOnly`.

### Tables

The same table routes are also mounted at `/api/v1/tables`.

| Method | Frontend endpoint | Connected provider operation | Current connected behavior |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/tables` | `GET /api/integration/tables` | Implemented |
| GET | `/api/v1/admin/tables/:id` | Finds the ID from `GET /api/integration/tables` | Implemented |
| POST | `/api/v1/admin/tables` | Attempts `POST /api/integration/tables` | Provider currently returns 404; see section 6 |
| PUT | `/api/v1/admin/tables/:id` | Provider contract only updates table status, not this CRUD payload | Returns 501 |
| DELETE | `/api/v1/admin/tables/:id` | Not defined in provider contract | Returns 501 |

Frontend create-table request uses a numeric `capacity`:

```http
POST {{scanDineBaseUrl}}/api/v1/admin/tables
Authorization: Bearer {{scanDineJwt}}
x-venue-id: {{venueId}}
Content-Type: application/json
```

```json
{
  "tableNumber": "001",
  "capacity": 4,
  "isActive": true
}
```

### Orders

Orders are mounted at `/api/v1/orders` and `/api/v1/public/orders`. The public/customer routes have different authentication requirements; staff list and status operations require a JWT.

| Method | Frontend endpoint | Connected provider operation | Current connected behavior |
| --- | --- | --- | --- |
| GET | `/api/v1/orders` | `GET /api/integration/orders` | Implemented for compatible filters/statuses |
| GET | `/api/v1/orders/:id` | `GET /api/integration/orders/:id` | Implemented |
| POST | `/api/v1/orders` | Provider supports `POST /api/integration/orders`, but payload mapping is not implemented | Returns 501 |
| PATCH | `/api/v1/orders/:id/status` | Provider supports `PATCH /api/integration/orders/:id/status`, but local status/approval mapping is not implemented | Returns 501 |

Billing order list filters: `status`, `tableNumber`, `waiterId`, `startDate`, `endDate`, `search`, `page`, and `limit`. Supported provider statuses are `all`, `active`, `new`, `cooking`, `ready`, `completed`, and `cancelled`.

## 5. Provider endpoint contract

All provider paths are relative to `BILLING_BASE_URL`, which ends in `/api/integration`.

| Method | Provider path | Request | Expected success response |
| --- | --- | --- | --- |
| GET | `/categories?active=true` | Optional `active=true|false` | Array of category objects |
| GET | `/products?page=1&limit=20` | Optional `category`, `search`, `availableOnly` | `{ "items": [...], "total": 86, "page": 1, "limit": 20, "hasMore": true }` |
| GET | `/products/:id` | None | Product object |
| PATCH | `/products/:id/toggle-availability` | No body | `{ "_id": "...", "name": "...", "isAvailable": false }` |
| GET | `/tables?active=true` | Optional `active=true|false` | Array of table objects |
| PATCH or PUT | `/tables/:id` | `{ "status": "available", "force": false }` | Updated table object |
| POST | `/orders` | Billing order request body | Created order object |
| GET | `/orders?...` | Billing order query filters | `{ "orders": [...], "total": 40, ... }` |
| GET | `/orders/:id` | None | Order object |
| PUT | `/orders/:id` | `{ "items": [...] }` | Updated order object |
| PATCH | `/orders/:id/status` | `{ "status": "completed" }` | Updated order object |

**Not specified by the supplied provider contract:** category create/update/delete; product create/update/delete; table create/delete/get-by-ID; full table edits for number/capacity/active state. Order writes have provider routes, but the frontend Scan & Dine order DTO/status/approval mapping still needs implementation.

## 6. Table-create debugging result

Observed outbound request:

```http
POST https://api-dev.nexserve.tech/api/integration/tables
Content-Type: application/json
X-API-Key: <masked in logs>
X-Timestamp: 1797484501394
X-Signature: <generated by Scan & Dine; redacted>
X-Restaurant-Id: 6a2434a5ad214d0eac1cb515
```

```json
{
  "tableNumber": "001",
  "capacity": 4,
  "isActive": true
}
```

Actual provider response:

```http
HTTP/1.1 404 Not Found
Content-Type: text/html
```

```html
<pre>Cannot POST /api/integration/tables</pre>
```

Scan & Dine then reports `502 Invalid Billing response provided` because the provider returned an HTML 404 page rather than the documented JSON response. The billing provider must implement `POST /api/integration/tables` and return a JSON table object, or provide the correct route and schema. A successful create is expected to return a table object matching:

```json
{
  "_id": "667b00000000000000000001",
  "tableNumber": "001",
  "status": "available",
  "capacity": 4,
  "isActive": true,
  "restaurantId": "6a2434a5ad214d0eac1cb515"
}
```

The provider contract does not yet define table-create error JSON. The documented common provider error shape is `{ "message": "Human-readable error description" }`.

## 7. Errors and status mapping

Scan & Dine errors use this envelope (some validation middleware responses may include field details):

```json
{
  "success": false,
  "message": "Billing server rejected the request"
}
```

| Scan & Dine HTTP status | Meaning |
| --- | --- |
| 400 | Request validation or invalid confirmation/input |
| 401 | Missing/invalid Scan & Dine JWT |
| 402 | Venue subscription is past due or cancelled |
| 403 | Role, plan, venue, restaurant, or access check failed |
| 404 | Resource not found |
| 409 | Billing connection missing/disabled or provider conflict |
| 501 | Connected operation is not implemented by the provider contract |
| 502 | Provider unreachable, provider returned an unrecognized/non-JSON response, or response did not match expected schema |
| 503 | Invalid billing URL/encryption configuration or credentials cannot be decrypted |
| 504 | Billing request timeout |

For a JSON provider error, Scan & Dine logs the provider HTTP status and raw response body, then maps provider statuses `400`, `403`, `404`, `409`, `422`, and `429` through. Other provider statuses map to `502`. A non-JSON provider error such as the observed HTML 404 maps to `502 Invalid Billing response provided`; inspect the `[Billing Debug] Provider response` log for its original status and body.

## 8. Postman setup

Suggested environment variables:

```text
scanDineBaseUrl = http://localhost:8080
scanDineJwt = <JWT from Scan & Dine login>
venueId = <venue ObjectId matching the JWT>
```

Use the Billing Integration folder for connection management. Send billing credentials only to `PUT /api/v1/billing/connection`; do not place the API key or HMAC secret in frontend requests to menu, table, or order routes.

To capture temporary diagnostics, set `BILLING_DEBUG=true` in the Scan & Dine server `.env` and restart it. Debug logs mask the API key and redact the HMAC signature. Disable the flag after debugging.
