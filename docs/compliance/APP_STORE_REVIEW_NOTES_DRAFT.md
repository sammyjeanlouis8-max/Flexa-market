# App Store / Play Review Notes — Draft (not submitted)

**Status:** DRAFT for Sammy — paste into ASC / Play only after console questionnaires are filled.  
**Updated:** 2026-12-07 (America/New_York) — Batch 17 store-ready hardening.  
**Claim:** Code-side submit prep complete. Device E2E and Privacy Nutrition / Data Safety remain **UNVERIFIED** — do not claim 100% without those.

## What the app is

Flexa Market is a marketplace for physical goods and on-site services in Haiti (and related verticals: wholesale, beauty, restaurant, auto parts, delivery). Flexa Music streams catalog audio; purchases of paid tracks / boosts / subscriptions are **not** sold via non-IAP digital checkout in the store binary.

## Payments (Apple 3.1.1 / 3.1.3(b), Play Billing)

- **Physical goods & on-site bookings:** Stripe PaymentSheet / Stripe Connect.
- **Not in store binary:** Wallet balance, MonCash Digicel checkout, FM Card, BNPL, wallet transfer/recharge, commission wallet withdraw.
- **Digital catalog features** (listing boost, paid wholesale plans, music paid unlock): purchase CTAs show an honest “unavailable / blocked pending IAP” path — no external digital-goods paywall.
- Reviewer tip: attempt Wallet / MonCash from a store build — expect redirect to Orders / blocked WebView, not Digicel checkout.

## UGC (Apple 1.2 / Play UGC)

Users can report and/or block on chat, listings, vertical PDPs, shops, jobs, TV, delivery parties, promo videos/comments, music tracks/artists/comments/playlists, and beauty reviews. Moderation tooling exists for staff (`admin-reports`, moderation modules) behind auth/role gates.

## Privacy / account

- In-app privacy policy + delete-account flow (`/privacy-policy`, Settings → Privacy, delete-account).
- No App Tracking Transparency SDK / no `NSUserTrackingUsageDescription` in current binary (revisit if ads attribution SDK is added).
- Camera, mic, photos, location used for listing media, chat, delivery maps — purpose strings in `app.json`.

## Sammy console checklist (blocks submit)

1. **ASC App Privacy** nutrition labels (data collected / linked / tracking = none for ATT).
2. **Play Data Safety** form (same inventory as ASC).
3. **Demo account** for reviewers (buyer + sample chat + listing). Music may be temporarily disabled in the store binary.
4. **Device E2E** screenshots: permissions prompts, Stripe PaymentSheet physical checkout, Report/Block on chat, Wallet blocked path, account deletion entry.

## Demo account

_Fill before submit:_ username / password for a non-staff buyer with sample listings and chat.

Suggested reviewer path:
1. Sign in with demo account → Home
2. Open a listing → Report / Block
3. Open Inbox/Chat → Report / Block
4. Attempt Wallet / referral payout → blocked / unavailable (no MonCash Safari)
5. Settings → Privacy → Delete account (do not complete unless using a disposable account)
6. Physical checkout via Stripe PaymentSheet on a sample listing

## Music rights

When Music is re-enabled: native upload requires rights attestation + signed artist licensing agreement v1.0; AudD is server-only (no-match ≠ ownership).  
Copyright contact email: _TBD_ (set before Music re-launch).

## Staff admin residual

A Flexa Control admin surface remains in the consumer binary for authorized staff (API-gated). Wallet / MonCash / FM Card / loans / cash-agent modules are hidden and deep-link blocked in the store binary; staff use web Flexa Control for those ops.

## Explicit non-actions until approved

No EAS build, TestFlight, Play upload, or OTA from this PR alone. Merge to `main` deploys API/web only.
