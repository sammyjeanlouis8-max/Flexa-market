# Full native audit — status (2026-12-04)

## Inventory (re-discovered)

| Metric | Count |
| --- | ---: |
| `app/**/*.tsx` files | **94** |
| Distinct routes (excl. redirects / not-found) | **82** |
| Implemented UI modules | **81** |
| In-app WebView routes | **0** |
| Hybrid (system browser) | **2** |
| Placeholder | **1** (`/esim`) |

Sources: [SCREEN-INVENTORY.md](./SCREEN-INVENTORY.md), [GAP-ANALYSIS.md](./GAP-ANALYSIS.md).

Prior “84 screens” was a gallery/QA checkpoint count, not the live route tree.

## Module map (product brief → code)

Verticals (Restaurant, Beauty/Séduire, Barbershop, Auto Parts, Services) are **API categories on `/search`**, not separate native apps. Wholesale is a **wallet bridge** (`/wallet-transfer`), not a catalog. No new business modules created.

## Fixes in this pass (`cursor/native-full-audit-repair-9d45`)

1. **Web→native path map** (`lib/nativePath.ts`) for FlexaBot + push deep links (`/faq`, `/messages`, `/listings/:id`, `/wallet/transfer`, `/settings/identity`, …).
2. **Checkout/Boost country** uses `MarketplaceContext.country` (fixes guest/cross-country `COUNTRY_REQUIRED`).
3. **Flexa Picks** search passes `boosted=true` to API (not client-only filter).
4. **Home parity:** “Deliver to {country}”, staff **Admin View** → `/admin`, Boosted shortcut, hero `resolveMediaUrl`.
5. **Settings → Identity (KYC)** row + `/settings/identity` redirect.
6. **Camera + library** picker helper for Sell, KYC, Chat (no mic for photo pick).
7. **Mandatory Wallet removal (native):** all wallet/FM Card/transfer/cash-out/BNPL/agents routes → `WalletUnavailable`; drawer/profile/settings/help/deep links cleared; cart/Buy Now → Stripe; Wholesale chat hub `/wholesale`; boost wallet charge disabled. See [WALLET-REMOVAL.md](./WALLET-REMOVAL.md).

## Carry-forward from P0 (#364)

- Listing PDP `?country=` + `/listings/[id]` alias + media URL hardening.
- Listings **152** OK (2 images); **160** OK HTTP 200 with **0 images in DB** (not fabricated).

## Explicitly preserved (policy / infra)

- Android Play Billing blocks for wallet top-up / digital boost / subscription purchases.
- DigitalOcean App Platform + Postgres + Wasabi + Stripe.
- No Neon, no DB reset, no store AAB submit.

## Platform QA

| Platform | Status |
| --- | --- |
| Android | EAS preview APK building (P0 branch); this audit branch needs a follow-up install for Home/picker changes |
| iOS | **BLOCKED** — no Mac/Xcode on this agent; shared RN fixes apply once built on Mac |

## Remaining high-priority backlog (not all done this turn)

- Full button-by-button runtime matrix on device (emulator/device).
- Music tab / upload / public player parity.
- Agent apply native route vs browser.
- Video favorites screen.
- Driver selfie route if still required by ops.
- Deeper vertical category UX (appointments, restaurant schedules) where web has specialized flows beyond category search.
