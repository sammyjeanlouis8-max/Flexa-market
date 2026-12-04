# Native Wallet removal — evidence log

**Branch:** `cursor/native-full-audit-repair-9d45` (PR #365)  
**Date:** 2026-12-04  
**Classification:** Shared React Native (applies to iOS + Android once built)

## Root cause

Native apps exposed Flexa Wallet / FM Card / P2P / cash-out / MonCash agents / BNPL as first-class routes and paid cart checkout with `paymentMethod: "wallet"`. Owner mandate: **no Wallet accessible on native iOS/Android**.

## Corrections

| Access point | Change | Status |
| --- | --- | --- |
| `/wallet`, `/wallet-transfer`, `/wallet-history`, `/wallet-card`, `/wallet-cashout`, `/flex-card-repay`, `/bnpl`, `/agents` | Replaced with `WalletUnavailable` shell (routes remain so deep links do not 404 into old UI) | FIXED — unit regression |
| AppDrawer Wallet / Promo | Removed; added Wholesale hub | FIXED — unit regression |
| Profile Wallet row | Replaced with Wholesale | FIXED — unit regression |
| Settings → Payments | Stripe/orders only; no balance fetch | FIXED — unit regression |
| Help center payments | Remapped away from wallet routes | FIXED |
| FlexaBot / `nativePath` | Wallet web paths → `/wallet` unavailable | FIXED — unit test |
| Push / in-app notifications | Wallet types → `/settings/payments` | FIXED |
| Cart / Buy Now / checkout | Stripe card only; no `cartCheckout` wallet | FIXED — unit regression |
| Boost / boost-video wallet charge | Disabled wallet launch/renew | FIXED |
| Wholesale bridge | Removed; `/wholesale` chat-based hub | FIXED |
| Backend wallet tables / website | **Untouched** (records preserved) | N/A |
| Flexa Control admin MonCash/ops | **Kept** (staff ops, not consumer wallet UX) | intentional |

## Tests

- `npx tsx artifacts/mobile/lib/nativePath.test.ts`
- `node artifacts/mobile/tests/walletRemovalNative.test.js`
- iOS runtime: **BLOCKED** (no Mac/Xcode)
- Android emulator runtime: continue when SDK available; static regression covers access points

## Remaining

- Full module-specific Restaurant/Beauty/Services UX beyond category + chat (ongoing audit)
- Store billing for digital boosts (blocked until authorized IAP wiring)
- Do **not** launch new EAS distribution builds without owner approval
