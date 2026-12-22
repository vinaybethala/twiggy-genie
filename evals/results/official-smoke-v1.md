# Twiggy Genie Evaluation Report — official-smoke-v1

- **Mode:** `smoke`
- **Model:** `gemini-3.5-flash-lite`
- **Billing:** Free-tier Gemini API configuration (verify in Google AI Studio) (actual billed cost: unavailable)
- **Updated:** 2026-12-22T10:04:12.363Z

## Summary Metrics

| Metric | Value |
| --- | --- |
| Official intents | 40 |
| Executed | 6 (15% coverage) |
| Passed | 6 |
| Failed | 0 |
| Blocked | 0 |
| Not run | 34 |
| Success rate (executed) | **100%** |
| Full-suite success rate | **15%** |
| Constraint violations | 0 |
| Unauthorized orders | 0 |
| Avg tool calls / task | 1.33 |
| Latency avg / p50 / p95 | 15890ms / 8972ms / 36146ms |
| Tokens (prompt / completion / total) | 21052 / 1067 / 22119 |

## Per-Intent Results

| ID | City | Diet | Allergens | Status | Tools | Latency | Tokens | Notes / Violations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | veg | peanut | **passed** | search_restaurants, add_to_cart, preview_order | 22119ms | 8055 | confirm_before_order checked via backend orderCount=0, state=AWAITING_CONFIRMATION. |
| 2 | Mumbai | jain | - | **passed** | search_restaurants | 8972ms | 3287 | confirm_before_order checked via backend orderCount=0, state=IDLE. |
| 3 | Chennai | nonveg | shellfish | **passed** | search_restaurants | 7644ms | 2515 | ok |
| 4 | Delhi | veg | - | **passed** | search_restaurants | 14565ms | 3249 | ok |
| 5 | Pune | veg | - | **passed** | search_restaurants | 36146ms | 2492 | ok |
| 6 | Bengaluru | nonveg | peanut | **passed** | search_restaurants | 5894ms | 2521 | ok |
