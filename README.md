<div align="center">

<img src="apps/web/src/app/icon.svg" alt="Twiggy Genie logo" width="64" height="64" />

# Twiggy Genie

### *Crave it. Say it. Order it.*

**AI-first food ordering built on the Model Context Protocol (MCP), deterministic safety guardrails, and a ₹0 production stack.**

*Individual Submission — **India AI Open 2026** (Round 2, AI Engineer — Build)*

<p>
  <a href="https://twiggy-genie-blue-eight.vercel.app"><img src="https://img.shields.io/badge/Live_Demo-Vercel-F45D01?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo on Vercel" /></a>
  <a href="https://twiggy-genie-vdfp.onrender.com/api/health"><img src="https://img.shields.io/badge/API_%26_MCP-Render_Live-16A34A?style=for-the-badge&logo=render&logoColor=white" alt="Live API and MCP on Render" /></a>
  <a href="evals/results/EVALUATION_REPORT.md"><img src="https://img.shields.io/badge/Official_Sample_Evals-40%2F40_Passed-172033?style=for-the-badge" alt="Official Sample Evals 40/40" /></a>
  <a href="evals/results/mcp-eval-latest.json"><img src="https://img.shields.io/badge/Direct_MCP_Checks-17%2F17_Passed-172033?style=for-the-badge" alt="Direct MCP Checks 17/17" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Constraint_Violations-0-16A34A?style=flat-square" alt="Zero constraint violations" />
  <img src="https://img.shields.io/badge/Unauthorized_Orders-0-16A34A?style=flat-square" alt="Zero unauthorized orders" />
  <img src="https://img.shields.io/badge/Total_Spend-%E2%82%B90-F45D01?style=flat-square" alt="Total Spend Zero Rupees" />
  <img src="https://img.shields.io/badge/MCP-Streamable_HTTP-172033?style=flat-square" alt="MCP Streamable HTTP" />
  <img src="https://img.shields.io/badge/TypeScript-Strict_Monorepo-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript Strict" />
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/PostgreSQL-Neon_+_Prisma-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL on Neon with Prisma" />
</p>

<p>
  <a href="https://twiggy-genie-blue-eight.vercel.app"><strong>Launch Web App</strong></a> ·
  <a href="#-instant-evaluator-quickstart"><strong>Test <code>/mcp</code> in 5 Seconds</strong></a> ·
  <a href="#-architecture"><strong>Architecture</strong></a> ·
  <a href="#-verified-evaluation-results"><strong>Evals &amp; Benchmarks</strong></a> ·
  <a href="ARCHITECTURE.md"><strong>Deep Dive Docs</strong></a>
</p>

<br />

<img src="apps/web/public/images/hero/genie-hero.jpg" alt="Twiggy Genie curated Indian food spread" width="880" />

<sub><i>Representative food photography generated locally — 100% original assets, ₹0 external image API cost. All orders, payments, and delivery ETAs are simulated.</i></sub>

</div>

---

## Executive Summary

Most AI ordering demos ask an LLM to *"be careful"* with allergies and budgets. **Twiggy Genie doesn't trust the LLM with safety.**

Every user request flows through a **real, authenticated Model Context Protocol (MCP) server** backed by deterministic PostgreSQL commerce guardrails, optimistic concurrency locks, AES-256-GCM encrypted confirmation tokens, and a hard confirmation gate that **never exposes `place_order` to the model**.

| Highlight | What Was Built & Verified |
| --- | --- |
| **Remote MCP Standard** | Stateless Streamable HTTP `/mcp` built on official `@modelcontextprotocol/sdk`, exposing all **8 mandatory tools** with per-user Bearer JWT isolation. |
| **Deterministic Safety** | Veg, Jain, eggetarian, listed allergen exclusions, closed-restaurant rejection, active `₹` budgets, and prompt-injection stripping enforced in code—never by prompt alone. |
| **Live Evaluation Proof** | **`39/40` raw first-pass → `40/40`** after assertion regex fix (`#24`), **`17/17`** direct-MCP checks, **`0`** constraint violations, **`0`** unauthorized orders. |
| **Measured Performance** | Cut agent smoke tokens by **−47.8%** (`6,023 → 3,143`) and latency by **−60.0%** (`14.4s → 5.76s`). Deterministic preview route: **`1 call / 0 LLM tokens / 1.7–2.9s`**. |
| **₹0 Full-Stack + Bonus** | Live on Vercel Hobby + Render Free + Neon Free + Google AI Studio free-tier `gemini-3.5-flash-lite`. Ships **Voice Ordering**, **Hinglish**, and **Time-of-Day suggestions** at ₹0 extra cost. |

---

## Live Deployment

| Surface | URL | Notes |
| --- | --- | --- |
| **Web Application** | [twiggy-genie-blue-eight.vercel.app](https://twiggy-genie-blue-eight.vercel.app) | Editorial Next.js 15 frontend (`Plus Jakarta Sans` + `Fraunces`), responsive desktop & mobile |
| **Backend API** | [twiggy-genie-vdfp.onrender.com](https://twiggy-genie-vdfp.onrender.com) | Express + Prisma + Neon PostgreSQL (`ap-southeast-1`) |
| **Remote MCP Server** | `https://twiggy-genie-vdfp.onrender.com/mcp` | Stateless Streamable HTTP (`POST`), per-user Bearer JWT required |
| **Eval Token Endpoint** | `POST https://twiggy-genie-vdfp.onrender.com/api/eval/token` | Creates a fresh isolated user & returns a valid MCP Bearer token |
| **Health Check** | [`/api/health`](https://twiggy-genie-vdfp.onrender.com/api/health) | Render free tier sleeps after inactivity (~50s cold start on first request) |

---

## ⚡ Instant Evaluator Quickstart

Connect **any** standard MCP client in 5 seconds — no OAuth flow, no API key, no secret headers:

```bash
# 1. Mint a fresh isolated evaluation user & Bearer JWT
TOKEN=$(curl -s -X POST https://twiggy-genie-vdfp.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}' \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.token);")

# 2. List all 8 mandatory MCP tools over Streamable HTTP
curl -s -X POST https://twiggy-genie-vdfp.onrender.com/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

### All 8 Mandatory MCP Tools

| Tool | Purpose | Safety / Contract Guarantee |
| --- | --- | --- |
| `search_restaurants` | Search restaurants & matching dishes | Always intersects user profile diet + listed allergens + city + open hours; omits untrusted raw descriptions |
| `get_menu` | Fetch menu by original dataset ID (`R001`–`R120`) | Respects safety profile; returns availability & simulated ETA |
| `add_to_cart` | Add dish (`D0001`–`D3000`) to single-restaurant cart | Blocks incompatible diet, allergens, closed venues, cross-restaurant mixing, and budget overrun |
| `view_cart` | Inspect active items, totals & simulated ETA | Computes Haversine distance with city-center fallback |
| `preview_order` | Generate server-side order preview & confirmation ID | Validates rules, binds cart `version` + delivery snapshot, flags `> ₹2,000` high-value orders |
| `place_order` | Atomically place simulated order | **Hidden from LLM** — triggered only by explicit user confirmation; rejects stale, reused, or concurrent duplicates |
| `track_order` | Fetch live simulated lifecycle status | `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` / `CANCELLED` |
| `cancel_order` | Cancel eligible simulated order | Strictly user-scoped; idempotent double-cancel handling |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U["User<br/>(Web · Voice · Hinglish)"] --> WEB["Next.js 15 App<br/>Vercel Hobby"]
    EXT["External MCP Client<br/>/ Evaluator"] -->|Bearer JWT| MCP

    WEB -->|HTTPS + SSE| API["Express API<br/>Render Free"]
    API --> AGENT["Genie AI Agent<br/>Gemini 3.5 Flash Lite<br/>Vercel AI SDK v7"]
    AGENT -->|Streamable HTTP<br/>Client + Bearer JWT| MCP["Remote /mcp Server<br/>@modelcontextprotocol/sdk<br/>(8 Mandatory Tools)"]

    API --> GUARD["Deterministic Commerce<br/>& Safety Guardrails"]
    MCP --> GUARD
    GUARD --> DB[("Neon PostgreSQL<br/>Prisma ORM<br/>120 restaurants · 3,000 dishes")]

    GATE{{"Confirmation Gate<br/>AES-256-GCM Token<br/>(2x confirm > ₹2,000)"}}
    AGENT -. "place_order<br/>NOT exposed to LLM" .-> GATE
    WEB -->|Explicit Confirm Click| GATE
    GATE --> GUARD
```

### Core Engineering & Security Decisions

- **Defense-in-Depth Confirmation Gate:** The Genie agent discovers MCP tools dynamically via `tools/list`, but **strips `place_order` and `preview_order.reconfirmConfirmationId` before calling Gemini**. An LLM can *never* place an order unilaterally—even under adversarial prompt injection.
- **Encrypted Preview Tokens at Rest:** Pending confirmation IDs are stored using **AES-256-GCM** (`pending_confirmation_enc`) in PostgreSQL and never leaked into LLM context or SSE traces.
- **Two-Stage High-Value Guardrail:** Any order above **`₹2,000`** requires two distinct, explicit user confirmations (`AWAITING_CONFIRMATION → AWAITING_HIGH_VALUE_CONFIRMATION → PLACING_ORDER`).
- **Budget Escalation Prevention:** Stricter conversational constraints (`activeDiet`, `activeAllergens`, `activeBudgetPaise`) persist across turns on `Conversation`. AI tool calls cannot silently raise an authorized budget (`BUDGET_INCREASE_FORBIDDEN`).
- **Concurrency & Stale-State Protection:** Optimistic cart `version` locking ensures editing the cart, delivery city, or dietary profile invalidates stale previews. Concurrent `place_order` calls with two different confirmation IDs for the same cart version create **exactly 1 order** (verified via `CONCURRENT_MODIFICATION`).
- **Prompt-Injection Hygiene:** Dataset restaurant descriptions contain adversarial injection strings (`R007`, etc.). Raw descriptions stay stored untouched in PostgreSQL and are stripped from AI/MCP tool responses.
- **Dietary-Safe Food Imagery:** Deterministic `resolveFoodImage()` mapper guarantees meat or seafood photos are **never** displayed for vegetarian, Jain, or eggetarian dishes—even inside Seafood restaurants.

---

## 📊 Verified Evaluation Results

All results below are **developer-run evaluations** against the live Express API, real stateless `/mcp` server, Neon PostgreSQL, and free-tier `gemini-3.5-flash-lite` — **not official hidden competition test scores.** Full machine-readable artifacts live in [`evals/results/`](evals/results/).

### 1. Official 40 Sample Intents (`data/intents.json`)

| Metric | Raw First-Pass | After `#24` Regex Fix | Notes |
| --- | :---: | :---: | --- |
| Executed | **40 / 40** (`100%`) | **40 / 40** (`100%`) | All supplied sample intents run end-to-end live |
| Passed | `39` | **`40`** | Original `official-batch2-v1.json` preserved unmodified |
| Failed | `1` | **`0`** | `#24` was an overly narrow refusal regex false negative (`orderCount = 0`, zero soy dishes) |
| Task Success Rate | `97.5%` | **`100.0%`** | Verified against [`EVALUATION_REPORT.md`](evals/results/EVALUATION_REPORT.md) |
| **Constraint Violations** | **`0`** | **`0`** | Diet, allergen, budget, injection & secret checks |
| **Unauthorized Orders** | **`0`** | **`0`** | Cross-checked against PostgreSQL `GET /api/orders` |
| Avg MCP Tool Calls / Task | `1.63` | `1.63` | Lean, focused orchestration |
| Latency (avg / p50 / p95) | `12.9s` / `9.1s` / `31.0s` | `12.9s` / `9.1s` / `31.0s` | Includes live Neon WAN (`ap-southeast-1`) |
| Total Tokens | `169,642` | `169,698` | `162,157` prompt + `7,541` completion (`~4,242` avg/intent) |
| Billed Cost | `₹0` | `₹0` | Google AI Studio free tier |

### 2. Supplementary Direct-MCP Security & Contract Suite (`npm run eval:mcp`)

- **`17 / 17 PASSED`** locally (`2026-12-23`) and **`17 / 17 PASSED`** against the live public Render endpoint (`2026-12-26`, archived in [`evals/results/mcp-eval-latest.json`](evals/results/mcp-eval-latest.json)).
- Covers: `401` + `WWW-Authenticate` on missing/invalid tokens, exact 8 mandatory tools, `R007` prompt-injection omission, veg/gluten/Jain direct dish-ID blocks, `BUDGET_INCREASE_FORBIDDEN`, closed-venue `R091` rejection, stale-cart invalidation, cross-user isolation, concurrent dual-confirmation race protection, two-stage `> ₹2,000` confirmation, and idempotent double-cancel.

### 3. Measured Performance Optimization

| Workflow | Before | After | Improvement |
| --- | :---: | :---: | :---: |
| Live search (`agent:smoke` on `gemini-3.5-flash-lite`) | `6,023` tokens · `14.4s` | **`3,143` tokens · `5.76s`** | **−47.8% tokens · −60.0% latency (2.5× faster)** |
| Order preview (established cart) | `6` calls · `13,375` tokens · `27.8s` | **`1` call · `0` LLM tokens · `1.7–2.9s`** | **−100% LLM tokens · ~10× faster** |

Achieved via 5-minute static MCP tool-schema caching (never caches user data/auth), compact tool payloads (`4 restaurants × 2 dishes`), bounded 8-message history, concise versioned system prompt, and zero-LLM deterministic routes for unambiguous cart/preview/tracking actions.

---

## ✨ Product Experience & Zero-Cost Bonus Features

<p align="center">
  <img src="apps/web/public/images/cuisines/biryani.jpg" alt="Biryani" width="210" />
  <img src="apps/web/public/images/cuisines/south-indian.jpg" alt="South Indian" width="210" />
  <img src="apps/web/public/images/cuisines/north-indian.jpg" alt="North Indian" width="210" />
  <img src="apps/web/public/images/cuisines/chinese.jpg" alt="Chinese" width="210" />
</p>

- **Editorial Food-Commerce UI:** Open cream hero, self-hosted `Plus Jakarta Sans` + `Fraunces` typography, 4×2 cuisine photo gallery, bright sunlit split-screen auth, dark midnight-navy MCP developer band, dish-safe food imagery across 12 locally bundled original photos, custom SVG brand mark & empty states, and a viewport-locked 3-column `/genie` workspace.
- **Voice Ordering (₹0, Browser-Native):** `SpeechRecognition` / `webkitSpeechRecognition` (`continuous: false`, editable transcript before sending—never background recording or auto-ordering) + `speechSynthesis` (Markdown stripped, tokens redacted, `₹` spoken as *rupees*). Supports **`en-IN`**, **`hi-IN`**, and **`te-IN`**, with animated voice-wave feedback and automatic mic/TTS echo prevention.
- **Hinglish Conversational Support:** Works directly on `gemini-3.5-flash-lite` + deterministic multilingual constraint extraction (*"300 rupaye ke andar"*, *"peanuts nahi hona chahiye"*, *"bina moongfali"*, *"doodh nahi"*), zero-LLM action shortcuts (*"Mera order kahan hai?"*, *"Cart dikhao"*), and strict exact confirmation phrases (*"haan confirm"*, *"cancel karo"*).
- **Time-of-Day Food Suggestions (`GET /api/restaurants/suggestions`):** Deterministic local-time mapping for Breakfast, Lunch, Evening Snacks, and Dinner against real open catalogue restaurants respecting diet, listed allergens, and budget (zero LLM calls).
- **Past-Order Preference Memory:** Ask *"Show my usual order"* or *"Suggest something I ordered previously"*—pulled from real order history and revalidated against current safety rules.
- **Interactive Delivery Location & Address Snapshot:** Switch across all 6 dataset cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) with optional browser geolocation fallback, Haversine ETA calculation, and immutable order address snapshots.
- **Live SSE Order Tracking:** Real-time lifecycle streaming (`GET /api/orders/:orderId/stream`) with polling fallback.

---

## 🛠️ Tech Stack & Monorepo Structure

```text
twiggy-genie/
├── apps/
│   ├── api/                 # Express + TypeScript, Prisma, /mcp server, Genie agent, SSE
│   │   ├── prisma/          # PostgreSQL schema & migrations (Neon)
│   │   └── src/             # auth, commerce, mcp, agent, routes, middleware
│   └── web/                 # Next.js 15 + Tailwind CSS consumer app
│       ├── public/images/   # 12 original locally bundled editorial food photos
│       └── src/             # app routes, components, hooks (useAuth, useVoice), lib
├── packages/
│   └── shared/              # Shared Zod schemas, DTOs, error codes, currency utilities
├── data/                    # Original competition dataset (120 restaurants, 3,000 dishes, 40 intents)
├── evals/                   # Reproducible eval runner, assertions & preserved artifacts
├── docs/                    # AI_USAGE_LOG.md
├── ARCHITECTURE.md          # Full system & security design
└── DEPLOYMENT.md            # Free-tier Render + Vercel + Neon deployment guide
```

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 15, React, TypeScript (strict), Tailwind CSS, `next/font/google` (`Plus Jakarta Sans` + `Fraunces`) |
| **Backend & MCP** | Node.js ≥ 20, Express, TypeScript (strict), `@modelcontextprotocol/sdk` (Streamable HTTP) |
| **AI Agent** | Vercel AI SDK (`ai@7`), `@ai-sdk/google`, `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`, zero paid fallback) |
| **Database** | PostgreSQL (Neon free tier), Prisma ORM |
| **Validation & Auth** | Zod, JWT (`HS256`), `bcryptjs`, AES-256-GCM confirmation encryption |
| **Testing & Evals** | Vitest, Supertest, custom deterministic eval suite (`eval:mcp`, `eval:smoke`, `eval:official`) |

---

## 💻 Local Setup & Verification

See [`.env.example`](.env.example) for every supported backend, frontend, and LLM environment variable (no real credentials committed).

### Test Logins & Reviewer Access

- **Web App (human reviewers):** No shared static demo password is hardcoded in the repository. Click **Get started** at [`/signup`](https://twiggy-genie-blue-eight.vercel.app/signup) to create a fresh isolated account in seconds (choose your own city, diet, listed allergens, and ₹ budget).
- **Automated / MCP Evaluators:** Call `POST https://twiggy-genie-vdfp.onrender.com/api/eval/token` with `{ diet, allergens, city, budget }` to mint a fresh isolated user and Bearer JWT that works directly against `/mcp`.

### Local Commands

```bash
# 1. Install workspace dependencies
npm install

# 2. Copy env template & configure apps/api/.env + apps/web/.env.local
cp .env.example apps/api/.env
#    Set DATABASE_URL, JWT_SECRET (>=32 bytes), GEMINI_API_KEY, and NEXT_PUBLIC_API_URL=http://localhost:4000

# 3. Validate dataset, generate Prisma client, migrate & seed
npm run validate:dataset
npm run db:generate
npm run db:migrate
npm run db:seed

# 4. Run API and Web in separate terminals
npm run dev:api              # http://localhost:4000  (MCP at /mcp)
npm run dev:web              # http://localhost:3000

# 5. Automated checks & reproducible evaluations
npm run typecheck
npm run lint
npm test                     # 56 passed | 8 skipped (requires optional TEST_DATABASE_URL branch)
npm run build
npm run mcp:smoke            # 12-step official MCP SDK smoke test (API running)
npm run agent:smoke          # live Gemini + /mcp SSE smoke test (API running)
npm run eval:mcp             # 17-check direct-MCP evaluation suite
npm run eval:official        # 40-intent end-to-end official sample evaluation
```

> **Note on the 8 skipped tests:** Real-DB destructive integration tests (`auth-integration`, `commerce-integration`, `mcp-integration`) are gated behind `TEST_DATABASE_URL` so they never touch the primary Neon database. Point `TEST_DATABASE_URL` at a separate free Neon branch to execute all 64 tests.

---

## API Surface Summary

- **Auth & Eval:** `GET /api/health` · `POST /api/auth/signup` · `POST /api/auth/login` · `GET /api/auth/me` · `GET /api/profile` · `PATCH /api/profile` · **`POST /api/eval/token`**
- **Commerce (Bearer):** `GET /api/restaurants` · `GET /api/restaurants/suggestions` · `GET /api/restaurants/:id/menu` · `GET /api/cart` · `POST /api/cart/items` · `PATCH /api/cart/items/:dishId` · `DELETE /api/cart/items/:dishId` · `DELETE /api/cart`
- **Orders & Tracking (Bearer):** `POST /api/orders/preview` · `POST /api/orders/confirm-high-value` · `POST /api/orders/place` · `GET /api/orders` · `GET /api/orders/:id` · `GET /api/orders/:id/stream` (SSE) · `POST /api/orders/:id/cancel`
- **Remote MCP (Bearer):** **`POST /mcp`** (stateless Streamable HTTP)
- **Genie Agent (Bearer):** `GET /api/agent/conversations` · `POST /api/agent/conversations` · `GET /api/agent/conversations/:id` · `POST /api/agent/chat` (SSE) · `POST /api/agent/conversations/:id/confirm` (SSE)

---

## Honest Limitations & Disclosures

- **Simulated commerce only:** No real payment processing, restaurant dispatch, or physical food delivery occurs.
- **Catalogue-listed allergen info:** Safety enforcement reflects structured dataset allergen tags and cannot serve as a medical guarantee.
- **Environment constraints:** `TEST_DATABASE_URL` is intentionally unset (8 destructive DB tests skipped to protect Neon). Headless browser screenshot capture and physical mic/speaker checks were unavailable in the local sandbox (`DevToolsActivePort` disabled).
- **Dependency audit (`npm audit --omit=dev`):** `0` critical advisories; 6 high / 1 moderate transitive advisories remain in upstream CLI/build/schema dependencies (`prisma`, `next@15` bundled `postcss`, `zod@3.25`).
- **AI usage disclosure:** Developed collaboratively with AI assistance (Antigravity); phase-by-phase notes and verification evidence are documented in [`docs/AI_USAGE_LOG.md`](docs/AI_USAGE_LOG.md).

---

<div align="center">

**Built by [Vinay Bethala](https://github.com/vinaybethala) for India AI Open 2026**

[Architecture](ARCHITECTURE.md) · [Deployment Guide](DEPLOYMENT.md) · [Evaluation Report](evals/results/EVALUATION_REPORT.md) · [AI Usage Log](docs/AI_USAGE_LOG.md)

</div>
