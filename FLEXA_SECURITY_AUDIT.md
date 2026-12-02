# Flexa Market — Security Audit

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf` · **Branch:** `cursor/global-system-audit-18d9` · **Date:** 2026-12-01 (America/New_York)

## Scope

Authorized defensive review of auth, RBAC, IDOR/geo, payments, KYC exposure, secrets, uploads. No destructive testing against production.

## Confirmed controls (already on main)

- Auth rate limits (auth/register/otp/password)
- bcrypt hashing with SHA-256 transparent migration
- Stripe webhook signature verification + idempotent event leases
- Admin mark-verified requires Stripe/offline evidence
- KYC document URLs redacted except Super Admin audited access
- Native store UA blocked from wallet cart checkout
- Gemini key server-side only

## Defects corrected this branch

- Cross-country detail IDOR (P0)
- Favorites without country (P0/P1)
- Autoparts publish without photos
- Services PIN attempt races
- Beauty/Services booking races

## Remaining risks

- Viewer boost frequency caps currently client hardExclude (spoofable until server ledger)
- Full BOLA matrix across all routes not exhaustively re-tested
- Admin MFA soft-enrollment only
- No production secret values printed in this run

## Follow-up P0 payment / inventory races (post-audit)

Baseline tip before this follow-up: `16e8c31be777fb6be6cde692b38cbebf086dc456`

### Confirmed defects (P0)

1. **Driver delivery PIN double-pay race** — `POST /delivery/:id/verify-code` credited the driver wallet after a non-atomic status check. Concurrent submits could double-credit.
2. **Stripe settle oversell** — checkout settlement marked listings sold without stock-aware CAS for multi-qty inventory.
3. **Cart wallet checkout oversell** — cart wallet path forced `status=sold` for any qty without decrementing `stockQuantity`.
4. **Client-trusted delivery fee** — Stripe checkout (and wallet purchase) accepted `deliveryFeeUsd` from the client when Dominican shipping did not override.
5. **Restaurant portion oversell** — soldCount updated with read-modify-write instead of conditional CAS.
6. **Native store fintech APIs** — digital-purchase guard blocked subscriptions/boost/wallet top-up but still allowed transfers, P2P, cross-app, cashout, BNPL, loans, Flex Card repay, and fintech orders from store UAs.

### Implemented corrections

| Area | Change | Files |
|------|--------|-------|
| Delivery PIN | Atomic `UPDATE … WHERE status='arrived' AND codeVerifiedAt IS NULL AND code match` before escrow/wallet credit; unique `paymentRef` `delivery-{id}` | `artifacts/api-server/src/routes/delivery.ts` |
| Stripe settle stock | `claimListingInventoryUnit` CAS for multi/null stock; flag `STOCK_UNAVAILABLE_AFTER_PAYMENT` | `artifacts/api-server/src/lib/listingCheckoutOrder.ts` |
| Cart wallet stock | Qty-aware stock decrement / single-unit sold claim | `artifacts/api-server/src/routes/transactions.ts` |
| Delivery fee | Ignore client fee; recompute via `resolveDominicanCheckout` / `calculateDeliveryPrice` | `artifacts/api-server/src/routes/stripeCheckout.ts`, `artifacts/api-server/src/routes/listings.ts` |
| Restaurant portions | Conditional soldCount / soldOut CAS inside order txn | `artifacts/api-server/src/routes/restaurants.ts` |
| Native fintech guard | Block transfer/p2p/cross-app/cashout/bnpl/loans/flex-card/fintech order initiation on store UAs | `artifacts/api-server/src/middlewares/androidDigitalPurchaseGuard.ts`, tests |

### Test evidence

- `pnpm exec vitest run src/tests/androidDigitalPurchaseGuard.test.ts` — **202 passed**

### Remaining release posture

Still **HOLD RELEASE** until remaining checklist items (staging E2E, signed store builds, production credential rotation verification) are explicitly authorized and completed. These payment races are closed in code on this branch.

Follow-up final commit SHA: `0635882201e4f42150395675235f18a5e344868b` (code `bc3d6d51`)
