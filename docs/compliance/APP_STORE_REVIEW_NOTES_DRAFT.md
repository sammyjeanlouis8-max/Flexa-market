# App Store / Play Review Notes — Draft (not submitted)

**Status:** DRAFT for Sammy — paste into ASC / Play only after console questionnaires are filled.  
**Claim:** Not 100% store-ready. Device E2E and Privacy Nutrition / Data Safety remain **UNVERIFIED**.

## What the app is

Flexa Market is a marketplace for physical goods and on-site services in Haiti (and related verticals: wholesale, beauty, restaurant, auto parts, delivery). Flexa Music streams catalog audio; purchases of paid tracks / boosts / subscriptions are **not** sold via non-IAP digital checkout in the store binary.

## Payments (Apple 3.1.1 / 3.1.3(b), Play Billing)

- **Physical goods & on-site bookings:** Stripe PaymentSheet / Stripe Connect.
- **Not in store binary:** Wallet balance, MonCash Digicel checkout, FM Card, BNPL, wallet transfer/recharge, commission wallet withdraw.
- **Digital catalog features** (listing boost, paid wholesale plans, music paid unlock): purchase CTAs show an honest “unavailable / blocked pending IAP” path — no external digital-goods paywall.

## UGC (Apple 1.2 / Play UGC)

Users can report and/or block on chat, listings, vertical PDPs, shops, jobs, TV, delivery parties, promo videos/comments, music tracks/artists/comments/playlists, and beauty reviews. Moderation tooling exists for staff (`admin-reports`, moderation modules) behind auth/role gates.

## Privacy / account

- In-app privacy policy + delete-account flow.
- No App Tracking Transparency SDK / no `NSUserTrackingUsageDescription` in current binary (revisit if ads attribution SDK is added).
- Camera, mic, photos, location used for listing media, chat, delivery maps — purpose strings in `app.json`.

## Demo account

_Fill before submit:_ username / password for a non-staff buyer with sample listings, chat, and a music track with comments.

## Music rights

Native upload requires an in-app rights attestation checkbox before submit (`music/upload.tsx`).  
_Fill before submit:_ catalog-wide rights statement for Flexa-hosted streams (owned / licensed). Copyright contact email: _TBD_.

## Staff admin residual

A Flexa Control admin surface remains in the consumer binary for authorized staff (API-gated). Wallet / MonCash / FM Card / loans / cash-agent modules are hidden and deep-link blocked in the store binary; staff use web Flexa Control for those ops.

## Explicit non-actions until approved

No EAS build, TestFlight, Play upload, or OTA from this audit PR alone.
