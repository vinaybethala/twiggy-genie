# Twiggy Genie — India AI Open 2026

AI-first food ordering platform built with a TypeScript npm-workspaces monorepo, Express + Prisma + PostgreSQL (Neon), Next.js + Tailwind CSS, and a remote **Model Context Protocol (MCP)** server over Streamable HTTP.

> **Current status: Phase 3 (Remote MCP Server & Phase 2 Concurrency/Budget Hardening).**
> LLM agent integration, voice features, and deployment are intentionally **not yet implemented**.

## Competition Context

- Event: **India AI Open 2026**, Round 2, AI Engineer — Build
- Budget: **₹0** (Neon PostgreSQL free tier, official open-source `@modelcontextprotocol/sdk`, zero paid APIs/queues/maps)
- Original dataset preserved untouched in [`data/`](data/).

## Technology Stack

| Layer | Technology |
| --- | --- |
| Monorepo | npm workspaces, TypeScript 5.8 (`strict: true`) |
| Shared contracts | `@twiggy/shared` (constants, allergen aliases, error codes, paise helpers, strict Zod 3.25 schemas) |
| Backend API & MCP | Node.js, Express 5, `@modelcontextprotocol/sdk@1.32.3` (Streamable HTTP, stateless JSON), Zod, JWT (`HS256`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| Database / ORM | PostgreSQL (Neon free tier), Prisma ORM 6 |
| Frontend | Next.js 15 (App Router), React 19, Tailwind CSS 3 |
| Testing | Vitest, Supertest, Official MCP SDK Client smoke test |

## Remote MCP Endpoint & Authentication

- **Local URL:** `http://localhost:4000/mcp`
- **Transport:** Stateless Streamable HTTP (`POST /mcp`, JSON responses, `sessionIdGenerator: undefined`, `enableJsonResponse: true`). `GET /mcp` and `DELETE /mcp` return `405 Method Not Allowed`.
- **Authentication:** `Authorization: Bearer <token>` (reuses the exact JWT verifier and DB user check as REST routes). Returns `401` with `WWW-Authenticate: Bearer realm="twiggy-genie"` on missing/invalid/expired tokens.
- **DNS-rebinding protection:** Disallowed browser `Origin` headers are rejected with `403`. Non-browser clients (CLI/evaluators/SDK) without `Origin` are permitted.
- **No LLM API key required** to start or test `/mcp`.

### Exact Evaluation Token Flow

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
```

Response (`201 Created`):

```json
{ "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." }
```

Use the returned `token` directly as `Authorization: Bearer <token>` against both `/api/*` and `/mcp`.

## Eight Mandatory MCP Tools

| Tool | Read-Only | Purpose & Key Inputs |
| --- | --- | --- |
| `search_restaurants` | Yes | Profile-enforced search (`city`, `q`, `restaurantName`, `dishName`, `cuisine`, `diet`, `jainOnly`, `excludeAllergens`, `maxPriceRupees`, `minRating`, `minSpiceLevel`, `maxSpiceLevel`, `maxEtaMinutes`, `openOnly`, `limit`, `offset`). Excludes untrusted `description`. |
| `get_menu` | Yes | Safe menu for original `restaurantId` (e.g. `R001`), optional dish/diet/allergen/price/spice filters. |
| `add_to_cart` | No | Add/modify cart via `action` (`add` \| `set_quantity` \| `remove` \| `clear` \| `replace`), `dishId`, optional `replaceDishId`, `quantity` (1..50), optional tighter `budgetRupees`. Never silently clears existing items. |
| `view_cart` | Yes | Returns cart items, prices (rupees & paise), total, restaurant summary, simulated ETA, active budget, and `version`. |
| `preview_order` | No | Revalidates cart & creates expiring `confirmationId` (5 min TTL) without ordering. For totals `> ₹2,000`, pass Stage 1 token as `reconfirmConfirmationId` **after explicit user consent** to mint Stage 2 placement token. |
| `place_order` | No | Atomically claims `cart.version`, consumes `confirmationId`, creates `Order` (`PLACED`) + immutable `OrderItem` snapshots, clears cart. Rejects Stage 1 tokens above `₹2,000`. |
| `track_order` | Yes | Owned order status, items, total, simulated ETA, and monotonic timeline. |
| `cancel_order` | No | Cancels owned order strictly before `OUT_FOR_DELIVERY` (`PLACED`, `ACCEPTED`, `PREPARING`); idempotent if already `CANCELLED`. |

## Budget & High-Value Confirmation Policy (Hardened)

- **Default / authorized budget:** Stored in `profile.defaultBudgetPaise`.
- **No arbitrary AI budget increases:** Request/MCP `budgetRupees` arguments may only **tighten (lower)** the budget. Attempting to pass a value higher than `profile.defaultBudgetPaise` returns `400 BUDGET_INCREASE_FORBIDDEN`. Raising the budget requires explicit user action via `PATCH /api/profile`.
- **High-value threshold (`> ₹2,000` / `200,000` paise):** Distinct from budget! Requires two-stage confirmation (`preview_order` Stage 1 → explicit user consent → `preview_order({ reconfirmConfirmationId })` Stage 2 → `place_order`). No arbitrary `highValueConfirmed` boolean is accepted.
- **Trust boundary:** A valid token proves server-side preview/reconfirmation steps occurred, **not** independently that a human approved it. External MCP clients and the future Phase 4 Genie agent must pause for explicit user consent.

## Concurrency Hardening

- `placeOrder` atomically claims `carts` with `WHERE id = ... AND userId = ... AND version = confirmation.cartVersion` **before** consuming the confirmation row, preventing duplicate orders even when concurrent calls use **different** valid confirmation IDs for the same cart version.
- All cart mutations use optimistic version locking (`claimCartVersion`) returning `409 CONCURRENT_MODIFICATION` on conflicts.
- `budgetPaise` is bound into `previewFingerprint`, so changing the persisted profile budget invalidates stale confirmations.
- Interactive Prisma transactions use `{ maxWait: 10000, timeout: 20000 }` to handle remote Neon WAN latency safely.

## Running MCP Inspector & Smoke Test

### Official SDK Client Smoke Test (12 steps)

Start the API server (`npm run dev:api`), then in another terminal:

```bash
npm run mcp:smoke
```

### MCP Inspector (Free, Open-Source)

1. Start the API server with Inspector's origin allowed if connecting from the browser UI:
   ```powershell
   $env:CORS_ORIGINS = "http://localhost:3000,http://localhost:6274"
   npm run dev:api
   ```
2. Generate an eval token via `POST /api/eval/token`.
3. Launch MCP Inspector:
   ```bash
   npx @modelcontextprotocol/inspector
   ```
4. Select **Streamable HTTP**, enter `http://localhost:4000/mcp`, add header `Authorization: Bearer <token>`, click **Connect**, and run `tools/list` / `tools/call`.

## Commands

```bash
npm install
npm run validate:dataset
npm run db:validate
npm run db:generate
npm run db:migrate
npm run db:seed
npm run typecheck
npm run lint
npm test
npm run build:api
npm run build:web
npm run mcp:smoke
```

## Test Database Setup (Free Neon Branch)

To run the 3 gated real-PostgreSQL integration suites (`auth-integration.test.ts`, `commerce-integration.test.ts`, `mcp-integration.test.ts`) without touching the primary database:

1. In your Neon dashboard, create a free **branch** (e.g. `test`).
2. Copy its connection string into `TEST_DATABASE_URL` locally (never commit it).
3. Run migrations + seed on the test branch, then run `npm test`.

## Known Limitations

- `TEST_DATABASE_URL` is not configured yet, so 8 real-DB Vitest integration tests remain skipped to protect the primary database.
- LLM-level prompt-injection resistance is not yet tested (no LLM agent until Phase 4).
- `npm audit --omit=dev` shows 0 critical vulnerabilities (6 high, 1 moderate transitive advisories across `prisma` CLI deps, `next@15` bundled `postcss`, and `zod@3.25` — breaking major upgrades avoided intentionally).
- Frontend stores JWT in `localStorage` for Phase 1–3 simplicity.
