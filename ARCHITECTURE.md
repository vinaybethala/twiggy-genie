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

## Genie AI Agent & Confirmation State Machine (Phase 4)

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> CART_READY: add_to_cart
    CART_READY --> AWAITING_CONFIRMATION: preview_order
    AWAITING_CONFIRMATION --> CART_READY: cart modified or preview expired
    AWAITING_CONFIRMATION --> CANCELLED: user cancels
    AWAITING_CONFIRMATION --> PLACING_ORDER: user confirms (<= INR 2,000)
    AWAITING_CONFIRMATION --> AWAITING_HIGH_VALUE_CONFIRMATION: first confirm (> INR 2,000)
    AWAITING_HIGH_VALUE_CONFIRMATION --> CANCELLED: user cancels
    AWAITING_HIGH_VALUE_CONFIRMATION --> PLACING_ORDER: second distinct confirm
    PLACING_ORDER --> ORDER_PLACED: MCP place_order succeeds
    PLACING_ORDER --> CART_READY: MCP place_order fails
```

- **Hard LLM gate:** `place_order` is never exposed as an LLM-callable tool, and `reconfirmConfirmationId` is stripped from the LLM's `preview_order` schema. Only the server-side `handleConfirmationAction` invokes Stage 2 `preview_order` and `place_order` over the real official MCP client.
- **At-rest token protection:** Stage 1 confirmation tokens are encrypted with **AES-256-GCM** (`pending_confirmation_enc`) and never sent to the LLM or SSE stream.
- **Optimistic locking:** `conversations.state_version` is claimed atomically via `updateMany` so concurrent clicks or chat turns cannot double-confirm or double-order.
- **Turn-level safety persistence:** `active_diet`, `active_allergens`, and `active_budget_paise` persist strictly across follow-up turns (e.g. `"Make it two"` retains `"vegetarian, no peanuts, under ₹300"`). Requesting a budget higher than `profile.defaultBudgetPaise` emits `budget_authorization_required` without modifying the profile.
- **Streaming protocol:** Server-Sent Events (`text/event-stream`) from `POST /api/agent/chat` and `POST /api/agent/conversations/:id/confirm` carrying typed `AgentSseEvent` frames (`conversation`, `text_delta`, `tool_started`, `tool_completed`, `recommendations`, `cart_updated`, `order_preview`, `confirmation_required`, `high_value_confirmation_required`, `order_placed`, `budget_authorization_required`, `error`, `done`).
- **Confirmation version binding (Phase 5):** `POST /api/agent/conversations/:id/confirm` validates optional `expectedStateVersion` and `expectedCartVersion` so delayed or replayed clicks cannot approve a newer preview.
- **Live Order Tracking SSE (G3):** `GET /api/orders/:orderId/stream` streams monotonic simulated lifecycle transitions over authenticated `fetch()` SSE (no tokens in URL query strings), schedules checks only near upcoming transition boundaries, closes on client disconnect or terminal state (`DELIVERED`/`CANCELLED`), and pairs with an automatic polling fallback in `LiveOrderTracker.tsx`.

## Zero-Cost Bonus Architecture (Phase 6.5)

- **Voice Ordering (₹0, Browser-Native):**
  - `SpeechRecognition` / `webkitSpeechRecognition` (`continuous: false`, `interimResults: true`) feeds an **editable transcript** into the existing `/genie` composer; the user must explicitly send and confirm orders (no background recording, no voice auto-placement, no separate voice agent).
  - `speechSynthesis` speaks sanitized plain text via `markdownToSpokenText` (strips Markdown, URLs, long tokens, raw IDs). Recording cancels active TTS to prevent feedback loops. Preferences (`en-IN`, `hi-IN`, `te-IN`, `autoSpeak`) persist in `localStorage`.
  - **Privacy & Compatibility:** Audio processing occurs inside the user's browser engine (Chrome/Edge best support); no raw audio is stored or uploaded to Twiggy Genie servers. Firefox/unsupported browsers and denied permissions fall back cleanly to text chat.
- **Hinglish Support:** Extends deterministic extraction (`intent-guards.ts`) and prompt v1.2.0 (`prompt.ts`) so mixed Hindi/English requests reuse the exact same `/mcp` tools and safety guardrails with zero translation APIs.
- **Time-of-Day Suggestions:** `GET /api/restaurants/suggestions` maps the client's local hour/minute deterministically to Breakfast / Lunch / Evening Snacks / Dinner using only verified cuisines from `data/restaurants.json`, executing through `searchService.searchRestaurants` with zero LLM calls.
- **Past-Order Preference Memory (G2):** `GET /api/orders/preferences` and the deterministic `'preference_memory'` route in `agent/service.ts` summarize the user's real non-cancelled order history (favourite restaurant, most-ordered dishes), **revalidating every dish** against current diet, allergens, budget, and `isOpen`, and never auto-placing previous orders.

## Data Model (Prisma / PostgreSQL)

All 11 models and 5 enums live in [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma). Monetary values are stored strictly as **integer paise** (`*Paise`) to eliminate floating-point rounding drift.

| Model | Purpose | Key Integrity / Concurrency Design |
| --- | --- | --- |
| `User` | Authenticated account identity | Unique email, `bcryptjs` password hash, isolated eval users supported (`POST /api/eval/token`) |
| `Profile` | Safety & delivery preferences | `diet` (`veg`/`jain`/`eggetarian`/`nonveg`), canonical `allergens[]`, `city`, optional `address`/coords, authorized `defaultBudgetPaise` |
| `Restaurant` | Catalogue venue (`R001`–`R120`) | Preserves original IDs, coordinates, `isOpen`, `rating`; raw `description` omitted from AI/MCP selects |
| `Dish` | Catalogue menu item (`D0001`–`D3000`) | Preserves original IDs, `vegType`, `jainFriendly`, `spiceLevel` (`0–5`), `allergens[]`, `pricePaise`, `prepMinutes` |
| `Cart` | One active single-restaurant cart per user | Optimistic `version` lock (`updateMany` claim on every mutation & order placement) |
| `CartItem` | Dish + quantity line items | Unique `(cartId, dishId)` composite key |
| `Confirmation` | Server-side order preview token | SHA-256 `previewFingerprint`, bound `cartVersion` & `budgetPaise`, `expiresAt`, `consumedAt`, `highValueConfirmedAt` |
| `Order` | Immutable placed/simulated order | Timestamp-driven lifecycle (`OrderStatus`), delivery address snapshot, monetary totals frozen at placement |
| `OrderItem` | Immutable ordered line snapshots | Captures dish name, diet, allergens, and unit price at order time |
| `Conversation` | Persistent Genie chat session | Tracks `confirmationState`, `stateVersion` lock, `pendingConfirmationEnc` (AES-256-GCM), `activeDiet`/`activeAllergens`/`activeBudgetPaise` |
| `Message` | Ordered chat transcript (`MessageRole`) | Stores user/assistant turns and sanitized tool-trace metadata |

**Enums:** `Diet`, `VegType`, `OrderStatus`, `MessageRole`, `ConfirmationState`.

## Key Trade-Offs

| Decision | Benefit | Trade-Off & Mitigation |
| --- | --- | --- |
| **Stateless Streamable HTTP `/mcp`** | Zero cross-user session leakage, restarts cleanly on ₹0 hosts with no Redis | Fresh `McpServer` + transport per `POST /mcp` (~small per-request overhead; schema discovery cached 5 min in Genie agent) |
| **Deterministic guardrails in code (not prompts)** | `0` constraint violations & `0` unauthorized orders even under prompt injection | Slightly stricter UX when requests conflict with profile rules; mitigated with clear actionable error codes |
| **Hide `place_order` from LLM** | Eliminates unilateral AI-placed orders structurally | Requires explicit click or exact confirmation phrase (`"haan confirm"`); safer for real commerce |
| **Deterministic routes for unambiguous actions** | Order preview dropped from `6 calls / 13,375 tokens / 27.8s` to `1 call / 0 tokens / 1.7–2.9s` | Narrow regex matching intentionally favors recall of safety over aggressive routing — ambiguous inputs go to Gemini |
| **Free-tier hosting (Render + Vercel + Neon)** | Strictly `₹0` spend, stays live through Jan 31 | Render free instance sleeps after inactivity (~50s cold start); documented transparently |
| **Browser-native Web Speech API** | Zero speech API cost, audio never uploaded to servers | Recognition quality & availability vary by browser; editable transcript + full text fallback provided |
| **No destructive DB tests against primary Neon** | Primary 120/3,000 catalogue stays safe | 8 destructive integration tests stay gated behind optional `TEST_DATABASE_URL` |

## Error Codes

Structured codes shared via `@twiggy/shared`: `VALIDATION_ERROR`, `UNAUTHORIZED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `DIET_VIOLATION`, `ALLERGEN_VIOLATION`, `RESTAURANT_CLOSED`, `RESTAURANT_CONFLICT`, `BUDGET_EXCEEDED`, `BUDGET_INCREASE_FORBIDDEN`, `EMPTY_CART`, `INVALID_QUANTITY`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_CONSUMED`, `CONFIRMATION_MISMATCH`, `HIGH_VALUE_CONFIRMATION_REQUIRED`, `ORDER_NOT_CANCELLABLE`, `CONCURRENT_MODIFICATION`, `INTERNAL_ERROR`.
