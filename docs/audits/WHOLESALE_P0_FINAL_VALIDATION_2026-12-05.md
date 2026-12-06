# Flexa Wholesale — P0 Critical Corrections (follow-up to merged PR #443)

**Context:** PR #443 (`0d10fc1f`) was **merged** to `main` at 2026-12-05 18:20 EST. This work continues on branch `cursor/wholesale-p0-corrections-9bb2` as a follow-up PR.  
**Report time:** 2026-12-05 18:35 EST (America/New_York)

---

## 1. FM Card transaction integrity

| Field | Detail |
|-------|--------|
| Previous problem | Wallet debit committed in one DB transaction; `markWholesalePaymentPaid` ran afterward — debit could succeed without order/inventory |
| Root cause | Split transactions in `payWholesaleWithFmCard` |
| Correction | Single `db.transaction`: `FOR UPDATE` on payment request + promo wallet; conditional debit; ledger insert; inventory reservation; order + payment + quotation updates via `completeWholesalePaymentInTx`. Failure throws → full rollback |
| Files | `artifacts/api-server/src/lib/wholesaleStripe.ts` |
| API | `POST …/payment-requests/:id/checkout` with `method=fm_card` (Haiti web only; native still blocked) |
| DB | No new migrations; uses existing promo wallet + wholesale tables |
| Tests | Static regression asserting single-tx + rollback comments; unit suite **23/23 PASS** |
| Live FM Card debit | **BLOCKED** — no `DATABASE_URL` / test promo balances in agent |
| Status | Code **PASS** · Live **BLOCKED** |

## 2. Backend TypeScript corrections

| Field | Detail |
|-------|--------|
| Previous | Wholesale TS7006 / test unknown JSON / duplicate locale key / rootDir noise |
| Root causes | Untyped `body.tiers`; `res.json()` as unknown; duplicate `allCountries` in `wholesaleEn`; tests importing marketplace locales into api-server `rootDir` |
| Corrections | Typed tier parsing; `expect.objectContaining` for JSON; removed duplicate locale key; locale parity test reads file via fs; CI filters to `src/(lib\|routes)/wholesale` |
| Wholesale lib/routes TS | **PASS** (zero diagnostics) |
| Full api-server `tsc` | **FAIL** ~388 pre-existing unrelated errors (fraudEngine, migrations `client`, admin params, api-zod dist, etc.) — reported separately, not suppressed |
| CI | New workflow `.github/workflows/wholesale-api-check.yml` |
| Status | Wholesale implementation **PASS** · Monorepo full tsc **FAIL** (pre-existing) |

## 3. DigitalOcean test environment

| Field | Detail |
|-------|--------|
| Status | **BLOCKED** |
| Attempted | Checked env for `DATABASE_URL` / Stripe — absent |
| Missing (Super Admin) | Staging `DATABASE_URL` (DO Postgres SSL), `STRIPE_SECRET_KEY` (test), `STRIPE_WEBHOOK_SECRET`, test buyer/seller accounts, Haiti buyer with promo wallet balance |
| Never use | Neon |
| Rollback | Additive wholesale migrations already on main from #443; this PR has no new migrations |

## 4. Complete Stripe integration

| Field | Detail |
|-------|--------|
| Status | Code paths **PASS** · Live Test Mode **BLOCKED** |
| Preserved | Webhook-only paid mark; amount mismatch → failed; no frontend-only paid |
| Settlement API | Checkout returns `payoutsClaimed: false` + honest `settlementNote` via `getWholesaleSellerSettlementStatus` |
| Declined/3DS/refunds/webhooks live | **NOT TESTED** / **BLOCKED** (no Stripe test keys) |

## 5. Native Stripe PaymentSheet

| Field | Detail |
|-------|--------|
| Previous | `@stripe/stripe-react-native` missing |
| Correction | Added **0.50.3** (Expo 54 bundled), config plugin in `app.json`, `StripeProviderGate` in root layout |
| Files | `mobile/package.json`, `app.json`, `components/StripeProviderGate.tsx`, `app/_layout.tsx` |
| Restrictions | Native remains Stripe-only (no FM Card/Wallet) |
| Binary | **New iOS + Android builds required** — cannot OTA native module |
| Device PaymentSheet | **NOT TESTED** / **BLOCKED** |
| Status | Dependency + wiring **PASS** · Runtime device **BLOCKED** |

## 6. Seller settlement / payouts

| Field | Detail |
|-------|--------|
| Status | **NOT VERIFIED** live · Code reports honestly |
| Evidence | No `transfer_data` on PaymentIntents; `payoutsClaimed: false` always in helper |
| Connect test accounts | **BLOCKED** — no Stripe Connect test credentials |

## 7. Inventory / order integrity

| Field | Detail |
|-------|--------|
| Correction | Product + depot rows locked with `FOR UPDATE`; conditional decrements; depot failure rolls back product decrement (same tx) |
| Stripe path | Also uses transactional `completeWholesalePaymentInTx` after external PI success |
| Concurrent live | **NOT TESTED** / **BLOCKED** |
| Status | Code **PASS** · Live **BLOCKED** |

## 8. Web / iOS / Android UI/UX

| Field | Detail |
|-------|--------|
| Changes | StripeProvider wrap; payment helpers unchanged UX; settlement note clarity on checkout JSON |
| Visual QA | **NOT TESTED** on devices |
| Status | Partial **PASS** (code) · Device **NOT TESTED** |

## 9. Security / privacy

| Field | Detail |
|-------|--------|
| FM Card | Buyer ownership check + wallet lock + native method still blocked server-side |
| Amount | Server-side amount match before paid |
| Secrets | None printed |
| Status | Targeted code **PASS** · Pen-test **NOT TESTED** |

## 10. Automated testing

| Suite | Result |
|-------|--------|
| wholesaleB2bQuotationPayment + paymentRules + quantities | **23/23 PASS** |
| wholesaleLaunch + wholesaleLocalesParity vitest | **6/6 PASS** |
| Live Stripe/DB/device | **BLOCKED** |

## 11. Native build preparation

```
# After approval — do NOT run without Super Admin:
cd artifacts/mobile
eas build --platform ios --profile production   # or preview/TestFlight profile
eas build --platform android --profile preview  # internal testing
```

Preserve: iOS `com.flexamarket.mobile`, Android `com.flexamarket.app`, EAS project `45ba4fe9-5e46-42cc-aea4-7a15d9b45f7e`, buildNumber 112 / versionCode 63 until bumped for release.  
**New binary required** for Stripe RN. **No OTA of native module. Builds not started.**

## 12. Physical device testing plan

Checklist for Super Admin (buyer + seller accounts, Stripe Test Mode):

1. Login buyer/seller on iPhone + Android  
2. Request quote → multi-line quote + discount → accept  
3. Payment request card in chat  
4. Native PaymentSheet success (`4242…`) and decline (`4000000000000002`)  
5. Confirm order paid only after webhook; inventory decremented  
6. Chat status sync; app kill/relaunch persistence  
7. Confirm FM Card **absent** on native; present on Haiti **web** only  

**Status:** Plan ready · Execution **BLOCKED** (no devices in agent)

## 13–14. Infrastructure / subscriptions

Preserved DO / Wasabi / Stripe / auth / messaging. No Neon. No subscription activation.

## 15. Validation matrix

| Feature | Web | iOS | Android | Backend |
|---------|-----|-----|---------|---------|
| FM Card atomic debit | Code PASS / live BLOCKED | N/A (blocked) | N/A (blocked) | Code PASS |
| Stripe Payment Element / Sheet | Code PASS / live BLOCKED | Code wired / device BLOCKED | Code wired / device BLOCKED | Webhook code PASS |
| Inventory consistency | — | — | — | Code PASS / live BLOCKED |
| Connect payouts | — | — | — | Honest NOT claimed |
| TypeScript wholesale lib/routes | — | — | — | PASS |

### Totals
- Tests executed (this PR): **29** (23 node + 6 vitest)  
- Passed: **29**  
- Failed: **0**  
- Blocked live suites: Stripe E2E, FM Card live, Connect payouts, physical devices, staging DB  

### Remaining P0 (external)
1. Staging DO Postgres + Stripe Test Mode credentials  
2. Live Stripe A–O + Connect verification  
3. New native binaries + device PaymentSheet QA  

### Remaining P1
- Full monorepo api-server tsc (~388 pre-existing)  
- Locale key gaps (ht/fr/es missing some English keys — pre-existing)  
- Device UI polish after binary  

### GitHub CI
- Mobile preflight + new wholesale-api-check (after push)

### Commit / PR
- See git after push  
- Follow-up PR (not reopening merged #443)

### Rollback
Revert follow-up PR; FM Card returns to split-tx behavior (undesirable). Stripe RN removal requires binary rollback. No DB migration in this PR.

### Super Admin remaining actions
1. Provision staging `DATABASE_URL` + Stripe test keys  
2. Approve & run EAS iOS/Android builds with Stripe RN  
3. Execute device checklist  
4. Approve production only after live PASS  

**Overall production readiness: NOT READY** while live Stripe/DB/device blockers remain. Code P0s addressed in-repo.
