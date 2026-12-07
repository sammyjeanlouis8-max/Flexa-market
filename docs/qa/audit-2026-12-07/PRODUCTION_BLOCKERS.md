# Production Blockers — 2026-12-07 (continuation)

Main tip: `07194f1` (merge chain #538→#533→#534→#536→#537→#535).  
Fixes merged but **DigitalOcean tip deploy still queued / partial startup_failure** — prod still serves pre-fix behavior for users/me, wallet-monitor, translate, admin i18n.

## P0 — blocks GO / store submit

| ID | Issue | Evidence | Owner |
|----|-------|----------|-------|
| B-P0-1 | ASC App Privacy + Play Data Safety questionnaires **UNVERIFIED** | compliance checklist | Sammy (console) |
| B-P0-2 | Device E2E evidence missing (permissions, PaymentSheet, Report/Block, OTA apply) | `NATIVE_E2E_PREP.md`; 0 device runs | QA + Sammy |
| B-P0-3 | Multi-role authorization matrix not executed | Only `FLEXA_TEST_SUPERADMIN_*` | Inject dedicated test secrets |
| B-P0-4 | Stripe **test-mode** checkout/refunds/webhooks not runnable on prod | `/stripe/config` returns `pk_live_*` | Staging/test keys or Stripe test env — **no live charges** |
| B-P0-5 | Tip DigitalOcean deploy not healthy after fix merges | Actions: `startup_failure` (#533/#536) + `queued` with 0 jobs (#537/#534); PR validation for #539/#540 also produced no checks | **Sammy:** cancel stuck Deploy runs in Actions UI, re-run tip deploy for `07194f1` |

## P1 — high risk before broad GO

| ID | Issue | Evidence | Fix direction |
|----|-------|----------|---------------|
| B-P1-1 | `/users/me` still 500 on prod | live probe | Wait tip deploy of #534; retest |
| B-P1-2 | `/admin/wallet-monitor` still 500 on prod | live probe | Wait tip deploy of #536; retest |
| B-P1-3 | Message translate still 504 on prod | live probe | Wait tip deploy of #537; retest |
| B-P1-4 | Admin sidebar raw i18n keys | web batch 03 | Wait tip deploy of #533; retest `/admin` |
| B-P1-5 | `/admin/driver-reviews`, `/admin/driver-tips`, `/admin/promo/codes` 500 | API batch 06 | PR **#539** (migration + fallbacks) |
| B-P1-6 | Remaining API inventory majority NOT TESTED | ~305 unique PASS paths / 1222 | Continue batches 07+ |
| B-P1-7 | Module vertical interactive E2E thin | web/native inventories | Role packs after secrets |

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
