# Twiggy Genie — India AI Open 2026

AI-first food ordering platform built with a TypeScript npm-workspaces monorepo, Express + Prisma + PostgreSQL (Neon), Next.js + Tailwind CSS, and upcoming Model Context Protocol (MCP) integration.

> **Current status: Phase 2 (Commerce Engine, Deterministic Guardrails & Order Simulation).**
> Remote MCP transport (`/mcp`), LLM agent integration, voice features, and the automated eval runner are intentionally **not yet implemented** and begin in Phase 3.

## Competition Context

- Event: **India AI Open 2026**, Round 2, AI Engineer — Build
- Budget: **₹0** (Neon PostgreSQL free tier; zero paid APIs, maps, queues, or search services)
- Original supplied dataset preserved untouched in [`data/`](data/) (see [`data/DATASET_README.md`](data/DATASET_README.md)).

## Technology Stack

| Layer | Technology |
| --- | --- |
| Monorepo | npm workspaces, TypeScript 5.8 (`strict: true`, `noUncheckedIndexedAccess: true`) |
| Shared contracts | `@twiggy/shared` (constants, allergen aliases, error codes, paise helpers, strict Zod schemas, DTO types) |
| Backend API | Node.js, Express 5, Zod, JWT (`HS256`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| Database / ORM | PostgreSQL (Neon free tier), Prisma ORM 6 |
| Frontend | Next.js 15 (App Router), React 19, Tailwind CSS 3 |
| Testing | Vitest, Supertest |
| Code quality | ESLint 9 (flat config), Prettier 3 |

## Setup, Migrations & Seeding

```bash
npm install
cp .env.example apps/api/.env   # set DATABASE_URL and strong JWT_SECRET (>=32 chars)
npm run validate:dataset        # validate data/*.json (no DB required)
npm run db:validate             # validate Prisma schema
npm run db:generate             # generate Prisma client
npm run db:migrate              # apply migrations (uses DATABASE_URL)
npm run db:seed                 # idempotent seed: 120 restaurants, 3,000 dishes
```

Applied migrations on Neon:
- `20261222080633_init`
- `20261222082500_phase2_order_lifecycle` (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` + `CANCELLED` timestamps)

## Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development` \| `test` \| `production` |
| `PORT` | No | `4000` | Backend HTTP port |
| `DATABASE_URL` | Yes | — | Primary Neon PostgreSQL URL |
| `TEST_DATABASE_URL` | For DB tests | — | Separate isolated DB for Vitest integration suites |
| `JWT_SECRET` | Yes | — | HS256 signing secret (≥ 32 chars, no fallback) |
| `JWT_EXPIRES_IN` | No | `24h` | Access token lifetime |
| `BCRYPT_ROUNDS` | No | `10` | bcrypt cost factor |
| `CORS_ORIGINS` | No | `http://localhost:3000` | Allowed browser origins |
| `CONFIRMATION_TTL_SECONDS` | No | `300` | Order preview confirmation expiry (5 min) |
| `DELIVERY_SPEED_KMH` | No | `25` | Simulated delivery speed for Haversine ETA |
| `SIM_ACCEPTED_AFTER_SECONDS` | No | `15` | Simulated `PLACED → ACCEPTED` delay |
| `SIM_PREPARING_AFTER_SECONDS` | No | `45` | Simulated `ACCEPTED → PREPARING` delay |
| `SIM_OUT_FOR_DELIVERY_AFTER_SECONDS` | No | `120` | Simulated `PREPARING → OUT_FOR_DELIVERY` delay |
| `SIM_DELIVERED_AFTER_SECONDS` | No | `240` | Simulated `OUT_FOR_DELIVERY → DELIVERED` delay |
| `NEXT_PUBLIC_API_URL` | No | `http://localhost:4000` | API base URL used by `apps/web` |

## API Endpoints

### Auth & Profile (Phase 1)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | DB connectivity status (`200 ok` / `503 degraded`). |
| `POST` | `/api/auth/signup` | Public | Creates user + profile + empty cart (`201` / `409`). |
| `POST` | `/api/auth/login` | Public | Verifies bcrypt password hash; returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Bearer | Authenticated user & profile (never `passwordHash`). |
| `GET` | `/api/profile` | Bearer | Authenticated user's profile. |
| `PATCH` | `/api/profile` | Bearer | Updates only authenticated user's profile. |
| `POST` | `/api/eval/token` | Public | Exact contract: creates isolated eval user, returns `{ "token": "..." }`. |

### Commerce, Guardrails & Order Simulation (Phase 2 — all Bearer-protected)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/restaurants` | Profile-enforced search (`city`, `q`, `restaurantName`, `dishName`, `cuisine`, `diet`, `jainOnly`, `excludeAllergens`, `maxPriceRupees`, `minRating`, `minSpiceLevel`, `maxSpiceLevel`, `maxEtaMinutes`, `openOnly`, `limit`, `offset`). |
| `GET` | `/api/restaurants/:restaurantId/menu` | Safe menu for an original restaurant ID (`q`, `diet`, `jainOnly`, `excludeAllergens`, `maxPriceRupees`, `minSpiceLevel`, `maxSpiceLevel`, `limit`, `offset`). Excludes untrusted `description`. |
| `GET` | `/api/cart` | Current user's cart with authoritative totals, simulated ETA, and `version`. |
| `POST` | `/api/cart/items` | Add `{ dishId, quantity, budgetRupees? }`. Enforces open restaurant, diet, allergens, budget, single-restaurant conflict (`409`), increments `version`. |
| `PATCH` | `/api/cart/items/:dishId` | Update `{ quantity, budgetRupees? }`. Revalidates safety & budget; increments `version`. |
| `DELETE` | `/api/cart/items/:dishId` | Remove dish; clears `restaurantId` when empty; increments `version`. |
| `DELETE` | `/api/cart` | Explicitly clear cart; increments `version`. |
| `POST` | `/api/orders/preview` | Revalidates cart & profile, creates hashed single-use `Confirmation` (5-min TTL), never creates an order. |
| `POST` | `/api/orders/confirm-high-value` | Explicit second confirmation step for orders strictly above `₹2,000` (`200,000` paise). |
| `POST` | `/api/orders/place` | Transactional single-use confirmation consumption → creates `Order` (`PLACED`) + immutable `OrderItem` snapshots → clears cart & bumps version. |
| `GET` | `/api/orders` | Lists user's orders with synced simulated lifecycle status & timeline. |
| `GET` | `/api/orders/:orderId` | Tracks single owned order with monotonic timeline (`simulated: true`). |
| `POST` | `/api/orders/:orderId/cancel` | Cancels strictly before `OUT_FOR_DELIVERY`; idempotent on already-cancelled orders. |

### Exact Evaluation Token Example

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
```

Response (`201 Created`):

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

## Policy Highlights

- **Diet matrix:** `veg` (only `veg`), `jain` (`veg` + `jainFriendly=true`), `eggetarian` (`veg` + `egg`), `nonveg` (all). Search filters may tighten restrictions but never weaken the stored profile.
- **Allergens:** Canonical (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) plus alias normalization (`peanuts`/`groundnuts` → `peanut`, `tree nuts` → `tree_nut`, `prawns` → `shellfish`, `milk` → `dairy`, etc.).
- **Budget:** Stored in integer paise. Active budget defaults to `profile.defaultBudgetPaise` unless explicitly provided per request (`budgetRupees`). Delivery fee is `₹0` (no hidden fees). Never silently exceeded.
- **Single-restaurant cart:** Adding from a different restaurant returns `409 RESTAURANT_CONFLICT` instead of silently clearing the cart.
- **Simulated ETA:** `prepMinutes + travelMinutes`, where `prepMinutes = max(item.prepMinutes) + min(10, (distinctItems - 1) * 2)` and `travelMinutes = clamp(ceil(haversineKm / speedKmh * 60), 5, 90)`. Clearly marked `simulated: true`.
- **High-value orders (`> ₹2,000`):** Require an explicit server-side `POST /api/orders/confirm-high-value` step before `placeOrder` will succeed.
- **Cancellation cutoff:** Allowed in `PLACED`, `ACCEPTED`, `PREPARING`; rejected in `OUT_FOR_DELIVERY` and `DELIVERED`.

## Frontend Smoke-Test Pages (`apps/web`)

- `/` — Phase status overview
- `/login` & `/signup` — Auth with dietary profile setup
- `/profile` — View/edit diet, allergens, city, address, budget
- `/restaurants` — Search, filter, inspect safe menus, add to cart
- `/orders` — Cart controls, order preview, high-value confirmation step, order placement, lifecycle timeline & cancellation

## Verification Commands

```bash
npm run validate:dataset
npm run db:validate
npm run typecheck
npm run lint
npm test
npm run build:api
npm run build:web
```

Database integration tests (`auth-integration.test.ts`, `commerce-integration.test.ts`) are gated on `TEST_DATABASE_URL` so they never write to or clean the primary competition database.

## Known Limitations

- `TEST_DATABASE_URL` is not configured yet, so real PostgreSQL integration suites remain skipped to protect the main database.
- LLM-level prompt-injection resistance is **not** tested yet because the AI agent is not built until Phase 4; Phase 2 guarantees untrusted `description` fields are excluded from commerce DTOs.
- Re-seeding updates all 3,000 dishes sequentially in batches of 100 (~5 min over remote WAN latency to `ap-southeast-1`).
- Frontend stores JWT in `localStorage` for Phase 1–2 simplicity.
- `npm audit --omit=dev` shows 0 critical vulnerabilities and 6 high / 1 moderate transitive advisories (`prisma` CLI deps, `next@15` bundled `postcss`, `zod@3` requiring breaking v4 upgrade); mitigated partially by `64kb` body limits and bounded Zod schemas.

## Planned Next Phases

- **Phase 3:** Remote Streamable HTTP `/mcp` server exposing all 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) calling Phase 2 services directly.
- **Phase 4:** Genie AI agent (tool-calling LLM via MCP with explicit user consent for high-value orders) + chat UI.
- **Phase 5:** Automated evaluation runner across the 40 supplied intents.
