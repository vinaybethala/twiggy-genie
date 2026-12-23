# AI Usage Log — Twiggy Genie

This log records actual AI assistance used during development, what was generated, and what verification was performed. Entries are updated honestly after each phase.

## Phase 1 — Monorepo Foundation, Schema, Auth, Profile & Web Shell

- **Date:** 2026-12-21 – 2026-12-22
- **Assistant:** Antigravity (AI coding assistant)
- **Summary:** Initialized npm workspaces monorepo, shared package (`@twiggy/shared`), Prisma schema (11 models, integer paise), dataset validator, idempotent seed script, auth/profile/eval-token Express API, security middleware, Next.js foundation (`/`, `/login`, `/signup`, `/profile`), tests, and documentation.
- **Neon verification:** Migration `20261222080633_init` applied; `npm run db:seed` verified idempotently (`120` restaurants, `3,000` dishes); live `/api/health` returned `200 ok`.
- **Pushed to GitHub:** 8 commits (`5e22cfd`..`d48cf0e`) pushed to `origin/main` after owner approval.

## Phase 2 — Commerce Engine, Deterministic Guardrails & Order Simulation

- **Date:** 2026-12-22
- **Assistant:** Antigravity (AI coding assistant)
- **Human review status:** Pending owner review before Phase 3.

### Generated Components

1. **Shared contracts (`@twiggy/shared`):** Updated `ORDER_STATUSES` (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, `CANCELLED`), added commerce error codes, quantity/fee/ETA constants, strict Zod query/body schemas, and AI-safe DTOs (excluding `Restaurant.description`).
2. **Prisma schema & migration:** Updated `OrderStatus` enum and added `accepted_at`, `preparing_at`, `out_for_delivery_at`, `delivered_at` columns (`20261222082500_phase2_order_lifecycle`). Applied cleanly on Neon and regenerated Prisma client.
3. **Guardrails (`apps/api/src/guardrails/index.ts`):** Pure deterministic checks for diet matrix (`veg`, `jain`, `eggetarian`, `nonveg`), strict diet tightening, allergen normalization/union/conflict detection, restaurant availability, integer quantity limits, budget enforcement, and high-value (`> ₹2,000`) threshold.
4. **ETA & Confirmation helpers (`apps/api/src/commerce/eta.ts`, `confirmation.ts`, `mappers.ts`):** Haversine distance, configurable travel speed, city-center fallback, multi-dish prep aggregation, CSPRNG confirmation tokens with SHA-256 hashing, canonical preview fingerprinting, and safe restaurant projection omitting untrusted `description`.
5. **Commerce services & REST routes (`apps/api/src/commerce/*`, `apps/api/src/simulator/lifecycle.ts`):** Profile-enforced restaurant search, safe menu view, single-restaurant cart with versioning, preview, explicit high-value second-step confirmation, atomic single-use transactional order placement, timestamp-based monotonic simulator with injectable clock, tracking, and cancellation cutoff before `OUT_FOR_DELIVERY`.
6. **Config & Logging:** Added configurable ETA/TTL/simulator env defaults and redacted `confirmationId`/`confirmationToken` in structured JSON logs.
7. **Frontend smoke-test UI (`apps/web/`):** Extended API client and `Navbar`, updated `/` status, and implemented `/restaurants` and `/orders` wired to real backend endpoints.
8. **Tests:** Added `guardrails-eta-lifecycle.test.ts` (10 tests), `commerce-http.test.ts` (2 tests), and `commerce-integration.test.ts` (3 real-DB tests gated on `TEST_DATABASE_URL`).

### Verification Results

- `npm run validate:dataset`: passed (0 errors; 3 informational warnings preserved verbatim).
- `npm run db:validate`: passed.
- `prisma migrate deploy` (`20261222082500_phase2_order_lifecycle`): applied cleanly on Neon.
- `npm run typecheck`: passed across `@twiggy/shared`, `@twiggy/api`, and `@twiggy/web`.
- `npm run lint`: passed (0 errors).
- `npm test`: `5 passed | 2 skipped (7)` files — **`26 passed | 6 skipped (32)` tests** (real DB integration suites skipped pending `TEST_DATABASE_URL`).
- `npm run build:api` & `npm run build:web`: both passed (Next.js 15.5.31 static prerendering of `/`, `/login`, `/signup`, `/profile`, `/restaurants`, `/orders`).
- Live API smoke probe (`GET /api/health`, `GET /api/restaurants`, `GET /api/does-not-exist`): verified against Neon.

## Phase 3 — Remote Streamable HTTP MCP Server & Phase 2 Hardening

- **Date:** 2026-12-22
- **Assistant:** Antigravity (AI coding assistant)
- **Human review status:** Pending owner review before Phase 4.

### Generated Components

1. **Dependencies:** Installed `@modelcontextprotocol/sdk@1.32.3` in `@twiggy/api` and aligned `zod` to `^3.25.76` across `@twiggy/shared` and `@twiggy/api`.
2. **Phase 2 hardening:**
   - Tightened budget policy (`BUDGET_INCREASE_FORBIDDEN`) so request/tool arguments can only lower `profile.defaultBudgetPaise`, never raise it.
   - Bound `budgetPaise` into `computePreviewFingerprint`.
   - Added atomic `claimCartVersion` optimistic locking on all cart mutations and atomic cart-version claiming at the start of `placeOrder` so concurrent placements even with **different** confirmation IDs cannot duplicate orders.
   - Added atomic `replaceCartItem` for multi-turn `add_to_cart` (`action: "replace"`).
   - Added Stage 2 high-value (`> ₹2,000`) reconfirmation inside `previewOrder` (`reconfirmConfirmationId`) so external MCP clients need no undocumented REST endpoint.
   - Increased Prisma interactive transaction timeout to `{ maxWait: 10000, timeout: 20000 }` after live smoke testing caught Neon WAN latency exceeding Prisma's default `5000 ms`.
3. **MCP Server (`apps/api/src/mcp/server.ts`, `routes.ts`):** Stateless Streamable HTTP `/mcp` with `enableJsonResponse: true`, `Origin` DNS-rebinding protection, Bearer JWT auth with `WWW-Authenticate`, `405` on `GET`/`DELETE`, and exact 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with Zod schemas, annotations, `structuredContent`, and safe `isError` responses.
4. **Tests & Smoke Script:** `apps/api/scripts/mcp-smoke.ts` (`npm run mcp:smoke`), `apps/api/tests/mcp.test.ts` (4 tests), `apps/api/tests/mcp-integration.test.ts` (2 real-DB tests gated on `TEST_DATABASE_URL`).
5. **Docs:** Updated `README.md` and `ARCHITECTURE.md` with MCP transport, tool specs, Inspector guide, budget/high-value flows, trust boundaries, and free Neon branch test-DB instructions.

### Verification Results

- `npm run validate:dataset`: passed (0 errors; 3 informational warnings preserved verbatim).
- `npm run db:validate`: passed.
- `npm run typecheck`: passed across `@twiggy/shared`, `@twiggy/api`, and `@twiggy/web`.
- `npm run lint`: passed (0 errors).
- `npm test`: `6 passed | 3 skipped (9)` files — **`30 passed | 8 skipped (38)` tests** (real DB integration suites skipped pending `TEST_DATABASE_URL`).
- `npm run build:api` & `npm run build:web`: both passed (after clearing stale OneDrive `.next` cache).
- Live 12-step official MCP SDK smoke test (`npm run mcp:smoke`) against Neon: **PASSED** (`POST /api/eval/token` → connect → `initialize` → `tools/list` (8 tools) → `search_restaurants` → `get_menu` → `add_to_cart` → `view_cart` → `preview_order` → `place_order` → `track_order` → `cancel_order`).

## Phase 4 — Genie AI Agent & Streaming Chat

- **Date:** 2026-12-22
- **Assistant:** Antigravity (AI coding assistant)
- **Human review status:** Pending owner review before Phase 5+.

### Generated Components

1. **AI Provider (`apps/api/src/agent/provider.ts`):** Verified live that `gemini-2.5-flash` returned `404` for new keys and `gemini-3.5-flash-lite` returned `200` with native tool calling. Installed `ai@7.1.17` and `@ai-sdk/google@4.0.148`. Added optional Groq fallback stub (no paid fallback).
2. **Prisma Migration (`20261222090000_phase4_agent_conversations`):** Added `ConfirmationState` enum and trusted server-side state columns on `conversations` (`active_diet`, `active_allergens`, `active_budget_paise`, `pending_confirmation_enc`, `pending_preview_json`, `pending_cart_version`, `pending_amount_paise`, `pending_fingerprint`, `pending_expires_at`, `pending_requires_high_value`, `last_order_id`, `summary`, `state_version`). Applied cleanly on Neon.
3. **Agent Orchestration (`apps/api/src/agent/*`):** AES-256-GCM encryption (`crypto.ts`), concise versioned system prompt (`prompt.ts`), official MCP SDK client bridge (`mcp-client.ts`), deterministic constraint extractor / confirmation reply classifier / result compactor (`intent-guards.ts`), bounded streaming loop + deterministic confirmation state machine (`service.ts`), and SSE endpoints (`routes.ts`).
4. **Frontend (`apps/web/src/app/genie/page.tsx`):** Streaming Genie chat UI with conversation sidebar, starter prompts, live tool activity badges, live cart panel, preview/confirm/cancel cards, separate high-value warning state, budget auth notice, and order timeline.
5. **Tests & Smoke Script:** `agent-unit.test.ts` (7 tests), `agent-http.test.ts` (1 test), `agent-state-machine.test.ts` (2 tests), and live `scripts/agent-smoke.ts` (`npm run agent:smoke`).

### Verification Results

- Live `gemini-3.5-flash-lite` + real `/mcp` + Neon SSE smoke test (`npm run agent:smoke`): **PASSED** (1 real `search_restaurants` MCP call, 6,023 total tokens, 14.4 s total latency, grounded response with simulated-ETA note).
- `npm run build:api` & `npm run build:web`: both passed (Next.js 15.5.31 static prerender including `/genie`).
- `npm run typecheck`: passed across `@twiggy/shared`, `@twiggy/api`, and `@twiggy/web`.
- `npm run lint`: passed (0 errors).
- `npm test`: `9 passed | 3 skipped (12)` files — **`40 passed | 8 skipped (48)` tests** (real DB integration suites skipped pending `TEST_DATABASE_URL`).

## Phase 5 — Premium Product UI, Live Tracking (G3), Tool Trace (G1) & AI Performance Optimization

- **Date:** 2026-12-22
- **Assistant:** Antigravity (AI coding assistant)
- **Human review status:** Pending owner review & visual browser inspection.

### Generated / Updated Components

1. **Design System & Pages (`apps/web/`):** Applied `#EA580C` / `#172033` / `#FAF9F6` / `#FFFFFF` / `#16A34A` / `#DC2626` tokens across `tailwind.config.ts`, `globals.css`, `layout.tsx`, `Navbar.tsx`, `FoodBadges.tsx`, `/`, `/login`, `/signup` (password visibility toggle + inline validation), `/profile`, `/restaurants` (full filters + pagination + listed-allergen disclaimer), `/orders` (live SSE tracker), and `/genie` (3-column viewport-aware workspace with mobile drawers, recommendation cards with real Add button, collapsible Tool Trace accordion, budget bar, and embedded live order tracker).
2. **Live Order Tracking SSE (G3):** Added `GET /api/orders/:orderId/stream` (authenticated `fetch()` SSE, smart transition-aligned wait timers, closes on disconnect & terminal states) + reusable `LiveOrderTracker.tsx` with automatic polling fallback.
3. **Confirmation & Safety Hardening:** Added `expectedStateVersion` & `expectedCartVersion` checks on `POST /api/agent/conversations/:id/confirm`, turn-level DB dish safety fallback on direct `add_to_cart(dishId)`, and `recommendations` SSE events extracted from real MCP responses.
4. **AI Performance Optimizations:** Static MCP tool-schema metadata cache (5 min TTL, never caching auth/user data), compact tool descriptions & JSON schema stripping, tighter `compactToolResultForModel` (4 restaurants × 2 dishes), trimmed history (8 messages), and concise v1.1.0 system prompt.

### Measured Before-and-After Performance (`npm run agent:smoke`, `gemini-3.5-flash-lite`)

| Metric | Phase 4 Baseline | Phase 5 Optimized | Change |
| --- | --- | --- | --- |
| Prompt tokens | `5,852` | `2,997` | **−48.8%** |
| Completion tokens | `171` | `146` | **−14.6%** |
| Total tokens | `6,023` | `3,143` | **−47.8%** |
| Total latency | `14,404 ms` | `5,764 ms` | **−60.0%** |
| `search_restaurants` MCP latency | `1,870 ms` | `664 ms` | **−64.5%** |

### Verification Status

- `validate:dataset`, `db:validate`, `typecheck`, `lint`: **PASSED**.
- `npm test`: **`9 passed | 3 skipped (12)` files — `40 passed | 8 skipped (48)` tests**.
- `build:api` & `build:web`: **PASSED** (all 10 routes statically prerendered).
- `npm run mcp:smoke`: **PASSED** (all 12 steps live against Neon).
- `npm run agent:smoke`: **PASSED** (optimized live Gemini 3.5 Flash Lite + real `/mcp`).
- Live SSE order stream check (`GET /api/orders/:id/stream`): **PASSED** (`200 text/event-stream`, emitted `order_update`, cancelled cleanly).
- HTTP SSR check across `/`, `/login`, `/signup`, `/genie`, `/restaurants`, `/orders`, `/profile`: all **HTTP 200**.
- **Blocked:** Interactive Chrome DevTools visual screenshot verification (Chrome remote debugging `DevToolsActivePort` not enabled on host).

## Phase 6 — Official Evaluations, Safety Hardening & Submission Readiness

- **Date:** 2026-12-22
- **Assistant:** Antigravity (AI coding assistant)
- **Human review status:** Pending owner review, secret rotation, and optional deployment approval.

### Generated / Updated Components

1. **Critical safety fix:** Added optional `conversationId` on `POST /api/cart/items` (`addCartItemSchema`, `cart.service.ts`, `/genie` `handleQuickAdd`) so quick-adding from a recommendation card enforces stricter turn-level `activeDiet`, `activeAllergens`, and `activeBudgetPaise` saved on that conversation.
2. **Evaluation Suite (`evals/`):** `assertions/index.ts` (deterministic assertions against real backend state), `runner/run-evals.ts` (checkpointed 40-intent runner with JSON/CSV/Markdown output), `runner/mcp-eval.ts` (17-check direct-MCP suite), `results/EVALUATION_REPORT.md`, and `evals/README.md`.
3. **Deployment Guide:** `DEPLOYMENT.md` for ₹0 free-tier hosting (Vercel Hobby + Render Free + Neon Free + Gemini Free).
4. **Tests:** Added `evals/assertions/assertions.test.ts` (including regression test for `#24` polite refusal wording).

### Verification Summary

- Git history secret scan: **0 secrets found** (only `.env.example` placeholder matched `GEMINI_API_KEY=`).
- `npm run eval:mcp`: **`17 / 17 PASSED`**.
- Live official intents `#1..#25` (`official-smoke-v1` + `official-batch2-v1`): **`24 / 25` raw passed (`96.0%`)**, `0` constraint violations, `0` unauthorized orders, `0` blocked (`#24` assertion regex false negative fixed with regression test; raw artifact preserved).
- `npm run build:web` & `npm run build:api`: **PASSED**.
- **Blocked:** `TEST_DATABASE_URL` (8 destructive Vitest DB integration tests skipped safely) and Chrome remote debugging screenshots.

## Phase 6.5 — Zero-Cost Bonus Features (Voice, Hinglish, Time-of-Day)

- **Date:** 2026-12-23
- **Assistant:** Antigravity (AI coding assistant)
- **Components added/updated:**
  - `apps/web/src/hooks/useVoice.ts` & `apps/web/src/lib/speech-text.ts` (browser-native `SpeechRecognition` + `speechSynthesis`, editable transcript, TTS feedback prevention, `en-IN`/`hi-IN`/`te-IN`, persistent prefs).
  - `apps/api/src/agent/intent-guards.ts` & `prompt.ts` v1.2.0 (Hinglish diet/allergen/budget extraction, deterministic Hinglish actions, strict exact confirmation gate).
  - `apps/api/src/commerce/time-suggestions.ts` & `GET /api/restaurants/suggestions` (zero-LLM local-time suggestions mapped strictly to verified dataset cuisines).
  - `apps/web/src/app/genie/page.tsx` (compact mic, voice controls, per-message Speak/Stop, interim listening banner, time-of-day cards strip, Hinglish starter prompt).
  - `apps/api/tests/phase65-bonus.test.ts` (unit tests for Hinglish, meal periods, and Markdown-to-speech sanitizer).
- **Zero-cost constraint:** ₹0 — zero paid speech, translation, or LLM extras added.

## Phase 6 (Final Hardening & 40/40 Official Evaluations)

- **Date:** 2026-12-23
- **Assistant:** Antigravity (AI coding assistant)
- **Added:** Past-order preference memory (`apps/api/src/commerce/preference-memory.ts`, `GET /api/orders/preferences`, deterministic agent route, `apps/api/tests/phase6-preferences.test.ts`).
- **Live evaluations executed:**
  - `npm run eval:mcp`: **`17 / 17 PASSED`**.
  - `official-batch3-v1` (`#26..#40`): **`15 / 15 PASSED`** (`0` violations, `0` unauthorized orders).
  - `official-rerun24-v1` (`#24` after regex fix): **`PASSED`**.
  - Combined `40 / 40` official intents (`evals/results/official-combined-40.{json,csv}`): **`39 / 40` raw (`97.5%`) → `40 / 40` after `#24` fix re-run (`100.0%`)**, `0` constraint violations, `0` unauthorized orders, `169,698` total tokens (`gemini-3.5-flash-lite` free tier).
- **Offline verification:** `validate:dataset` VALID (`0` errors), `typecheck` PASS, `lint` PASS (`0` errors), `npm test` `52 passed | 8 skipped (60)`, `build:api` PASS, Git history secret scan clean (`0` real secrets).
