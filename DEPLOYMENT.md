# Deployment Readiness Guide — Twiggy Genie (₹0 Free-Tier Stack)

> **Status:** Prepared for deployment, **not deployed** yet (pending owner approval).

## Target Free-Tier Architecture

| Component | Recommended Free Host | Start / Build Command |
| --- | --- | --- |
| Frontend (`apps/web`) | **Vercel Hobby** (free, HTTPS) | Build: `npm run build:shared && npm run build:web` · Root: `apps/web` |
| Backend API + MCP (`apps/api`) | **Render Free Web Service** (or similar free Node.js host supporting HTTP streaming & `PORT`) | Build: `npm install && npm run build:shared && npm run db:generate && npm run build:api` · Start: `node apps/api/dist/server.js` |
| Database | **Neon PostgreSQL Free Tier** | Already migrated (`3` migrations) & seeded (`120` restaurants, `3,000` dishes) |
| AI Model | **Google AI Studio Gemini Free Tier** | Model: `gemini-3.5-flash-lite` |

## Required Environment Variables

### Backend (`apps/api`)
- `NODE_ENV=production`
- `PORT` (injected automatically by Render/host)
- `DATABASE_URL` (Neon free-tier pooled URL with `sslmode=require`)
- `JWT_SECRET` (cryptographically random string, `>= 32` chars; rotate before final submission)
- `JWT_EXPIRES_IN=24h`
- `BCRYPT_ROUNDS=10`
- `CORS_ORIGINS=https://<your-vercel-app>.vercel.app` (**no wildcard `*` in production**)
- `LLM_PROVIDER=gemini`
- `GEMINI_API_KEY=<your-free-tier-gemini-key>` (rotate before final submission)
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `MCP_SERVER_URL=https://<your-api-host>/mcp` (or `http://127.0.0.1:${PORT}/mcp` to avoid extra public DNS hop)
- `CONFIRMATION_TTL_SECONDS=300`
- `DELIVERY_SPEED_KMH=25`

### Frontend (`apps/web`)
- `NEXT_PUBLIC_API_URL=https://<your-api-host>`

## Pre-Deployment Checklist

1. Rotate the Neon database password and Gemini API key (both were shared during development).
2. Run `npx prisma migrate deploy --schema apps/api/prisma/schema.prisma` against production Neon DB.
3. Verify `GET https://<your-api-host>/api/health` returns `200 {"status":"ok","database":"connected"}`.
4. Verify `POST https://<your-api-host>/api/eval/token` returns `201 {"token":"..."}`.
5. Verify `POST https://<your-api-host>/mcp` accepts that Bearer token and lists all 8 mandatory tools.
6. Set `X-Accel-Buffering: no` (already emitted by `/api/agent/chat` and `/api/orders/:id/stream`) so reverse proxies do not buffer SSE streams.

## Free-Tier Limitations to Expect

- **Sleeping / cold starts:** Free Node.js hosts sleep after ~15 min of inactivity; first request after idle takes ~20–50 s (Neon serverless also wakes in ~1–3 s).
- **SSE timeouts:** Some free reverse proxies close idle HTTP connections after 60–120 s; our `LiveOrderTracker` automatically falls back to 10 s polling when SSE disconnects.
- **Gemini quota:** Free-tier requests are rate-limited (RPM/RPD). Keep `eval:official` sequential with `--delay-ms`.
- **Single-instance rate limiters:** In-memory rate limits reset on restart (acceptable for single free-tier container).
