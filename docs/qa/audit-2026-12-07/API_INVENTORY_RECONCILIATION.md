# API inventory reconciliation (METHOD + path)

Generated: `2026-12-07T20:00:44.611298+00:00`

| Metric | Count |
|---|---:|
| Inventory (unique METHOD+path) | **1222** |
| PASS | **505** |
| FAIL | **6** |
| BLOCKED (endpoint-level) | **0** |
| NOT TESTED | **711** |
| Identity check | **1222** |

## By HTTP method (inventory)
- `DELETE`: 44
- `GET`: 546
- `PATCH`: 90
- `POST`: 493
- `PUT`: 49

## FAIL keys (6)
- `GET /admin/tv/import/anime`
- `GET /admin/tv/import/yts`
- `GET /delivery/:id/rating-status`
- `GET /tv/movies`
- `POST /flexa-ai/translate`
- `POST /messages/:id/translate`

## Workflow BLOCKED (not endpoint counts)
- multi_role / stripe_test / native_e2e still BLOCKED
- GitHub Actions: **RECOVERED** (#542+#543 merged after green CI)

## Verified readiness
**58.9%** — see `READINESS_CALCULATION.json`.
