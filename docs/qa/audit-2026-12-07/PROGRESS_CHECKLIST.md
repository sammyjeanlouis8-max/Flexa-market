# Persistent audit progress checklist

**Baseline commit:** inventory freeze `05dd795`  
**Main tip:** `9f115dfe5` (#539 wallet/promo + #541 deploy concurrency + #540 docs)  
**Previous verified readiness:** ≈ **54%**  
**Current verified readiness:** ≈ **55%**  
**Remaining:** ≈ **45%**

> Credits only production-verified evidence. Open PR `#542` is not PASS until deployed + retested.

## P0 — DigitalOcean / Actions recovery (diagnosed)

### Root cause
**Not** App Platform crash. GitHub Actions returned `startup_failure` with **0 jobs** and left forever-`queued` Deploy runs after rapid merges. Last Actions-driven success was `#538`.

RCA: `DO_DEPLOY_STARTUP_FAILURE_RCA.md`  
Code fix: PR **#541** MERGED (`cancel-in-progress: true`) — **does not clear already-queued pre-fix runs**.

### Live DO state (America/New_York ~14:35)
App Platform **auto-deployed `#539` tip** (`last-modified` 19:24:54Z). `/healthz` 200. Evidence: `POST_539_DEPLOY_VERIFY.json`.

| Endpoint | Status | Notes |
|----------|-------:|-------|
| `/healthz` | 200 | healthy |
| `/users/me` | **200** | `#534` **PASS** |
| `/admin/wallet-monitor` list | **200** | `#539` **PASS** |
| `/admin/wallet-monitor/:id/transactions` | **200** | array shape OK |
| `/admin/promo/codes` | **200** | `#539` **PASS** |
| `/admin/driver-reviews` | **500** | fix in **`#542`** (undeployed) |
| `/admin/driver-tips` | **500** | fix in **`#542`** (undeployed) |
| translate | **HTML 504** | gateway; `#542` lowers app timeout to 5s |
| Admin sidebar i18n | **PASS** | web-batch-05: Appeals / Homepage banners |
| Autoparts guest search | 200 | PASS |
| Stripe publishable | `pk_live_*` | test charges **blocked** |

### Sammy ops (agent 403 on cancel/dispatch)
1. Cancel stuck Deploy/PR runs still `queued`: `47899663881`, `47899775977`, `47900145721`
2. Prefer DO GitHub auto-deploy after merging `#542` (Actions Deploy still `startup_failure` on tip pushes)
3. Inject Cloud Agent secrets: multi-role `FLEXA_TEST_*`, optional `STRIPE_TEST_*`, `DO_API_TOKEN` for Actions/log pulls

## Open PRs

| PR | Topic | Gate |
|----|-------|------|
| **#542** | driver-reviews/tips `rowsOf` + translate 5s | MERGEABLE; Actions CI **not starting** (`startup_failure`) — same ops gate as `#539` |

## Multi-role / Stripe
- Secrets: only superadmin injected → **BLOCKED** for role matrix
- Stripe test mode: prod live key → **BLOCKED** for charges (reads only)

## Batches
| Batch | Result |
|-------|--------|
| API 05–07 | prior |
| API 08 | 58 PASS / 4 FAIL (3 of those now fixed on prod via `#539`) |
| API 09 | 53 PASS / 2 FAIL (TV import anime/yts timeouts) |
| API 10 | **55 PASS / 0 FAIL** (SSE stream client-timeout reclassified) |
| API 11 | **50 PASS / 0 FAIL** |
| Web 04 shells | 20/20 SPA |
| Web 05 | **32 PASS / 0 FAIL** + admin i18n PASS |
| Native E2E | **0** (no new builds) |

## Wallet / native
Admin-only wallet-monitor preserved; native consumer Wallet quarantine unchanged.
