# Persistent audit progress checklist

**Baseline commit:** inventory freeze `05dd795`  
**Main tip:** `07194f1` (+ open recovery/fix PRs `#539` `#541` `#540`)  
**Previous verified readiness:** ≈ **50%**  
**Current verified readiness:** ≈ **52%**  
**Remaining:** ≈ **48%**

> Credits only production-verified evidence. Open PR fixes are not PASS until deployed + retested.

## P0 — DigitalOcean / Actions recovery (diagnosed)

### Root cause
**Not** App Platform crash. GitHub Actions returned `startup_failure` with **0 jobs** and left forever-`queued` Deploy runs after rapid merges. Last Actions-driven success was `#538` (`e16e3e4`).

RCA: `DO_DEPLOY_STARTUP_FAILURE_RCA.md`  
Code fix: PR **#541** (`cancel-in-progress: true`)

### Live DO state (America/New_York ~14:19)
App Platform **auto-deployed tip content** despite Actions failure (`last-modified` 19:17Z; `/users/me` fixed):

| Endpoint | Status | Notes |
|----------|-------:|-------|
| `/healthz` | 200 | healthy |
| `/users/me` | **200** | `#534` **PASS** on prod |
| `/users/not-a-number` | 404 | NaN guard live |
| `/admin/wallet-monitor` list | **500** | drizzle `execute` Result not unwrapped — fix in `#539` |
| `/admin/wallet-monitor/:id/transactions` | 200* | *raw Result shape; `#539` normalizes |
| translate | **HTML 504** | gateway beats app timeout — `#539` lowers to 8s |
| `/admin/driver-reviews|tips`, `/admin/promo/codes` | **500** | `#539` migration + fallbacks |
| Autoparts guest search | 200 | PASS |
| Stripe publishable | `pk_live_*` | test charges **blocked** |

### Sammy ops (agent 403 on cancel/dispatch)
1. Cancel stuck Deploy runs `47899663881` + `47899775977`
2. Run Deploy workflow on `main` (`dry_run=false`, `force_build=true`) after merging `#541`/`#539` **or** rely on DO GitHub auto-deploy once Actions accepts PR merges
3. Inject Cloud Agent secrets: `DO_API_TOKEN`, multi-role `FLEXA_TEST_*`, optional `STRIPE_TEST_*`

## Open PRs (do not merge without green CI)

| PR | Topic | Gate |
|----|-------|------|
| #541 | Deploy concurrency recovery + RCA | CI not starting (Actions intake stalled) |
| #539 | wallet-monitor rowsOf + promo/driver 500s + translate 8s | CI not starting |
| #540 | readiness docs @ ~52% | CI not starting |

## Multi-role / Stripe
- Secrets: only superadmin injected → **BLOCKED**
- Stripe test mode: prod live key → **BLOCKED** for charges (reads only)

## Batches
| Batch | Result |
|-------|--------|
| API 05–07 | prior |
| API 08 | **58 PASS / 4 FAIL** (wallet list, driver-reviews/tips, promo/codes) |
| Web 04 shells | 20/20 SPA |
| Native E2E | **0** (no new builds) |

## Wallet / native
Admin-only wallet-monitor preserved; native consumer Wallet quarantine unchanged.
