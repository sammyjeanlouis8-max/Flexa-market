# Exact API inventory reconciliation

Generated: 2026-12-07T19:50:18.831445+00:00

## Unit
`METHOD + path` — **1222** unique (GET 546, POST 493, PATCH 90, PUT 49, DELETE 44). Zero duplicates.

## Exact cumulative coverage
| Verdict | Count |
|---------|------:|
| PASS | **417** |
| FAIL | **6** |
| NOT TESTED | **799** |
| TOTAL | **1222** |

PASS+FAIL+NOT_TESTED = 1222 ✓

## FAIL keys
- `GET /admin/driver-reviews`
- `GET /admin/driver-tips`
- `GET /admin/tv/import/anime`
- `GET /admin/tv/import/yts`
- `GET /tv/movies`
- `POST /messages/:id/translate`

## BLOCKED categories (not path counts)
- Multi-role authz — only `FLEXA_TEST_SUPERADMIN_*`
- Stripe test charges — `pk_live_*`
- Native device E2E — no device; no new builds
- GitHub Actions CI — forever-queued / `startup_failure` (cancel required)

## Why not 408 / 729
Earlier figures collapsed to unique **paths** (methods merged) and mixed stale FAILs. This file is the source of truth.

## Readiness
Weighted **≈ 50.3%** (`READINESS_CALCULATION.json`). Prior ≈56% used path-collapsed estimates; exact METHOD+path coverage revises the API term downward without inflating other terms.
