# Persistent audit progress checklist

**Baseline commit:** inventory freeze `05dd795`  
**Main tip (merged fixes):** `07194f1` (#538→#533→#534→#536→#537→#535)  
**Previous verified readiness:** ≈ **48%**  
**Current verified readiness:** ≈ **51%**  
**Remaining:** ≈ **49%**

> Percentage credits only **verified on production** evidence. Merged-but-undeployed fixes are **not** counted as PASS.

Say **NEXT** after DO tip deploy succeeds + post-deploy retests (or after Sammy cancels stuck Actions queues).

## Authorized merge chain (this continuation)

| PR | Topic | CI | Merge | Deploy |
|----|-------|----|-------|--------|
| #538 | PR validation workflow | PASS | **MERGED** | DO success (`47898828697`) |
| #533 | Admin i18n keys | PASS | **MERGED** `35016eee6` | startup_failure / queued (pending tip deploy) |
| #534 | `/users/me` 500 | PASS | **MERGED** `a461bf232` | queued |
| #536 | wallet-monitor 500 | PASS | **MERGED** `64b994c1a` | startup_failure |
| #537 | translate timeout | PASS | **MERGED** `a121726fa` | queued since 19:13Z |
| #535 | audit docs 48% | n/a | **MERGED** `07194f1be` | pending |
| #539 | admin driver/promo 500s | CI pending | OPEN | — |

## Live prod retest (pre-tip-deploy) — America/New_York 2026-12-07 ~14:15

| Endpoint | Status | Notes |
|----------|-------:|-------|
| `/healthz` | 200 | OK |
| `/users/me` | **500** | Fix merged; **not deployed yet** |
| `/auth/me` | 200 | PASS |
| `/admin/wallet-monitor` | **500** | Fix merged; **not deployed yet** |
| `/messages/:id/translate` | **504** | Fix merged; **not deployed yet** |
| Autoparts guest search | 200 | **PASS** (public browse intentional) |
| Stripe `/stripe/config` | 200 | Publishable key prefix `pk_live_` → **live mode**; test charges **NOT executed** |

## Wallet / native
- Admin-only wallet-monitor API: unauth **401** PASS
- Native wallet quarantine static gates: PASS
- Consumer Wallet/MonCash/FM Card remain native-restricted

## Multi-role secrets — BLOCKED
Injected: `FLEXA_TEST_SUPERADMIN_*` only.  
Missing Cloud Agent secret pairs (dedicated test accounts):  
`FLEXA_TEST_{BUYER,SELLER,DRIVER,MODERATOR,SUPPORT,PROVIDER,RESTAURANT,ADMIN}_{EMAIL,PASSWORD}`

## FAIL / BLOCKED inventory (open)

### Still FAIL on prod (awaiting deploy or new fix)
1. `GET /users/me` → 500 (#534 merged, undeployed)
2. `GET /admin/wallet-monitor` (+ tx) → 500 (#536 merged, undeployed)
3. `POST /messages/:id/translate` → 504 (#537 merged, undeployed)
4. Admin web raw i18n keys (#533 merged, undeployed)
5. `GET /admin/driver-reviews` → 500 (#539 OPEN)
6. `GET /admin/driver-tips` → 500 (#539 OPEN)
7. `GET /admin/promo/codes` → 500 (#539 OPEN — missing `promo_codes` startup migration)
8. Music `country=` ignore (P2 product; Atlantis still returns tracks)

### Reclassified / not product bugs
- Autoparts unauth search 200 → **PASS** (guest browse by country intentional)
- `/jobs/listings`, `/music/artists` → inventory false paths (`/jobs`, `/admin/music/artists` are correct) → **PASS** on corrected paths

### BLOCKED
- Multi-role authz matrix (8 role credential pairs)
- Stripe **test-mode** checkout/refunds/webhooks (prod serves **live** publishable key)
- Native device E2E (**0 / 263**) — no new builds authorized
- ASC / Play questionnaires (human console)
- Admin wallet-monitor nav deep click (web batch 03) until i18n deploy + retest

## Completed batches
| Batch | Result |
|-------|--------|
| Listing publish | PASS |
| Web shell 01 | PASS |
| Web interactive 02–03 | PASS w/ admin i18n FAIL (undeployed) |
| API batches 01–04 | prior evidence |
| API batch 05 | **36 PASS / 2 FAIL(inventory) / 8 BLOCKED(creds)** — see `api-batch-05/` |
| API batch 06 | **65 PASS / 3 FAIL** (driver-reviews/tips/promo) — see `api-batch-06/` |
| API batch 07 | **59 PASS / 2 FAIL** (`/users/me` 500 undeployed; music country ignore) — see `api-batch-07/` |
| Stripe reads | config + connect status + admin commission/tx/vendors PASS; charges skipped (live keys) |

## Coverage snapshot (unique paths with ≥1 PASS verdict)
- API unique PASS paths ≈ **305+** / 1222 inventoried (still majority NOT TESTED)
- Web routes live-tested ≈ **43+** / 357 (shell credit only where noted)
- Native device E2E **0** / 263

## Infra note — **P0 Actions blockage**
DigitalOcean Deploy after tip merges: `startup_failure` (#533/#536) + `queued` with **0 jobs** for `#537`/`#534` deploys (no runner assigned for several minutes). New PR validation for `#539`/`#540` also produced **no checks**. Agent `gh` cannot cancel/re-dispatch (403).

**Sammy action needed:** In GitHub Actions, cancel stuck queued DigitalOcean Deploy runs on `main`, then **Re-run** deploy for tip `07194f1` (or push an empty commit / re-run workflow). Until tip deploy succeeds, `/users/me`, wallet-monitor, translate, and admin i18n remain FAIL on prod.
