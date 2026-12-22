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
