# Twiggy Genie — India AI Open 2026

AI-first food ordering platform built with a TypeScript npm-workspaces monorepo, Express + Prisma + PostgreSQL (Neon), Next.js + Tailwind CSS, a remote **Model Context Protocol (MCP)** server over Streamable HTTP, and the **Genie AI Agent** powered by free-tier Google Gemini (`gemini-3.5-flash-lite`) via Vercel AI SDK v7.

> **Current status: Phase 5 (Premium Product UI, Live Tracking, Tool Trace & AI Performance Optimization).**
> Full 40-intent automated evaluation runner, voice features, and public deployment are intentionally **not yet implemented**.

## Competition Context

- Event: **India AI Open 2026**, Round 2, AI Engineer — Build
- Budget: **₹0** (Neon PostgreSQL free tier, Google AI Studio free-tier Gemini API, open-source `@modelcontextprotocol/sdk` and Vercel AI SDK `ai@7`)
- Original dataset preserved untouched in [`data/`](data/).

## AI Provider & Free-Tier Model

- **Provider:** Google Gemini (`@ai-sdk/google@4.0.148`, `ai@7.1.17`) via `LLM_PROVIDER=gemini`.
- **Model (configurable via `GEMINI_MODEL`):** `gemini-3.5-flash-lite` (verified live with HTTP 200 and native tool calling; `gemini-2.5-flash` returned `404` for new API keys).
- **Zero paid fallback:** Server-side `GEMINI_API_KEY` only (never exposed to frontend bundles). Missing key fails gracefully with `503 LLM_UNAVAILABLE` while REST and MCP remain fully functional. Optional future Groq adapter stub exists without requiring a key.

## Architecture Highlights

- **Auth & Isolation (Phase 1):** JWT (`HS256`) + `bcryptjs` + `POST /api/eval/token` exact contract.
- **Commerce & Guardrails (Phase 2):** Profile-enforced search, menus, Haversine ETA, single-restaurant cart with optimistic `version` locking, confirmation-bound atomic ordering, timestamp-based order simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` / `CANCELLED`).
- **Remote MCP Server (Phase 3):** Stateless Streamable HTTP `http://localhost:4000/mcp` exposing the exact 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Genie Agent & Streaming Chat (Phase 4):**
  - Connects to the real `/mcp` server via official `@modelcontextprotocol/sdk` `Client` + `StreamableHTTPClientTransport`, forwarding the authenticated user's Bearer JWT.
  - Discovers tools dynamically via `tools/list`; **never exposes `place_order` or `preview_order.reconfirmConfirmationId` directly to the LLM**.
  - Persists stricter turn-level constraints (`activeDiet`, `activeAllergens`, `activeBudgetPaise`) on `Conversation` in PostgreSQL.
  - Encrypts pending preview confirmation tokens at rest with **AES-256-GCM** (`pending_confirmation_enc`) — never sent to the LLM or leaked in SSE traces.
  - Enforces a deterministic confirmation state machine (`IDLE → CART_READY → AWAITING_CONFIRMATION → AWAITING_HIGH_VALUE_CONFIRMATION → PLACING_ORDER → ORDER_PLACED | CANCELLED`). Orders above `₹2,000` require **two distinct user confirmations**.
  - Streams SSE events (`conversation`, `text_delta`, `tool_started`, `tool_completed`, `cart_updated`, `order_preview`, `confirmation_required`, `high_value_confirmation_required`, `order_placed`, `budget_authorization_required`, `error`, `done`).

## API Endpoints

### Auth & Profile (Phase 1)
- `GET /api/health` · `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/auth/me` · `GET /api/profile` · `PATCH /api/profile` · `POST /api/eval/token`

### Commerce (Phase 2 & 5 — Bearer-protected)
- `GET /api/restaurants` · `GET /api/restaurants/:restaurantId/menu`
- `GET /api/cart` · `POST /api/cart/items` · `PATCH /api/cart/items/:dishId` · `DELETE /api/cart/items/:dishId` · `DELETE /api/cart`
- `POST /api/orders/preview` · `POST /api/orders/confirm-high-value` · `POST /api/orders/place`
- `GET /api/orders` · `GET /api/orders/:orderId` · `GET /api/orders/:orderId/stream` (live SSE tracking with polling fallback) · `POST /api/orders/:orderId/cancel`

### Remote MCP (Phase 3 — Bearer-protected)
- `POST /mcp` (stateless Streamable HTTP JSON mode)

### Genie Agent & Streaming Chat (Phase 4 — Bearer-protected)
- `GET /api/agent/conversations`
- `POST /api/agent/conversations`
- `GET /api/agent/conversations/:conversationId`
- `POST /api/agent/chat` (SSE stream)
- `POST /api/agent/conversations/:conversationId/confirm` (`{ "action": "confirm" | "cancel" }`, SSE stream)

## Frontend Pages (`apps/web`)

- `/` — Platform overview
- `/genie` — Streaming Genie chat with sidebar, tool activity badges, live cart, preview/confirm/cancel cards, high-value warning, budget auth link, and order timeline
- `/restaurants` — Direct search, menu view, and add-to-cart
- `/orders` — Cart controls, preview, high-value confirmation, order history & cancellation
- `/profile` — Dietary profile, allergens, delivery city & authorized budget
- `/login` & `/signup` — Auth pages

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
npm run mcp:smoke       # 12-step official MCP SDK client test (start API first)
npm run agent:smoke     # live free-tier Gemini + /mcp SSE smoke test (start API first)
```

## Test Database Setup (Free Neon Branch)

To run the 8 gated real-PostgreSQL integration tests (`auth-integration.test.ts`, `commerce-integration.test.ts`, `mcp-integration.test.ts`) without touching your primary DB:
1. Create a free branch named `test` in the Neon dashboard.
2. Set `TEST_DATABASE_URL` in your local environment (never commit it).
3. Run migrations + seed on the test branch, then execute `npm test`.

## AI Performance (Measured Before vs. After)

Identical prompt on `gemini-3.5-flash-lite` via `npm run agent:smoke`:

- **Tokens:** `6,023` → **`3,143`** (**−47.8%**, prompt tokens `5,852` → `2,997`)
- **Latency:** `14.4 s` → **`5.76 s`** (**−60.0%**, 2.5× faster)
- **How:** 5-min static MCP tool-schema metadata cache (never caches user auth/data), compact tool descriptions, tighter `compactToolResultForModel` (4 restaurants × 2 dishes), concise system prompt v1.1.0, and bounded 8-message history.

## Known Limitations

- `TEST_DATABASE_URL` is not configured yet, so 8 real-DB integration tests remain skipped.
- Interactive Chrome DevTools screenshot verification was blocked because remote debugging (`chrome://inspect/#remote-debugging`) is not enabled on the host machine.
- Full 40-intent automated evaluation runner is scheduled for Phase 6.
- `npm audit --omit=dev`: 0 critical advisories; transitive high/moderate advisories remain in `prisma` CLI deps, `next@15` bundled `postcss`, and `zod@3.25` (breaking major upgrades avoided intentionally).
- All orders, payments, and delivery ETAs are simulated.
