# Frontend Feature Flags Integration Guide

This guide explains how the **Customer Web**, **Venue Admin / Staff App**, **Waiter App**, and **KDS** should read `featureFlags` from the Scan & Dine backend (`scan-dine-server`) and show or hide buttons, pages, and workflows based on the venue's plan or per-venue overrides configured in **Super Admin**.

---

## 1. Feature Flags Object

Every venue returns a `featureFlags` object:

```ts
export interface IFeatureFlags {
  hasScanToOrder: boolean;    // Customer cart, checkout, order placement, order history
  hasWaiterApp: boolean;      // Waiter app & customer "Call Waiter" button
  hasKDS: boolean;            // Kitchen Display System (KDS)
  hasPOSIntegration: boolean; // External POS / billing integration
  hasMiniPOS: boolean;        // Built-in Mini POS
}
```

### Example: "Menu Card Only" Venue
```json
{
  "hasScanToOrder": false,
  "hasWaiterApp": false,
  "hasKDS": false,
  "hasPOSIntegration": false,
  "hasMiniPOS": false
}
```

### Example: Full "Scan & Order" Venue
```json
{
  "hasScanToOrder": true,
  "hasWaiterApp": true,
  "hasKDS": true,
  "hasPOSIntegration": false,
  "hasMiniPOS": true
}
```

> **Security rule:** Venue admins cannot edit `featureFlags`, `subscriptionTier`, or `subscriptionStatus` (`PUT/PATCH` returns `403`). Only **Super Admin** controls them on plans or per-venue overrides.

---

## 2. APIs That Return `featureFlags`

### A. Customer Web (Public — No Login Required)

1. **Get Public Venue**
   ```http
   GET /api/v1/public/venue/:venueSlug
   ```
   *(Also accepts a Mongo ObjectId as `:venueSlug`, and works at `/api/v1/public/venue/public/:venueSlug`.)*

   **Sample Response (`200 OK`):**
   ```json
   {
     "success": true,
     "message": "Data fetched successfully",
     "data": {
       "_id": "66f1...",
       "name": "Cafe Aroma",
       "slug": "cafe-aroma",
       "operatingMode": "DINE_IN",
       "featureFlags": {
         "hasScanToOrder": false,
         "hasWaiterApp": false,
         "hasKDS": false,
         "hasPOSIntegration": false,
         "hasMiniPOS": false
       },
       "settings": {
         "taxRate": 5,
         "currency": "INR",
         "autoAcceptOrders": true,
         "allowCashPayments": true,
         "geofenceRadiusMeters": 200
       }
     }
   }
   ```

2. **Get Public Menu (Venue + Categories + Items in 1 Call)**
   ```http
   GET /api/v1/public/menu/public/:venueSlug
   ```
   *(Also mounted at `GET /api/v1/menu-items/public/:venueSlug`.)*

   **Sample Response (`200 OK`):**
   ```json
   {
     "success": true,
     "message": "Data fetched successfully",
     "data": {
       "venue": {
         "id": "66f1...",
         "name": "Cafe Aroma",
         "slug": "cafe-aroma",
         "bannerUrl": "...",
         "heroBanner": { "showCallWaiter": false },
         "logoUrl": "...",
         "operatingMode": "DINE_IN",
         "settings": { "taxRate": 5, "currency": "INR" },
         "featureFlags": {
           "hasScanToOrder": false,
           "hasWaiterApp": false,
           "hasKDS": false,
           "hasPOSIntegration": false,
           "hasMiniPOS": false
         }
       },
       "categories": [],
       "items": [],
       "totalCount": 0
     }
   }
   ```

### B. Venue Admin / Staff App (Authenticated)

```http
GET /api/v1/admin/settings
Authorization: Bearer <accessToken>
x-venue-id: <venueId>
```
*(Also mounted at `GET /api/v1/venue/settings`.)*

Allowed roles: `VENUE_ADMIN`, `MANAGER`, `WAITER`, `KITCHEN_STAFF`.  
Read `response.data.featureFlags` after login to determine which sidebar tabs, buttons, and routes to enable.

---

## 3. Feature-Gated Backend APIs (Enforced with HTTP `403`)

Even if a frontend button is hidden, the backend enforces these flags directly:

| Feature Flag | Protected Endpoints |
| --- | --- |
| `hasScanToOrder` | `GET /api/v1/cart`, `DELETE /api/v1/cart/clear`, `POST /api/v1/cart/items` *(also under `/api/v1/public/cart`)* |
| `hasScanToOrder` | `POST /api/v1/checkout/cash` *(also under `/api/v1/public/checkout`)* |
| `hasScanToOrder` | `POST /api/v1/orders`, `GET /api/v1/orders/history`, `GET /api/v1/orders/:id` *(also under `/api/v1/public/orders`)* |
| `hasScanToOrder` | `POST /api/v1/promos/validate` *(also under `/api/v1/admin/promos/validate`)* |
| `hasWaiterApp` | `POST /api/v1/orders/call-waiter` *(also under `/api/v1/public/orders/call-waiter`)* |
| `hasWaiterApp` | All `/api/v1/waiter/*` routes |
| `hasKDS` | All `/api/v1/kds/*` routes |
| `hasPOSIntegration` | `PUT /api/v1/billing/connection` *(note: `GET` metadata and `DELETE` disconnect stay allowed after downgrade)* |

### Always Unlocked (Menu Card Only Mode Works Here)
* `GET /api/v1/public/venue/:venueSlug`
* `GET /api/v1/public/menu/public/:venueSlug`
* `GET /api/v1/admin/settings` (read-only)

### Locked Feature Error Response (`403 Forbidden`)
When a client calls a disabled feature route, the backend returns:

```json
{
  "success": false,
  "message": "Module locked: Feature \"hasScanToOrder\" is not enabled on this venue subscription plan.",
  "error": "Module locked: Feature \"hasScanToOrder\" is not enabled on this venue subscription plan."
}
```

---

## 4. What Frontend Should Show / Hide

### Customer Web App

| UI Element | Condition | When `false` |
| --- | --- | --- |
| Menu categories, items, prices, images, search | Always | Always visible |
| **Add to Cart** / quantity `+ -` buttons | `featureFlags.hasScanToOrder === true` | Hide (Menu Card Only mode) |
| **Cart** icon / floating bar / Cart drawer | `featureFlags.hasScanToOrder === true` | Hide |
| **Checkout** / **Place Order** button | `featureFlags.hasScanToOrder === true` | Hide & redirect if visited directly |
| **My Orders / Order History** tab | `featureFlags.hasScanToOrder === true` | Hide |
| **Call Waiter** button | `featureFlags.hasWaiterApp === true && venue.heroBanner?.showCallWaiter !== false` | Hide |

### Venue Admin / Staff Dashboard

| Sidebar / Route | Condition | When `false` |
| --- | --- | --- |
| Menu, Categories, Promos, Venue Settings | Always | Show normally |
| **Waiter App** / Floor Map nav | `featureFlags.hasWaiterApp === true` | Hide or show "Upgrade Plan" badge |
| **KDS / Kitchen Display** nav | `featureFlags.hasKDS === true` | Hide or show "Upgrade Plan" badge |
| **POS Integration / Billing Connection** | `featureFlags.hasPOSIntegration === true` | Hide or show "Upgrade Plan" badge |
| **Mini POS** screen | `featureFlags.hasMiniPOS === true` | Hide or show "Upgrade Plan" badge |

---

## 5. Quick React / Helper Pattern

```ts
export function getVenueCapabilities(featureFlags?: Partial<IFeatureFlags>) {
  return {
    canOrder: featureFlags?.hasScanToOrder === true,
    canCallWaiter: featureFlags?.hasWaiterApp === true,
    hasWaiterApp: featureFlags?.hasWaiterApp === true,
    hasKDS: featureFlags?.hasKDS === true,
    hasPOSIntegration: featureFlags?.hasPOSIntegration === true,
    hasMiniPOS: featureFlags?.hasMiniPOS === true,
    isMenuOnly: featureFlags?.hasScanToOrder !== true,
  };
}
```

### Handling `403` Gracefully
If an admin disables a feature in Super Admin while a customer or staff member already has the page open:
1. Detect `status === 403` with a message starting with `Module locked:`.
2. Re-fetch `GET /api/v1/public/venue/:venueSlug` (customer web) or `GET /api/v1/admin/settings` (admin app) to refresh `featureFlags`.
3. Update local state so disabled buttons disappear immediately, and show a friendly notice (e.g., *"Ordering is currently disabled for this venue."*).

---

## 6. Super Admin Setup Reference (For Context)

When creating a **Menu Card Only** plan or overriding a venue in Super Admin (`scan-dine-super-admin`):

```json
{
  "featureFlags": {
    "hasScanToOrder": false,
    "hasWaiterApp": false,
    "hasKDS": false,
    "hasPOSIntegration": false,
    "hasMiniPOS": false
  }
}
```

Super Admin can set these defaults on a **Subscription Plan** (`/plans`) and override them per **Tenant / Venue** (`/tenants/:id`).
