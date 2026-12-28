# Cumulative API coverage vs inventory (1222)

Generated: 2026-12-07T19:40:17.678752+00:00

| Metric | Count |
|--------|------:|
| Inventoried endpoints (method+path) | 1222 |
| Unique paths in inventory | 1092 |
| Unique paths live-probed (any verdict) | 408 |
| PASS | 394 |
| FAIL (last recorded) | 6 |
| NOT TESTED (unique paths) | 729 |

## BLOCKED (zero credit)
- Multi-role authz matrix — only superadmin secret
- Stripe test charges — `pk_live_*` on production
- Native device E2E — no attached device; no new builds authorized

## Current live-known FAIL (rechecked)
- `/admin/driver-reviews`, `/admin/driver-tips` — awaiting #542 deploy
- Message translate — HTML 504 via App Platform 503 wrap; root-caused in `TRANSLATE_504_RCA.md` (fix in #542)
- `/admin/tv/import/anime`, `/admin/tv/import/yts` — upstream timeouts (batch 09)
