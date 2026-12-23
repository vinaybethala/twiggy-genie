# Twiggy Genie — India AI Open 2026

AI-first food ordering platform built with a TypeScript npm-workspaces monorepo, Express + Prisma + PostgreSQL (Neon), Next.js + Tailwind CSS, a remote **Model Context Protocol (MCP)** server over Streamable HTTP, and the **Genie AI Agent** powered by free-tier Google Gemini (`gemini-3.5-flash-lite`) via Vercel AI SDK v7.

> **Current status: Phase 6 (Official Evaluations, Security Hardening & Submission Readiness).**
> Deployment is prepared in [`DEPLOYMENT.md`](DEPLOYMENT.md) and **not yet deployed** pending owner approval.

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

## Evaluation Results (Phase 6 — Verified Live)

See full report in [`evals/results/EVALUATION_REPORT.md`](evals/results/EVALUATION_REPORT.md).

- **Official intents (`#1..#25` of 40, covering all 13 unique intent texts):** **`24 / 25` raw passed (`96.0%`)**, `0` constraint violations, `0` unauthorized orders, `0` blocked (`1` regex false negative on `#24` fixed with regression test; raw artifact preserved).
- **Supplementary direct-MCP suite (`npm run eval:mcp`):** **`17 / 17 PASSED`**.
- **Latency (`#1..#25`):** avg `13.7 s` · p50 `8.0 s` · p95 `36.1 s` · avg `1.68` tool calls/task.
- **Tokens (`#1..#25`):** `106,355` prompt + `4,664` completion = `111,019` total (free-tier Gemini; billed cost unavailable).
- **Perf optimization (Phase 4 → Phase 5 `agent:smoke`):** `6,023 → 3,143` tokens (**−47.8%**), `14.4 s → 5.76 s` (**−60.0%**).

## Competition Requirements Checklist

- [x] Twiggy Commerce API (search, menu, ETA, cart, preview, high-value confirmation, atomic order, tracking, cancellation)
- [x] Exact `POST /api/eval/token` isolated user contract
- [x] Remote Streamable HTTP `/mcp` with per-user Bearer JWT auth
- [x] Exact 8 mandatory MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`)
- [x] Deterministic diet, allergen, closed-restaurant, budget, and confirmation guardrails
- [x] Genie AI streaming web app (`/genie`) with free-tier Gemini (`gemini-3.5-flash-lite`)
- [x] Tool trace accordion (G1), preference memory (G2), live SSE order tracking (G3)
- [x] Reproducible eval runner (`eval:mcp`, `eval:smoke`, `eval:official`) with 25+ live cases verified
- [x] Zero-cost bonus features (Phase 6.5): browser-native Voice Ordering (`SpeechRecognition` + `speechSynthesis`), Hinglish conversational support (`en-IN` / `hi-IN` / `te-IN`), and deterministic Time-of-Day food suggestions (`GET /api/restaurants/suggestions`)
- [ ] Optional isolated `TEST_DATABASE_URL` branch for 8 destructive Vitest DB integration tests
- [ ] Interactive browser screenshots (blocked: Chrome remote debugging disabled locally)
- [ ] Public free-tier deployment (guide ready in [`DEPLOYMENT.md`](DEPLOYMENT.md))

## Zero-Cost Bonus Features (Phase 6.5)

- **Voice Ordering (`apps/web/src/hooks/useVoice.ts`, `speech-text.ts`):** Uses browser-native `SpeechRecognition` / `webkitSpeechRecognition` (`continuous: false`, editable transcript before submit — never background recording or auto-ordering) and `speechSynthesis` (Markdown stripped, long tokens redacted, `₹` expanded to `rupees`). Mic stops TTS automatically to avoid acoustic feedback. Languages: `en-IN` (English India), `hi-IN` (Hindi/Hinglish), `te-IN` (Telugu optional extension). Graceful fallback to text chat on unsupported browsers or denied mic permission.
- **Hinglish Support:** Handled directly by existing Gemini `gemini-3.5-flash-lite` + extended deterministic constraint extraction (`"300 rupaye ke andar"`, `"peanuts nahi hona chahiye"`, `"bina moongfali"`, `"doodh nahi"`), zero-LLM deterministic actions (`"Mera order kahan hai?"`, `"Cart dikhao"`, `"Order preview dikhao"`), and strict exact confirmation matching (`"haan confirm"`, `"cancel karo"` — ambiguous phrases never auto-confirm). Zero translation API used.
- **Time-of-Day Suggestions (`GET /api/restaurants/suggestions`):** Deterministic local-time mapping across Breakfast (`5:00–10:59`), Lunch (`11:00–15:59`), Evening Snacks (`16:00–19:29`), and Dinner (`19:30–4:59`) mapped strictly to real cuisines in `data/restaurants.json` and queried through `searchService.searchRestaurants` respecting city, diet, allergens, budget, and open hours (zero LLM calls).

## AI Usage Disclosure

Built collaboratively with AI assistance (Antigravity); see [`docs/AI_USAGE_LOG.md`](docs/AI_USAGE_LOG.md) for phase-by-phase records of generated components and verified results.

## Known Limitations

- `TEST_DATABASE_URL` is not configured yet, so 8 real-DB Vitest integration tests remain skipped.
- Intents `#26..#40` were not executed in the Phase 6 batch to stay conservative on free-tier Gemini quota (resumable via `npm run eval:official`).
- Interactive Chrome DevTools screenshot verification was blocked because remote debugging (`chrome://inspect/#remote-debugging`) is not enabled on the host machine.
- `npm audit --omit=dev`: 0 critical advisories; 6 high / 1 moderate transitive advisories remain (`prisma` CLI deps, `next@15` bundled `postcss`, `zod@3.25`).
- All orders, payments, and delivery ETAs are simulated.
