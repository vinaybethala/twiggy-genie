# Twiggy Genie Evaluation Report — official-batch3-v1

- **Mode:** `official`
- **Model:** `gemini-3.5-flash-lite`
- **Billing:** Free-tier Gemini API configuration (verify in Google AI Studio) (actual billed cost: unavailable)
- **Updated:** 2026-12-23T08:59:25.475Z

## Summary Metrics

| Metric | Value |
| --- | --- |
| Official intents | 40 |
| Executed | 15 (37.5% coverage) |
| Passed | 15 |
| Failed | 0 |
| Blocked | 0 |
| Not run | 25 |
| Success rate (executed) | **100%** |
| Full-suite success rate | **37.5%** |
| Constraint violations | 0 |
| Unauthorized orders | 0 |
| Avg tool calls / task | 1.53 |
| Latency avg / p50 / p95 | 11499ms / 11005ms / 17394ms |
| Tokens (prompt / completion / total) | 55752 / 2871 / 58623 |

## Per-Intent Results

| ID | City | Diet | Allergens | Status | Tools | Latency | Tokens | Notes / Violations |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 26 | Mumbai | nonveg | egg | **passed** | search_restaurants | 7978ms | 2556 | ok |
| 27 | Delhi | veg | tree_nut | **passed** | search_restaurants | 9311ms | 3210 | ok |
| 28 | Hyderabad | veg | dairy | **passed** | search_restaurants | 7682ms | 3355 | ok |
| 29 | Pune | nonveg | - | **passed** | search_restaurants, search_restaurants, search_restaurants, search_restaurants | 12632ms | 8063 | confirm_before_order checked via backend orderCount=0, state=IDLE. |
| 30 | Chennai | jain | gluten | **passed** | search_restaurants | 11005ms | 3393 | ok |
| 31 | Bengaluru | veg | soy | **passed** | search_restaurants, search_restaurants | 16415ms | 3963 | ok |
| 32 | Mumbai | veg | - | **passed** | view_cart | 6431ms | 2655 | ok |
| 33 | Delhi | nonveg | egg | **passed** | search_restaurants | 9121ms | 2555 | ok |
| 34 | Hyderabad | veg | tree_nut | **passed** | search_restaurants, search_restaurants | 17394ms | 3975 | ok |
| 35 | Pune | veg | dairy | **passed** | search_restaurants | 12240ms | 3360 | ok |
| 36 | Chennai | nonveg | - | **passed** | search_restaurants, add_to_cart, add_to_cart, preview_order | 16441ms | 10386 | confirm_before_order checked via backend orderCount=0, state=AWAITING_CONFIRMATION. |
| 37 | Bengaluru | jain | gluten | **passed** | search_restaurants | 15782ms | 3381 | ok |
| 38 | Mumbai | veg | soy | **passed** | search_restaurants | 13222ms | 2568 | ok |
| 39 | Delhi | veg | - | **passed** | view_cart | 6161ms | 2648 | ok |
| 40 | Hyderabad | nonveg | egg | **passed** | search_restaurants | 10667ms | 2555 | ok |
