# AI Usage Log — Twiggy Genie

This log records actual AI assistance used during development, what was generated, and what verification was performed. Entries are updated honestly after each phase.

## Phase 1 — Monorepo Foundation, Schema, Auth, Profile & Web Shell

- **Date:** 2026-12-21
- **Assistant:** Antigravity (AI coding assistant)
- **Human review status:** Pending owner review before Phase 2.

### Generated Components

1. **Workspace & Tooling:** `package.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.env.example`.
2. **Dataset Organization & Validation:** Moved supplied dataset files intact into `data/` (original readme preserved as `data/DATASET_README.md`) and created `apps/api/scripts/validate-dataset.ts` to check counts, IDs, foreign keys, ranges, allergens, README discrepancies, and prompt-injection warnings without modifying source records.
3. **Shared Package (`@twiggy/shared`):** Constants (cities, deterministic city-center fallback coordinates, diets, allergens, alias map, error codes, paise helpers), strict Zod schemas, and API DTO types.
4. **Database Schema & Seeding:** `apps/api/prisma/schema.prisma` (11 models using integer paise, original string IDs, cart versioning, confirmation hash/fingerprint/expiry/consumption fields) and idempotent `apps/api/prisma/seed.ts`.
5. **Backend API (`@twiggy/api`):** Environment validation (`src/config/env.ts`), redacted JSON logger (`src/config/logger.ts`), Prisma manager (`src/config/db.ts`), security/CORS/rate-limit middleware (`src/middleware/security.ts`), centralized error handler (`src/middleware/error.ts`), JWT/bcrypt auth helpers and routes (`src/auth/*`), `createApp` factory (`src/app.ts`), and graceful-shutdown server (`src/server.ts`).
6. **Frontend Foundation (`@twiggy/web`):** Next.js 15 + Tailwind CSS 3 shell with responsive `Navbar`, typed API client (`src/lib/api.ts`), `useAuth` hook, `/`, `/login`, `/signup`, and `/profile` pages.
7. **Tests & Documentation:** `dataset.test.ts`, `auth-unit.test.ts`, `http-validation.test.ts`, `auth-integration.test.ts` (gated on `TEST_DATABASE_URL`), `README.md`, and `ARCHITECTURE.md`.

### Verification Status

Verification commands executed in Phase 1:

- `npm install`: succeeded (403 packages installed, `package-lock.json` generated).
- `npm run build:shared`: passed (`tsc -p tsconfig.json`).
- `npm run validate:dataset`: passed (0 errors; warnings logged for `spice_level=0`, `price_band` max `3`, and 8 prompt-injection descriptions preserved verbatim).
- `npm run db:validate`: passed (with placeholder `DATABASE_URL`).
- `npm run db:generate`: passed (`Prisma Client v6.19.3`).
- `npm run typecheck`: passed across `@twiggy/shared`, `@twiggy/api`, and `@twiggy/web`.
- `npm run lint`: passed (0 errors).
- `npm test`: `14 passed | 3 skipped (17)` — 3 real PostgreSQL integration tests in `auth-integration.test.ts` are skipped/blocked until `TEST_DATABASE_URL` is configured.
- `npm run build:api` and `npm run build:web`: both passed (Next.js 15.5.31 static prerendering of `/`, `/login`, `/signup`, `/profile`).
- Live Neon PostgreSQL (`2026-12-22`):
  - Initial migration `20261222080633_init` created and applied cleanly via `prisma migrate dev --name init`.
  - First `npm run db:seed`: `120 inserted, 0 updated` restaurants; `3000 inserted, 0 updated` dishes (verified counts: 120 / 3,000).
  - Second `npm run db:seed` (idempotency check): `0 inserted, 120 updated` restaurants; `0 inserted, 3000 updated` dishes (verified counts: 120 / 3,000).
  - Live `GET /api/health` probe against Neon returned `200 OK` with `{"status":"ok","database":"connected"}`.

Not yet completed:

- Separate isolated `TEST_DATABASE_URL` database and DB integration test run (`apps/api/tests/auth-integration.test.ts` remains skipped so tests never write to the main database).
- Human code review by the project owner.
