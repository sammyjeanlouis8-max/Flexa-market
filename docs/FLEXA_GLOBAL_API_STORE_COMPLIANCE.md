# Flexa Market — Store Compliance Report (API)

**Date:** 2026-12-01 (America/New_York)  
**Branch:** `cursor/flexa-global-api-production-490c`

## Policy stance

Digital goods and in-app currency initiation must not be available from Apple/Google store binaries outside official IAP / Play Billing. Physical goods may use Stripe. Website (non-native UA) may retain wallet/fintech.

## Server enforcement (`androidDigitalPurchaseGuard`)

Native UAs (`FlexaMarketAndroid`, Android WebView/`FlexaMarket`, `FlexaMarketiOS`, RN iPhone) receive **403** `ANDROID_DIGITAL_PURCHASE_UNAVAILABLE` for:

- Subscription checkout / wallet-pay / portal / uncancel
- Listing boost initiation & Stripe boost checkout
- Music buy / artist subscribe (incl. wallet)
- Wallet top-up initiate / proof / card session
- **Wallet balance & history**
- **FM Card me / repay**
- **Transfers, P2P, cross-app, Haiti wallet initiate**
- **Cashout / cashout request**
- MonCash pay

Still allowed on native: physical Stripe checkout, cart Stripe path (wallet cart separately blocked), order cancel, tips, refund settlement, prepaid redeem-card.

## Historical records

PostgreSQL financial tables are **not** deleted by this change. Native clients simply cannot call noncompliant initiation/balance surfaces.

## Remaining store review risks

- Client UI may still contain dead links; server now refuses.
- Boost / promotional video digital purchase remains blocked on native — website or IAP path required for store binaries.
- Device-level App Store / Play review evidence: **BLOCKED** in this environment.
