# Deployment Readiness Guide — Twiggy Genie (₹0 Free-Tier Stack)

> **Status:** Preflight verified and ready for dashboard deployment. **Not pushed or deployed yet** pending owner approval.

## Exact Render Dashboard Configuration (Backend API + Remote MCP)

| Setting | Exact Value |
| --- | --- |
| **Service Type** | Web Service (**Free** plan — ₹0) |
| **Service Name** | `twiggy-genie-api` |
| **Runtime** | `Node` |
| **Repository** | `https://github.com/vinaybethala/twiggy-genie` |
| **Branch** | `main` |
| **Root Directory** | *(leave blank — repo root, required for npm workspaces)* |
| **Build Command** | `npm ci && npm run build:shared && npm run db:generate && npm run build:api` |
| **Start Command** | `node apps/api/dist/server.js` |
| **Node Version** | `20` or `22` (matches `engines.node >= 20.0.0`; set `NODE_VERSION=22` if needed) |
| **Health Check Path** | `/api/health` |
| **Server Bind** | `0.0.0.0:$PORT` (explicitly bound in `apps/api/src/server.ts`) |
| **Trust Proxy** | `1` (enabled in `apps/api/src/app.ts` for rate limits behind Render HTTPS proxy) |

### Render Environment Variables (enter directly in Render Dashboard — NEVER commit)
- `NODE_ENV` = `production`
- `DATABASE_URL` = *(Neon free-tier pooled URL with `sslmode=require`; rotate password first)*
- `JWT_SECRET` = *(new random ≥32-char string: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`)*
- `JWT_EXPIRES_IN` = `24h`
- `BCRYPT_ROUNDS` = `10`
- `CORS_ORIGINS` = `https://<your-vercel-app>.vercel.app` *(no wildcard `*` allowed in production)*
- `LLM_PROVIDER` = `gemini`
- `GEMINI_API_KEY` = *(Google AI Studio free-tier key; rotate first)*
- `GEMINI_MODEL` = `gemini-3.5-flash-lite`
- `MCP_SERVER_URL` = `http://127.0.0.1:10000/mcp` *(or set to `https://<your-render-service>.onrender.com/mcp` — match Render's injected `PORT`, default `10000`, or use public HTTPS URL so `PORT` never mismatches)*
- `CONFIRMATION_TTL_SECONDS` = `300`
- `DELIVERY_SPEED_KMH` = `25`
- `RATE_LIMIT_WINDOW_MS` = `60000`
- `RATE_LIMIT_AUTH_MAX` = `60`
- `RATE_LIMIT_EVAL_TOKEN_MAX` = `120`

> **Do NOT set `TEST_DATABASE_URL`** in production.
> **Do NOT reset or re-seed** — Neon already has all 3 migrations applied and 120 restaurants / 3,000 dishes seeded.

## Exact Vercel Dashboard Configuration (Frontend `apps/web`)

| Setting | Exact Value |
| --- | --- |
| **Plan** | **Hobby** (free, HTTPS — ₹0) |
| **Project Name** | `twiggy-genie` |
| **Repository** | `https://github.com/vinaybethala/twiggy-genie` |
| **Branch** | `main` |
| **Framework Preset** | `Next.js` |
| **Root Directory** | `apps/web` |
| **Install Command** | `cd ../.. && npm ci` |
| **Build Command** | `cd ../.. && npm run build:shared && npm run build:web` |
| **Output Directory** | `.next` *(default for Next.js inside `apps/web`)* |

### Vercel Environment Variables (enter directly in Vercel Dashboard)
- `NEXT_PUBLIC_API_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*

> **Security rule:** NEVER put `DATABASE_URL`, `GEMINI_API_KEY`, or `JWT_SECRET` in Vercel environment variables.

## Post-Deployment Verification Sequence

1. **Health:** `GET https://<api>/api/health` → `200 {"status":"ok","database":"connected"}`
2. **Eval token:** `POST https://<api>/api/eval/token` with `{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}` → `201 {"token":"..."}`
3. **Public MCP:** `POST https://<api>/mcp` with Bearer token (`eval:mcp` pointed at `API_BASE_URL=https://<api>`).
4. **Update Render `CORS_ORIGINS`** to the exact Vercel HTTPS origin (`https://<app>.vercel.app`), redeploy if changed.
5. **Incognito Browser QA:** Test `/`, `/signup`, `/login`, `/profile`, `/restaurants`, `/genie`, `/orders`, Hinglish, time-of-day suggestions, voice mic (HTTPS enables Chrome/Edge `SpeechRecognition`), and mobile `390×844`.
6. **Update `README.md`** with the actual live URLs only after verification passes.

## Free-Tier Limitations to Expect

- **Cold starts / sleeping:** Render Free sleeps after ~15 min of inactivity; first request wakes in ~20–50 s (Neon serverless wakes in ~1–3 s). Do **not** configure artificial keep-alive pingers.
- **SSE timeouts:** Free reverse proxies may close idle SSE connections after 60–120 s; `LiveOrderTracker` automatically falls back to 10 s polling.
- **Gemini quota:** Free-tier RPM/RPD limits apply.
- **Single-instance rate limits:** In-memory rate limits reset on restart.
