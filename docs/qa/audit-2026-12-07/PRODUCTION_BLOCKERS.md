# Production Blockers — 2026-12-07 (post-#539)

Main tip: `9f115dfe5` (#539/#541/#540 on `main`).  
DO App Platform auto-deployed tip content; GitHub Actions Deploy/PR validation still mostly `startup_failure` / forever-`queued`.

## P0 — blocks GO / store submit

| ID | Issue | Evidence | Owner |
|----|-------|----------|-------|
| B-P0-1 | ASC App Privacy + Play Data Safety questionnaires **UNVERIFIED** | compliance checklist | Sammy (console) |
| B-P0-2 | Device E2E evidence missing (permissions, PaymentSheet, Report/Block, OTA apply) | `NATIVE_E2E_PREP.md`; 0 device runs | QA + Sammy |
| B-P0-3 | Multi-role authorization matrix not executed | Only `FLEXA_TEST_SUPERADMIN_*` | Inject dedicated test secrets |
| B-P0-4 | Stripe **test-mode** checkout/refunds/webhooks not runnable on prod | `/stripe/config` → `pk_live_51Pe…` | Staging/test keys — **no live charges** |
| B-P0-5 | GitHub Actions intake still broken (`startup_failure` / queued 0-job) | Runs after `#539`/`#540`/`#541` merges | **Sammy:** cancel stuck runs `47899663881`, `47899775977`, `47900145721`; wait for Actions recovery |

## P1 — high risk before broad GO

| ID | Issue | Evidence | Fix direction |
|----|-------|----------|---------------|
| B-P1-1 | `/users/me` | **RESOLVED** live 200 | — |
| B-P1-2 | `/admin/wallet-monitor` | **RESOLVED** live 200 | — |
| B-P1-3 | Message translate still HTML 504 | live probe | Wait tip deploy of **#542** (5s timeout); may still need gateway budget |
| B-P1-4 | Admin sidebar raw i18n keys | **RESOLVED** web-batch-05 | — |
| B-P1-5 | `/admin/driver-reviews`, `/admin/driver-tips` still 500 | live probe | **#542** `rowsOf` + degrade |
| B-P1-5b | `/admin/promo/codes` | **RESOLVED** live 200 | — |
| B-P1-6 | Remaining API inventory majority NOT TESTED | ~435 unique PASS paths / 1222 | Continue batches 11+ |
| B-P1-7 | Module vertical interactive E2E thin | web shells only | Role packs after secrets |
| B-P1-8 | `/admin/tv/import/anime`, `/admin/tv/import/yts` 500 | API batch 09 timeouts | Upstream/search timeout harden |

## P2 — quality / polish

| ID | Issue | Evidence | Fix |
|----|-------|----------|-----|
| B-P2-1 | Music catalog ignores `country=` query | API batch 03 Atlantis | Product decision / filter |
| B-P2-2 | Marketplace node:test loader failures (3 files) | `AUTOMATED_GATES.json` | Align runner |
| B-P2-3 | Inventory false paths `/jobs/listings`, `/music/artists` | Express `:id` collision | Prefer `/jobs`, `/admin/music/artists` |

## Explicit non-blockers verified

- Autoparts **guest** public search by country — intentional PASS  
- Restaurant Atlantis regulatory 403 — expected PASS  
- Wallet monitor unauthenticated → 401/403  
- Native consumer Wallet/MonCash/FM Card quarantine static gates  
- Listing publish Wasabi→media-review→feed critical path PASS  
- `/healthz` 200; `/auth/me` 200  
- Admin i18n sidebar targets translated (web-batch-05)
