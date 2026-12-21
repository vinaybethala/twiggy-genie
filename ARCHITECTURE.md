# Architecture — Twiggy Genie

This document describes the Phase 1 foundation and the target architecture for subsequent India AI Open 2026 phases.

## System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients (Untrusted Boundary)"]
        Web["Next.js Web App (apps/web)"]
        Eval["Competition Evaluator / External MCP Client"]
    end

    subgraph API["Twiggy Genie API (apps/api)"]
        Sec["Security Middleware (Helmet, CORS, Rate Limit)"]
        Auth["Auth & Profile Module (JWT HS256 + bcrypt)"]
        Commerce["Commerce Engine (Phase 2)"]
        Guard["Deterministic Guardrails (Phase 3)"]
        MCP["Remote MCP Server /mcp (Phase 3)"]
        Agent["Genie AI Agent (Phase 4)"]
        Sim["Order Simulator (Phase 5)"]
    end

    subgraph Data["Persistence & External"]
        DB["PostgreSQL on Neon (Prisma ORM)"]
        LLM["Tool-Capable LLM Provider (Phase 4)"]
    end

    Web -->|"HTTPS + Bearer JWT"| Sec
    Eval -->|"POST /api/eval/token"| Sec
    Eval -->|"Streamable HTTP /mcp + Bearer JWT"| MCP
    Sec --> Auth
    Sec --> Commerce
    Auth --> DB
    Commerce --> DB
    MCP --> Guard
    Guard --> Commerce
    Agent --> MCP
    Agent --> LLM
    Sim --> DB
```

## Data Model

All currency values are persisted as **integer paise** (`1 INR = 100 paise`) to prevent floating-point rounding bugs in budgets, totals, and confirmation fingerprints.

| Model | Purpose | Key Constraints / Notes |
| --- | --- | --- |
| `User` | Identity record for normal & eval accounts | Unique `email`, `passwordHash` (never returned), `isEvalUser` flag |
| `Profile` | Dietary & delivery preferences | 1:1 with `User`, `diet` enum, `allergens[]`, `city`, `defaultBudgetPaise`, `lat/lng`, `usesCityCenterFallback` |
| `Restaurant` | Supplied catalogue restaurant | Preserves exact string ID (`R001`–`R120`), `isOpen`, untrusted `description` |
| `Dish` | Supplied catalogue dish | Preserves exact string ID (`D0001`–`D3000`), FK to `Restaurant`, `vegType`, `jainFriendly`, `spiceLevel`, `allergens[]`, `pricePaise` |
| `Cart` | Per-user shopping cart | 1:1 with `User`, monotonically incremented `version` for confirmation invalidation |
| `CartItem` | Dish line item inside cart | Unique `(cartId, dishId)`, positive `quantity` |
| `Confirmation` | Single-use order confirmation record | Unique `tokenHash` (SHA-256), `userId`, `cartId`, `cartVersion`, `previewFingerprint`, `requiresHighValueReconfirm`, `expiresAt`, `consumedAt` |
| `Order` | Placed order header | Immutable `dietSnapshot`, `allergensSnapshot`, delivery coords, monetary totals in paise, unique `confirmationId` |
| `OrderItem` | Immutable order line snapshot | Stores name, veg type, Jain flag, allergens, and unit/line paise at placement time |
| `Conversation` / `Message` | Future AI agent chat history | Scoped to `User`, stores role (`user`/`assistant`/`tool`/`system`) and tool call payloads |

## Trust Boundaries

1. **Public vs. Authenticated API:** Only `/api/health`, `/api/auth/signup`, `/api/auth/login`, and `/api/eval/token` are unauthenticated. Every user-scoped resource derives identity strictly from `req.auth.userId` (set after JWT verification and DB user existence check).
2. **Request bodies are untrusted:** Zod schemas use `.strict()` so unexpected fields such as `userId`, `isEvalUser`, or `role` are rejected with HTTP `400`.
3. **Catalogue text is untrusted data:** Restaurant descriptions (8 of which contain prompt-injection strings in the supplied dataset) are stored verbatim and must never be interpolated as instructions or allowed to override guardrails in later phases.
4. **Database safety:** Integration tests require an explicit `TEST_DATABASE_URL` and only delete the user IDs created during that test run. Re-seeding upserts restaurants/dishes and never deletes users or orders.

## Authentication Flow

```mermaid
sequenceDiagram
    participant C as Client / Evaluator
    participant API as Express API
    participant DB as PostgreSQL (Neon)

    alt Normal Signup / Login
        C->>API: POST /api/auth/signup or /login
        API->>DB: Verify/create User + Profile + Cart
        API-->>C: 201/200 { token, user (no passwordHash) }
    else Evaluation Isolation
        C->>API: POST /api/eval/token { diet, allergens, city, budget }
        API->>DB: Create fresh eval User + Profile (city-center fallback) + Cart
        API-->>C: 201 { token }
    end

    C->>API: GET /api/profile (Authorization: Bearer <token>)
    API->>API: Verify HS256 JWT (iss, aud, exp, typ="access")
    API->>DB: Confirm User still exists
    API->>DB: Query Profile WHERE userId = req.auth.userId
    API-->>C: 200 { profile }
```

### Eval User City-Center Fallback

When an evaluation user or signup omits delivery coordinates, deterministic public city-center coordinates (`CITY_CENTERS` in `@twiggy/shared`) are saved with `usesCityCenterFallback = true` and `address = null`. No fictional residential addresses are invented.

## Proposed MCP Integration (Phase 3)

- Transport: Streamable HTTP mounted at `/mcp`.
- Authentication: Reuses the exact same `Authorization: Bearer <token>` JWT verifier and `User` lookup as REST routes.
- Mandatory tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- Every tool call runs deterministic server-side guardrails before mutating state:
  - Restaurant `isOpen === true`.
  - Diet compliance (`veg`, `jain`, `eggetarian`, `nonveg`).
  - Allergen exclusion (canonicalized list + profile snapshot).
  - Budget enforcement and high-value confirmation (`> ₹2,000` / `200,000` paise).
  - Atomic order placement inside a Prisma transaction marking `confirmations.consumed_at = NOW()` with a conditional `WHERE consumed_at IS NULL AND expires_at > NOW()` check so confirmations cannot be replayed or used after cart edits.

## Proposed Agent Flow (Phase 4)

The Genie agent uses the Vercel AI SDK with a tool-capable LLM connected strictly via the authenticated `/mcp` endpoint (no direct DB bypass). Catalogue fields such as restaurant descriptions are wrapped inside clearly delimited data structures so prompt injections cannot alter tool execution or bypass confirmation guardrails.

## Security Decisions & Trade-Offs

| Decision | Rationale | Trade-Off |
| --- | --- | --- |
| Integer paise for money | Eliminates IEEE-754 floating-point drift | API exposes both `defaultBudgetPaise` and `defaultBudgetRupees` for clarity |
| HS256 JWT with explicit `iss`, `aud`, `algorithms` | Prevents algorithm confusion and cross-service token replay | Requires rotating a single shared secret (≥ 32 chars) across instances |
| No fallback `JWT_SECRET` | Fails closed on misconfiguration | Local setup requires generating a secret before booting |
| DB lookup inside `requireAuth` | Immediately revokes access if a user is deleted | Adds one indexed PK query per authenticated request |
| `bcryptjs` with random unusable password for eval users | Prevents logging into eval accounts via `/api/auth/login` | Slight CPU cost per `/api/eval/token` call (mitigated by configurable `BCRYPT_ROUNDS`) |
| `localStorage` token in Phase 1 web client | Simple cross-origin SPA integration during early phase | Less resistant to XSS than `HttpOnly` cookies; revisit before production hardening |
| `express-rate-limit` with generous defaults | Mitigates abuse without blocking automated competition eval runs | In-memory store resets on restart (Redis recommended at multi-instance scale) |
