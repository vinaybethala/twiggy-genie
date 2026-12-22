# Architecture — Twiggy Genie

This document describes the implemented Phase 1–2 architecture and how Phase 3+ (MCP server, Genie AI agent, evals) plug directly into it.

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients (Untrusted Boundary)"]
        Web["Next.js Web App (apps/web)"]
        Eval["Competition Evaluator / MCP Client (Phase 3)"]
    end

    subgraph API["Twiggy Genie API (apps/api)"]
        Sec["Security Middleware (Helmet, CORS, Rate Limit)"]
        Auth["Auth & Profile Service (JWT HS256 + bcrypt)"]
        Guard["Deterministic Guardrails (src/guardrails/)"]
        Commerce["Commerce Services (Search, Menu, Cart, Order, ETA)"]
        Sim["Timestamp Order Simulator (src/simulator/)"]
        MCP["Remote MCP Server /mcp (Phase 3)"]
        Agent["Genie AI Agent (Phase 4)"]
    end

    subgraph Data["Persistence & External"]
        DB["PostgreSQL on Neon Free Tier (Prisma ORM)"]
        LLM["Tool-Capable LLM Provider (Phase 4)"]
    end

    Web -->|"Bearer JWT"| Sec
    Eval -->|"POST /api/eval/token"| Sec
    Eval -->|"Streamable HTTP /mcp + Bearer JWT"| MCP
    Sec --> Auth
    Sec --> Commerce
    Auth --> DB
    Commerce --> Guard
    Commerce --> Sim
    Commerce --> DB
    MCP --> Commerce
    Agent --> MCP
    Agent --> LLM
```

## Shared Business Logic (REST ↔ MCP Ready)

Every Phase 2 service is pure, typed, transport-agnostic, and accepts `userId` derived strictly from authenticated context:

| Future MCP Tool | Phase 2 Service Function | REST Route |
| --- | --- | --- |
| `search_restaurants` | `searchService.searchRestaurants(userId, query)` | `GET /api/restaurants` |
| `get_menu` | `searchService.getMenu(userId, restaurantId, query)` | `GET /api/restaurants/:restaurantId/menu` |
| `add_to_cart` | `cartService.addToCart(userId, input)` | `POST /api/cart/items` |
| `view_cart` | `cartService.getCart(userId, budgetRupees?)` | `GET /api/cart` |
| `preview_order` | `orderService.previewOrder(userId, input)` | `POST /api/orders/preview` |
| `place_order` | `orderService.placeOrder(userId, input)` | `POST /api/orders/place` |
| `track_order` | `orderService.trackOrder(userId, orderId)` | `GET /api/orders/:orderId` |
| `cancel_order` | `orderService.cancelOrder(userId, orderId)` | `POST /api/orders/:orderId/cancel` |

## Data Model (Monetary Values in Integer Paise)

All monetary columns store integer **paise** (`1 INR = 100 paise`) to prevent IEEE-754 floating-point drift.

- `User` (`isEvalUser`, unique `email`, `passwordHash`) ↔ `Profile` (`diet`, `allergens[]`, `city`, `address?`, `defaultBudgetPaise`, `lat/lng`, `usesCityCenterFallback`)
- `Restaurant` (`id` = `R001`–`R120`, `isOpen`, untrusted `description`) → `Dish` (`id` = `D0001`–`D3000`, `vegType`, `jainFriendly`, `spiceLevel`, `allergens[]`, `pricePaise`, `prepMinutes`)
- `Cart` (`version` incremented on every mutation) → `CartItem` (`@@unique([cartId, dishId])`)
- `Confirmation` (unique SHA-256 `tokenHash`, `userId`, `cartId`, `cartVersion`, `previewFingerprint`, `amountPaise`, `requiresHighValueReconfirm`, `highValueConfirmedAt`, `expiresAt`, `consumedAt`)
- `Order` (`status`: `PLACED` | `ACCEPTED` | `PREPARING` | `OUT_FOR_DELIVERY` | `DELIVERED` | `CANCELLED`, `placedAt`, `acceptedAt`, `preparingAt`, `outForDeliveryAt`, `deliveredAt`, `cancelledAt`, immutable `dietSnapshot`, `allergensSnapshot`, `confirmationId`) → `OrderItem` (immutable name/vegType/jain/allergen/price snapshots)
- `Conversation` → `Message` (prepared for Phase 4 agent)

## Safety Guardrails & Trust Boundaries

1. **Diet Compatibility Matrix:**
   - `veg` → `veg` only
   - `jain` → `veg` AND `jainFriendly === true`
   - `eggetarian` → `veg` or `egg`
   - `nonveg` → `veg`, `egg`, or `nonveg`
   - `resolveEffectiveDiet(profileDiet, requestedDiet)` allows filters to tighten restrictions, never weaken them.
2. **Allergen Protection:**
   - `mergeAllergensStrict(profileAllergens, extraAllergens)` computes the union of normalized canonical allergens.
   - Dishes containing any restricted allergen are rejected in search, menu, add/update cart, preview, and placement.
3. **Untrusted Catalogue Data:**
   - 8 supplied restaurant descriptions contain prompt-injection-like text (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
   - They remain stored verbatim in PostgreSQL, and `SAFE_RESTAURANT_SELECT` intentionally omits `description` from all commerce DTOs returned by search, menu, cart, preview, and order services.
4. **Budget & Single-Restaurant Cart Policy:**
   - Active budget defaults to `profile.defaultBudgetPaise`; an explicit request `budgetRupees` governs that request (e.g., an explicit office bulk order) without ever silently exceeding either limit.
   - Delivery fee is transparently `₹0` in Phase 2 (`subtotal === total`).
   - Adding a dish from a different restaurant returns `409 RESTAURANT_CONFLICT` rather than silently wiping the user's cart.
5. **High-Value Confirmation Trust Boundary:**
   - Orders strictly above `₹2,000` (`200,000` paise) require an explicit `POST /api/orders/confirm-high-value` call that sets `confirmations.high_value_confirmed_at` in PostgreSQL.
   - Arbitrary client or LLM booleans (`highValueConfirmed: true`) are rejected by `.strict()` Zod validation.
   - **Important limitation:** A server-side confirmation token proves a valid preview and second-step endpoint call occurred, **not** independently that a human approved it. The future Genie agent (Phase 4) must enforce an explicit human confirmation interaction before calling `confirm-high-value` and `place_order`.

## Confirmation & Atomic Order Placement

```mermaid
sequenceDiagram
    participant C as Client / Agent
    participant API as Order Service
    participant DB as PostgreSQL (Neon)

    C->>API: POST /api/orders/preview
    API->>DB: Revalidate cart, restaurant, diet, allergens, budget
    API->>DB: INSERT Confirmation (SHA-256 tokenHash, cartVersion, fingerprint, TTL=5m)
    API-->>C: 200 { confirmationId (opaque token), requiresHighValueReconfirm, ... }

    opt totalPaise > 200000
        C->>API: POST /api/orders/confirm-high-value { confirmationId }
        API->>DB: UPDATE Confirmation SET high_value_confirmed_at = NOW()
    end

    C->>API: POST /api/orders/place { confirmationId }
    API->>DB: BEGIN TX
    API->>DB: Revalidate cart, version, fingerprint, safety, highValueConfirmedAt
    API->>DB: UPDATE Confirmation SET consumed_at = NOW() WHERE consumed_at IS NULL AND expires_at > NOW() AND cart_version = v
    Note over DB: count !== 1 aborts tx (prevents concurrent double-orders & replay)
    API->>DB: INSERT Order (PLACED) + immutable OrderItem snapshots
    API->>DB: DELETE CartItems, reset restaurantId=null, increment Cart.version
    API->>DB: COMMIT TX
    API-->>C: 201 { order }
```

## Delivery ETA Formula (Simulated)

- Coordinates: user's saved `lat`/`lng`, falling back deterministically to public `CITY_CENTERS[city]` (`usesCityCenterFallback: true`).
- Distance: great-circle Haversine formula (`R = 6371 km`).
- Travel minutes: `clamp(ceil((distanceKm / DELIVERY_SPEED_KMH) * 60), 5, 90)` (default `25 km/h`).
- Prep minutes (single restaurant, parallel stations): `max(item.prepMinutes) + min(10, (distinctDishes - 1) * 2)`.
- Total ETA: `prepMinutes + travelMinutes`, always labeled `simulated: true`.

## Order Lifecycle Simulator & Cancellation Policy

- Forward-only state machine: `PLACED → ACCEPTED (15s) → PREPARING (45s) → OUT_FOR_DELIVERY (120s) → DELIVERED (240s)`.
- Computed purely from `placedAt` and an injectable clock (`clock?: () => Date`) with zero in-memory timers, so it survives server restarts identically.
- Persisted lazily via conditional `updateMany` (`WHERE status = currentStatus`), preventing backward transitions or resurrecting `CANCELLED` orders.
- Cancellation is permitted strictly before `OUT_FOR_DELIVERY` (`PLACED`, `ACCEPTED`, `PREPARING`). Repeated cancellation on an already-cancelled order is idempotent (`200 CANCELLED`).
