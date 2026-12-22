# Twiggy Genie — India AI Open 2026

AI-first food ordering platform built with a TypeScript npm-workspaces monorepo, Express + Prisma + PostgreSQL (Neon), Next.js + Tailwind CSS, and upcoming Model Context Protocol (MCP) integration.

> **Current status: Phase 1 (Foundation, Database Schema, Auth, Profile & Dataset Validation).**
> The commerce ordering engine, 8 MCP tools, LLM agent, order lifecycle simulator, and end-to-end eval runner are intentionally **not yet implemented** and will be built in subsequent phases.

## Competition Context

- Event: **India AI Open 2026**, Round 2, AI Engineer — Build
- Submission track: Individual
- Original supplied dataset preserved untouched in [`data/`](data/) (see [`data/DATASET_README.md`](data/DATASET_README.md) for the official dataset notes).

## Technology Stack

| Layer | Technology |
| --- | --- |
| Monorepo | npm workspaces, TypeScript 5.8 (`strict: true`, `noUncheckedIndexedAccess: true`) |
| Shared contracts | `@twiggy/shared` (constants, allergen normalization, Zod schemas, DTO types) |
| Backend API | Node.js, Express 5, Zod, JWT (`HS256`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit` |
| Database / ORM | PostgreSQL (Neon), Prisma ORM 6 |
| Frontend | Next.js 15 (App Router), React 19, Tailwind CSS 3 |
| Testing | Vitest, Supertest |
| Code quality | ESLint 9 (flat config), Prettier 3 |

## Repository Structure

```text
twiggy-genie/
  apps/
    api/
      prisma/
        schema.prisma
        seed.ts
      scripts/
        validate-dataset.ts
      src/
        auth/
          jwt.ts
          password.ts
          routes.ts
          service.ts
        config/
          db.ts
          env.ts
          logger.ts
        middleware/
          auth.ts
          error.ts
          security.ts
        app.ts
        server.ts
      tests/
        auth-integration.test.ts
        auth-unit.test.ts
        dataset.test.ts
        http-validation.test.ts
    web/
      src/
        app/
          login/page.tsx
          profile/page.tsx
          signup/page.tsx
          globals.css
          layout.tsx
          page.tsx
        components/
          Navbar.tsx
        hooks/
          useAuth.ts
        lib/
          api.ts
  packages/
    shared/
      src/
        constants.ts
        index.ts
        schemas.ts
        types.ts
  data/
    DATASET_README.md
    dishes.csv
    dishes.json
    intents.json
    restaurants.csv
    restaurants.json
  docs/
    AI_USAGE_LOG.md
  evals/
  .env.example
  .gitignore
  ARCHITECTURE.md
  README.md
  package.json
```

## Prerequisites

- Node.js `>= 20.0.0` (tested locally on Node `v24.15.0`)
- npm `>= 10.0.0`
- A PostgreSQL database (Neon recommended) for migrations, seeding, live API requests, and database integration tests.

## Local Setup

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Create your environment file from the template (never commit `.env`):

   ```bash
   cp .env.example apps/api/.env
   ```

   Also create `apps/web/.env.local` if your API runs on a non-default URL:

   ```env
   NEXT_PUBLIC_API_URL=http://localhost:4000
   ```

3. Generate a strong `JWT_SECRET` (minimum 32 characters; there is **no** fallback secret):

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

4. Configure `DATABASE_URL` (your Neon PostgreSQL URL) and optionally `TEST_DATABASE_URL` (a separate isolated database for running integration tests).

## Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development` \| `test` \| `production` |
| `PORT` | No | `4000` | Backend HTTP port |
| `DATABASE_URL` | Yes | — | Primary Neon PostgreSQL connection string |
| `TEST_DATABASE_URL` | For DB tests | — | Separate database for Vitest/Supertest integration tests |
| `JWT_SECRET` | Yes | — | HS256 signing secret (≥ 32 chars, no fallback) |
| `JWT_EXPIRES_IN` | No | `24h` | Access token lifetime |
| `BCRYPT_ROUNDS` | No | `10` | bcrypt cost factor (`4`–`15`) |
| `CORS_ORIGINS` | No | `http://localhost:3000` | Comma-separated allowed browser origins |
| `RATE_LIMIT_WINDOW_MS` | No | `60000` | Rate-limit window in milliseconds |
| `RATE_LIMIT_AUTH_MAX` | No | `60` | Auth endpoint requests per window per IP |
| `RATE_LIMIT_EVAL_TOKEN_MAX` | No | `120` | Eval token requests per window per IP |
| `NEXT_PUBLIC_API_URL` | No | `http://localhost:4000` | API base URL used by `apps/web` |

## Dataset Validation, Migrations & Seeding

```bash
# Validate supplied JSON files (no database required)
npm run validate:dataset

# Validate Prisma schema & generate Prisma client
npm run db:validate
npm run db:generate

# Create and apply database migrations (requires DATABASE_URL)
npm run db:migrate

# Idempotently seed 120 restaurants and 3,000 dishes (requires DATABASE_URL)
npm run db:seed
```

Dataset observations preserved verbatim:

- 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), 25 dishes per restaurant.
- 6 cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`), 20 restaurants each.
- 111 open / 9 closed restaurants.
- 2,032 `veg`, 775 `nonveg`, 193 `egg` dishes; 768 `jain_friendly`.
- **Discrepancy noted:** supplied `dishes.json` contains `spice_level` values `0`–`5` (430 dishes have `0`) although `DATASET_README.md` mentions `1`–`5`.
- **Discrepancy noted:** supplied `restaurants.json` contains `price_band` values `1`–`3` although `DATASET_README.md` mentions `1`–`4`.
- **Security note:** 8 restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain prompt-injection-like text and are stored strictly as untrusted data.

## API Endpoints (Phase 1)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Returns service & database connectivity status (`200` / `503`). |
| `POST` | `/api/auth/signup` | Public | Registers a user + profile + empty cart. Rejects duplicates (`409`). |
| `POST` | `/api/auth/login` | Public | Authenticates email/password and returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Bearer | Returns the authenticated user and profile (never `passwordHash`). |
| `GET` | `/api/profile` | Bearer | Returns the authenticated user's profile. |
| `PATCH` | `/api/profile` | Bearer | Updates only the authenticated user's own profile (strict Zod schema). |
| `POST` | `/api/eval/token` | Public | Creates a fresh isolated eval user + profile and returns `{ token }`. |

### Exact Evaluation Token Example

Request:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Hyderabad",
    "budget": 500
  }'
```

Response (`201 Created`):

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

Supported values:
- `diet`: `veg`, `jain`, `eggetarian`, `nonveg`
- `city`: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`
- `allergens`: canonical (`dairy`, `gluten`, `soy`, `peanut`, `tree_nut`, `egg`, `shellfish`) plus unambiguous aliases such as `peanuts` → `peanut`, `tree nuts` → `tree_nut`, `prawns` → `shellfish`.
- `budget`: optional integer rupees (`50`–`100000`), defaults to `500` (`50000` paise).

## Running Locally & Testing

```bash
# Start backend API and frontend web app (separate terminals)
npm run dev:api
npm run dev:web

# Verification commands
npm run build:shared
npm run typecheck
npm run lint
npm test
npm run build
```

Database integration tests in `apps/api/tests/auth-integration.test.ts` run **only** when `TEST_DATABASE_URL` is configured, preventing accidental writes to the main competition database.

## Known Limitations (Phase 1)

- Primary Neon PostgreSQL is migrated (`20261222080633_init`) and seeded (`120` restaurants, `3,000` dishes), but a separate `TEST_DATABASE_URL` has not been configured yet so DB integration tests remain skipped to protect the main database.
- Only auth, profile, and dataset foundation are implemented.
- Re-seeding updates all 3,000 dishes sequentially in batches of 100 (~5 min over remote WAN latency to `ap-southeast-1`); can be optimized with diff-checking or bulk SQL later.
- Frontend stores the JWT in `localStorage` for Phase 1 simplicity; review `ARCHITECTURE.md` for planned hardening trade-offs.

## Planned Future Phases

- **Phase 2 — Commerce Engine:** Restaurant search, menu queries, cart mutations with `version` bumping, ETA calculation, order previews with confirmation fingerprints, atomic single-use order placement, tracking, and cancellation.
- **Phase 3 — Guardrails & MCP Server:** Deterministic diet/allergen/budget/high-value (`> ₹2,000`) guardrails and remote Streamable HTTP `/mcp` server exposing the 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Phase 4 — Genie AI Agent & Web UX:** Vercel AI SDK tool-calling agent integrated with `/mcp`, untrusted-data isolation, and interactive chat/cart/order UI.
- **Phase 5 — Order Simulator & Evals:** Lifecycle status transitions and reproducible evaluation runner across the 40 supplied intents.
