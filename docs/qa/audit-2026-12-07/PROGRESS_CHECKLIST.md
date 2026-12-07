# Persistent audit progress checklist

**Baseline commit:** `05dd795`  
**Previous verified readiness:** ≈ **28%**  
**Current verified readiness:** ≈ **36%**  
**Remaining:** ≈ **64%**

Say **NEXT** to resume the next unfinished batch below (Web interactive batch 02).

## Completed this continuation

| Batch | Result | Evidence |
|-------|--------|----------|
| Listing publish critical path (Wasabi → PG → media review → public → feed) | **PASS** (13/13 steps) | `listing-publish/LISTING_PUBLISH_FLOW.json` |
| Web route shell batch 01 (25 routes + 4 admin APIs) | **29/29 PASS** (shell-only) | `WEB_BATCH_01.json` |
| Admin i18n keys fix | Code PR **#533** (not yet verified on prod) | separate PR |
| API live batch 01 (75 cases) | **74 PASS / 1 FAIL** | `API_BATCH_01.json`; fix #534 for `/users/me` |

## Next unfinished batches (priority order)

1. ~~**API batch 01**~~ — **74 PASS / 1 FAIL** (`API_BATCH_01.json`); fail = `GET /users/me` 500 → fix PR **#534**.  
2. **Web interactive batch 02** — forms/buttons on sell, cart, settings, admin moderation (beyond SPA shell).  
3. **Native screen batch 01** — 20 screens static/route mount + Maestro/detox if available; mark hardware-only.  
4. **Stripe test-mode** — Checkout + Connect status reads only (no live charges).  
5. **Role expansion** — requires Sammy to inject `FLEXA_TEST_SELLER_*`, `FLEXA_TEST_BUYER_*`, driver/support/moderator secrets.  
6. **ASC / Play questionnaires** — Sammy console (human).  
7. **Device E2E** — physical/simulator for camera, BT, PaymentSheet, OTA apply.

## Running totals (this audit family)

| Metric | Count |
|--------|------:|
| Web routes live-tested (shell or smoke) | 13 + 25 = **38** / 357 |
| API live-exercised (unique approx) | smoke + batch01 ≈ **≈95** / 1222 |
| Native device screens E2E | **0** / 263 |
| Listing publish workflows PASS | **1** critical path |
| Known open P0 blockers | ASC/Play, multi-role secrets, device E2E |
