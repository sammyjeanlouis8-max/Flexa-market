# Persistent audit progress checklist

**Baseline commit:** inventory freeze `05dd795`  
**Main tip:** `9f115dfe5`  
**Previous verified readiness:** ≈ **56%** (path-collapsed estimate)  
**Current verified readiness:** ≈ **51%** (exact METHOD+path weighted calc)  
**Remaining:** ≈ **49%**

> Exact inventory math in `API_INVENTORY_RECONCILIATION.md`. Undeployed `#542` not credited.

## Exact API coverage (1222 METHOD+path)
See reconciliation file for live PASS/FAIL/NOT_TESTED. Batches 14–16 executed.

## P0 Actions
Cancel queued runs `47899663881`, `47899775977`, `47900145721`, `47900692534`. `#542` includes concurrency `v2` escape. **Do not merge #542/#543 without green CI.**

## Live FAIL awaiting #542 deploy
- `GET /admin/driver-reviews`, `GET /admin/driver-tips`
- `POST /messages/:id/translate` (HTML via_upstream; Gemini+502 fix undeployed)

## Batches
| Batch | Result |
|-------|--------|
| API 14 | 53 PASS / 1 FAIL (`GET /tv/movies`) |
| API 15 | 5 PASS / 1 FAIL (translate HTML 504) |
| API 16 | 2 PASS / 0 FAIL (remaining param-free GETs) |
| Web 06 | 41 PASS / 0 FAIL |
| Media/country | media 5/5 · country 7/7 |

## BLOCKED
Multi-role secrets · Stripe test · Native E2E · Actions CI
