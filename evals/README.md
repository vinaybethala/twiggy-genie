# Twiggy Genie Evaluation Suite

Reproducible evaluation tooling for India AI Open 2026 (strictly ₹0, zero paid eval services, zero hardcoded intent answers).

## Structure

- `assertions/index.ts` — Deterministic programmatic assertions against real backend state (`cart`, `orders`, MCP recommendation payloads, SSE events). Never trusts assistant text alone.
- `runner/run-evals.ts` — Evaluates the original 40 supplied intents in `data/intents.json` with fresh isolated users (`POST /api/eval/token`), checkpointing after every case, safe stop on quota limits, and JSON/CSV/Markdown output.
- `runner/mcp-eval.ts` — Supplementary direct-MCP hidden-test-style suite (17 checks using official `@modelcontextprotocol/sdk` Client; zero LLM quota).
- `results/` — Sanitized reports (never contains tokens, API keys, DB URLs, or confirmation IDs).

## Reproduction Commands

Start the API server first (`npm run dev:api` or `node apps/api/dist/server.js`):

```bash
# Supplementary direct-MCP suite (17 checks, 0 LLM tokens)
npm run eval:mcp

# Representative 6-intent live Gemini smoke batch (IDs 1..6)
npm run eval:smoke

# Full 40-intent official suite (respects free-tier rate limits with checkpointing)
npm run eval:official

# Single intent or subset
npx tsx evals/runner/run-evals.ts --ids=1,5,6 --delay-ms=2000

# Resume an interrupted run
npx tsx evals/runner/run-evals.ts --mode=official --run-id=<run-id> --resume
```
