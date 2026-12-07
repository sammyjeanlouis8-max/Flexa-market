# Persistent audit progress checklist

**Baseline commit:** `05dd795` (inventory freeze)  
**Previous verified readiness:** ≈ **38%**  
**Current verified readiness:** ≈ **42%**  
**Remaining:** ≈ **58%**

Say **NEXT** to resume the next unfinished batch below (API batch 03).

## CI / fix PR status (this turn)

| PR | Topic | State | CI checks | Prod verified |
|----|-------|-------|-----------|---------------|
| #533 | Admin i18n keys | OPEN | **none reported** | FAIL — `/admin` still shows raw keys |
| #534 | `GET /users/me` 500 | OPEN | **none reported** | **FAIL** — prod still 500 (not merged/deployed) |
| #535 | Audit docs continuation | OPEN | **none reported** | docs-only |
| #536 | `GET /admin/wallet-monitor` 500 | OPEN | pending | not deployed |

Evidence: `PR_CI_AND_USERS_ME_RETEST.json`

## Completed this continuation

| Batch | Result | Evidence |
|-------|--------|----------|
| Listing publish critical path | **PASS** | `listing-publish/` |
| Web shell batch 01 | **29/29 PASS** | `WEB_BATCH_01.json` |
| API live batch 01 | **74 PASS / 1 FAIL** | `API_BATCH_01.json` (`/users/me`) |
| API live batch 02 | **99 PASS / 1 FAIL** | `API_BATCH_02.json` (`/admin/wallet-monitor`) |
| Web interactive batch 02 | **7 PASS / 1 FAIL / 1 PARTIAL** | `web-batch-02/` |
| Native static batch 01 | static only (**0 device E2E credit**) | `NATIVE_BATCH_01_STATIC.json` |

## Next unfinished batches (priority order)

1. **API batch 03** — next 50 unused endpoints (authz + vertical modules + Stripe **test-mode reads only**).  
2. **Web interactive batch 03** — remaining forms/admin verticals; verify i18n after #533 deploy.  
3. **Native device E2E batch** — simulator/hardware (camera/BT/PaymentSheet/OTA); static inspection ≠ PASS.  
4. **Stripe test-mode checkout** — test cards only after secrets/config.  
5. **Role expansion** — Sammy injects `FLEXA_TEST_SELLER_*` / buyer / driver / support / moderator.  
6. **ASC / Play questionnaires** — Sammy console.

## Running totals

| Metric | Count |
|--------|------:|
| Web routes exercised (shell + interactive) | ≈ **46** / 357 |
| API live cases (smoke+batch01+batch02, approx unique) | ≈ **190** / 1222 |
| Native **device** E2E screens | **0** / 263 |
| Open code fix PRs awaiting merge/deploy | #533, #534, #536 |
| Known P0 blockers | ASC/Play, multi-role secrets, device E2E |
