# Referral Payout System — Validation Report

**Branch:** `cursor/referral-program-dashboard-9bb2`  
**Status:** CODE_SIDE_COMPLETE — live payouts / OTA / production deploy / merge / new builds **NOT activated** (awaiting explicit approval).

## Scope delivered

1. **Haiti website dual options** — Request Payout shows **Stripe Connect** and **FM Card** cards. Stripe is never auto-hidden solely because account country is Haiti; Stripe verifies identity/eligibility.
2. **FM Card flow** — amount entry → confirm → server validates available commission → credits existing `promo_wallets` + `wallet_transactions` (`referral_commission_income`) → marks commissions paid → returns payment ref. User cashes out via existing website MonCash flow (`/wallet`).
3. **Stripe Connect flow** — requires active Connect account; creates Stripe Transfer with idempotency; restores commissions on failure; surfaces switch-to-FM-Card messaging.
4. **Commission rules** — 5% of Flexa net revenue (`transactions.commission_amount`); one successful commission per referred user; purchase **or** sale source; available after escrow release + validation days; reverse/recalc on refunds.
5. **Native iOS/Android** — referral dashboard + history retained; payout button opens flexamarket.com only (no Wallet/FM Card/MonCash/Cash Out inside store apps).
6. **Super Admin** — `/api/admin/referral/settings` + Admin Referrals panel: rate, min payout, validation days, methods, country allowlist, approval gate.
7. **Security** — minor units, idempotency keys, atomic DB transactions, server-side balance checks, native UA block, Stripe webhook-driven refund reconcile, no new wallet/MonCash stack.

## Key files

| Area | Path |
|------|------|
| Rules + settings | `artifacts/api-server/src/lib/referralCommissions.ts` |
| API | `artifacts/api-server/src/routes/referralDashboard.ts` |
| Award (listings) | `artifacts/api-server/src/routes/listings.ts` |
| Award (Stripe market) | `artifacts/api-server/src/lib/marketStripe.ts` |
| Availability gate | `artifacts/api-server/src/routes/transactions.ts` (`releaseEscrow`) |
| Refund reverse | `artifacts/api-server/src/routes/admin.ts`, `adminStripeTransactions.ts` |
| Schema | `lib/db/src/schema/promo_purchase_commissions.ts` |
| Migration | `artifacts/api-server/src/lib/migrations.ts` |
| Web UI | `artifacts/marketplace/src/pages/ReferralProgram.tsx` |
| Native | `artifacts/mobile/app/referral.tsx`, `components/referral/ReferralScreen.tsx` |
| Admin | `artifacts/marketplace/src/pages/AdminReferralPanel.tsx` |
| i18n | `en` / `fr` / `ht` / `es` referral strings |

## Automated tests run

```text
vitest run referralCommissions.test.ts referralDashboard.smoke.test.ts
→ 8 passed (money math, Haiti dual methods, award/reverse wiring, dual UI smoke)
```

## Manual / integration matrix (code-side; live providers not exercised)

| Case | Expected | Status |
|------|----------|--------|
| Haiti user sees Stripe + FM Card | Both cards visible | CODE wired |
| FM Card credit | Wallet balance + ledger + commission paid | CODE wired (reuse `getOrCreateWallet`) |
| Stripe without Connect | `REFERRAL_CONNECT_REQUIRED` + FM Card still offered | CODE wired |
| Stripe Transfer fail | Commissions restored to `available` | CODE wired |
| Duplicate idempotency key | Returns prior payout, no double credit | CODE wired |
| Concurrent payouts | Unique idempotency + row status `processing` | CODE wired |
| Insufficient / below min | 400 codes | CODE wired |
| Full refund | Commission `reversed` | CODE wired |
| Partial refund | Commission scaled | CODE wired |
| Native store UA payout | `REFERRAL_PAYOUT_WEB_ONLY` / browser open | CODE wired |
| Live Stripe / MonCash money movement | Requires secrets + approval | **NOT RUN / NOT ACTIVATED** |

## Store compliance notes

- Apple / Google digital goods & wallet patterns: FM Card / MonCash / Cash Out remain **website-only**.
- Native keeps earnings display + history; Request Payout deep-links to website.

## Explicit non-actions (per mission)

- No real payout activation  
- No production deploy  
- No OTA publish  
- No merge to `main` without approval  
- No new native builds  

## Recommended next steps (after approval)

1. Run migration against DO Postgres staging.  
2. Seed Super Admin settings; smoke FM Card credit on staging wallet (no MonCash cashout required for credit test).  
3. Stripe Connect test-mode Transfer with a verified connected account.  
4. Concurrent payout race + refund reconcile dry-run.  
5. Only then enable live payouts behind admin method flags.
