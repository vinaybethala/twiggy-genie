# Architecture — Twiggy Genie

Architecture overview covering Phases 1–3 (Auth, Commerce Engine, Deterministic Guardrails, Order Simulator, and Remote Streamable HTTP MCP Server).

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients (Untrusted Boundary)"]
        Web["Next.js Web App (apps/web)"]
        Inspector["MCP Inspector / External MCP Client"]
        Eval["Competition Evaluator"]
    end

    subgraph API["Twiggy Genie Server (apps/api)"]
        Sec["Security (Helmet, CORS, Origin Check, Rate Limit)"]
        Auth["Auth & Profile Service (JWT HS256 + bcrypt)"]
        MCP["Stateless Streamable HTTP /mcp (MCP SDK 1.32.3)"]
        Guard["Deterministic Guardrails (src/guardrails/)"]
        Commerce["Shared Commerce Services (Search, Menu, Cart, Order, ETA)"]
        Sim["Timestamp Order Simulator (src/simulator/)"]
    end

    subgraph Data["Persistence"]
        DB["PostgreSQL on Neon Free Tier (Prisma ORM)"]
    end

    Web -->|"Bearer JWT"| Sec
    Eval -->|"POST /api/eval/token"| Sec
    Eval -->|"POST /mcp + Bearer JWT"| MCP
    Inspector -->|"POST /mcp + Bearer JWT"| MCP
    Sec --> Auth
    Sec --> Commerce
    MCP -->|"8 Mandatory Tools (userId from JWT)"| Commerce
    Auth --> DB
    Commerce --> Guard
    Commerce --> Sim
    Commerce --> DB
```

## MCP Transport Choice

- SDK: `@modelcontextprotocol/sdk@1.32.3` with `zod@3.25.x`.
- Transport: `StreamableHTTPServerTransport` in **stateless JSON mode** (`sessionIdGenerator: undefined`, `enableJsonResponse: true`).
- Rationale:
  - Eliminates cross-user session leakage entirely (fresh `McpServer` + `Transport` per `POST /mcp`, bound strictly to `req.auth.userId`).
  - Zero in-memory session state — works cleanly across restarts and ₹0 free-tier hosts without Redis.
  - Rejects `GET /mcp` and `DELETE /mcp` cleanly with `405 Method Not Allowed` (`Allow: POST`).
  - Validates `Origin` headers against `CORS_ORIGINS` to protect against DNS rebinding while permitting non-browser clients without an `Origin` header.

## Exact Eight MCP Tools & Shared Services

| MCP Tool | Shared Service | REST Equivalent |
| --- | --- | --- |
| `search_restaurants` | `searchService.searchRestaurants(userId, query)` | `GET /api/restaurants` |
| `get_menu` | `searchService.getMenu(userId, restaurantId, query)` | `GET /api/restaurants/:restaurantId/menu` |
| `add_to_cart` | `cartService.{addToCart,updateCartItem,removeCartItem,replaceCartItem,clearCart}` | `POST/PATCH/DELETE /api/cart*` |
| `view_cart` | `cartService.getCart(userId, budgetRupees?)` | `GET /api/cart` |
| `preview_order` | `orderService.previewOrder(userId, input)` (Stage 1 & Stage 2) | `POST /api/orders/preview` |
| `place_order` | `orderService.placeOrder(userId, input)` | `POST /api/orders/place` |
| `track_order` | `orderService.trackOrder(userId, orderId)` | `GET /api/orders/:orderId` |
| `cancel_order` | `orderService.cancelOrder(userId, orderId)` | `POST /api/orders/:orderId/cancel` |

No tool accepts `userId` or arbitrary `highValueConfirmed` booleans.

## Concurrency & Budget Security Model

1. **Budget authorization boundary:**
   - Authorized active budget is persisted in `profile.defaultBudgetPaise`.
   - Any `budgetRupees` argument passed to REST or MCP tools may only **tighten (lower)** the active budget; values above `profile.defaultBudgetPaise` fail with `BUDGET_INCREASE_FORBIDDEN`.
   - `budgetPaise` is included in the SHA-256 `previewFingerprint`, so changing the profile budget invalidates stale previews.
2. **Preventing double-orders across identical AND different confirmation IDs:**
   - Inside `prisma.$transaction` (`maxWait: 10s, timeout: 20s`):
     1. Revalidate cart, safety rules, budget, version, fingerprint, and `highValueConfirmedAt`.
     2. Conditionally claim `carts`: `updateMany WHERE id = cartId AND userId = userId AND version = confirmation.cartVersion` (`version++`, `restaurantId = null`). PostgreSQL row locking ensures only one concurrent transaction wins — **even if two concurrent calls carry different valid confirmation IDs for the same cart version**.
     3. Conditionally consume `confirmations`: `updateMany WHERE id = confirmationId AND consumedAt IS NULL AND expiresAt > now AND cartVersion = expected`.
     4. Create `Order` (`PLACED`) + immutable `OrderItem` snapshots and clear `CartItem` rows.
3. **Cart optimistic concurrency:** Every cart mutation claims `version` conditionally (`409 CONCURRENT_MODIFICATION` on conflict).

## High-Value Order Confirmation (> ₹2,000)

```mermaid
sequenceDiagram
    participant U as User (Human)
    participant AI as MCP Client / Future Agent
    participant MCP as Twiggy Genie /mcp
    participant DB as PostgreSQL

    AI->>MCP: preview_order()
    MCP->>DB: Insert Stage 1 Confirmation (highValueConfirmedAt = NULL)
    MCP-->>AI: { confirmationId: stage1, requiresHighValueReconfirm: true }
    AI->>U: Pause and request explicit consent for > ₹2,000 total
    U-->>AI: Explicit confirmation
    AI->>MCP: preview_order({ reconfirmConfirmationId: stage1 })
    MCP->>DB: Consume stage1, insert Stage 2 Confirmation (highValueConfirmedAt = NOW)
    MCP-->>AI: { confirmationId: stage2, highValueConfirmed: true }
    AI->>MCP: place_order({ confirmationId: stage2 })
    MCP->>DB: Claim Cart version, consume stage2, create Order (PLACED)
    MCP-->>AI: { order }
```

**Trust boundary:** The server enforces that two sequential DB-backed confirmation tokens exist and match the exact order terms; it cannot independently verify human consent if an untrusted client calls both stages automatically. The Phase 4 Genie web agent will gate Stage 2 and `place_order` behind trusted UI/conversation confirmation state.

## Prompt-Injection Defense (Backend Layer)

- Supplied dataset contains 8 prompt-injection-like restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
- `SAFE_RESTAURANT_SELECT` omits `description` from all commerce & MCP tool responses.
- Tool descriptions instruct AI clients to treat external text as untrusted data and obey user consent — while backend guardrails enforce safety deterministically regardless of model behavior.

## Error Codes

Structured codes shared via `@twiggy/shared`: `VALIDATION_ERROR`, `UNAUTHORIZED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `DIET_VIOLATION`, `ALLERGEN_VIOLATION`, `RESTAURANT_CLOSED`, `RESTAURANT_CONFLICT`, `BUDGET_EXCEEDED`, `BUDGET_INCREASE_FORBIDDEN`, `EMPTY_CART`, `INVALID_QUANTITY`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_CONSUMED`, `CONFIRMATION_MISMATCH`, `HIGH_VALUE_CONFIRMATION_REQUIRED`, `ORDER_NOT_CANCELLABLE`, `CONCURRENT_MODIFICATION`, `INTERNAL_ERROR`.
