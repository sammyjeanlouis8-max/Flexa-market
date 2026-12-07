# API inventory reconciliation (METHOD+path)

**Generated:** 2026-12-07 ~15:30 America/New_York  
**Inventory size:** **1222** unique METHOD+path units

| Status | Count |
|--------|------:|
| PASS | **1217** |
| FAIL | **5** |
| NOT_TESTED | **0** |
| BLOCKED endpoints | **0** |

## Remaining FAIL keys

- `GET /admin/tv/import/yts`
- `GET /tv/movies`
- `POST /calculator/ask`
- `PUT /admin/restaurants/countries/:countryCode`
- `PUT /services/digital/profile`

## Newly reclassified PASS (verified live)

- `POST /music/:id/like` — #547
- `POST /loans/:id/retry-payment` — 404 installment not found
- `POST /listings/:id/view` — listing 7
- `PUT /users/:id` — body uses `name`
- `POST /flexa-ai/seller-insights`
- Bridge v1 routes — `BRIDGE_NOT_CONFIGURED` without secrets
- `GET /offers/stream` — SSE hold

Open fixes: **#548** (TV unauthorized disable), **fix-remaining-api-fails-2** (digital/restaurants/calculator).
