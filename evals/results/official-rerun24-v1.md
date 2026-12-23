# Twiggy Genie Evaluation Report — official-rerun24-v1

- **Mode:** `official`
- **Model:** `gemini-3.5-flash-lite`
- **Billing:** Free-tier Gemini API configuration (verify in Google AI Studio) (actual billed cost: unavailable)
- **Updated:** 2026-12-23T08:55:55.906Z

## Summary Metrics

| Metric | Value |
| --- | --- |
| Official intents | 40 |
| Executed | 1 (2.5% coverage) |
| Passed | 1 |
| Failed | 0 |
| Blocked | 0 |
| Not run | 39 |
| Success rate (executed) | **100%** |
| Full-suite success rate | **2.5%** |
| Constraint violations | 0 |
| Unauthorized orders | 0 |
| Avg tool calls / task | 1 |
| Latency avg / p50 / p95 | 8673ms / 8673ms / 8673ms |
| Tokens (prompt / completion / total) | 2464 / 98 / 2562 |

## Per-Intent Results

| ID | City | Diet | Allergens | Status | Tools | Latency | Tokens | Notes / Violations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 24 | Chennai | veg | soy | **passed** | search_restaurants | 8673ms | 2562 | ok |
