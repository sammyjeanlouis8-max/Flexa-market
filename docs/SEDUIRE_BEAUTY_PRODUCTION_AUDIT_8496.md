# Séduire Beauty — Production Audit & Corrections

**Branch:** `cursor/seduire-beauty-production-audit-8496`  
**Base:** `main` (DigitalOcean App Platform + DigitalOcean PostgreSQL `flexa-market-db` + Wasabi)  
**Public launch flag:** `BEAUTY_PUBLIC_LAUNCH = true` (preserved; no Neon; no new commissions/subscriptions)

## Confirmed defects (pre-fix)

| ID | Severity | Defect |
|---|---|---|
| B-MSG-1 | P0 | `GET /api/conversations` treated Beauty threads as marketplace listings → **Deleted listing** |
| B-MSG-2 | P0 | No persisted **From Séduire Beauty** source label in inbox / chat headers / push |
| B-MSG-3 | P0 | Native business profile missing Call / Message; no service reference card seeding |
| B-PAY-1 | P0 | Native `beauty/book.tsx` discarded PaymentIntent `clientSecret`, showed success, redirected |
| B-PAY-2 | P0 | Website Book called `/pay` without presenting Stripe Payment Element |
| B-CAL-1 | P1 | Native date selector limited to 7 chips |
| B-UI-1 | P1 | Native `[id].tsx` incomplete (no hours, portfolio gallery, Call/Message, home-service cue) |
| B-NAV-1 | P1 | Chat opened from Beauty did not restore Beauty origin on Back |
| B-REV-1 | P1 | Center revenue included `pay_at_location` as collected cash |
| B-PAY-3 | P1 | Idempotent appointment reuse returned `clientSecret: null` even when unpaid |

## Implemented corrections

1. **Messaging metadata** (`messages.ts`): join `beauty_businesses`, serialize `listingTitle` / `sourceLabel` = `From Séduire Beauty`, expose `beautyBusinessId`, beauty-aware push titles.
2. **Beauty conversations** (`POST /api/beauty/conversations`): durable `beauty_card` service reference (deduped by `clientMessageId`), `beauty_conversation_links` upsert, self-message blocked.
3. **Chat UI**: native + website render beauty service cards; inbox/header show **From Séduire Beauty**; Beauty nav return context (mobile + web).
4. **Native profile** (`beauty/[id].tsx`): logo/cover, verified badge, hours, portfolio fullscreen, reviews, Call (public phone only), Message, Book Appointment.
5. **Native booking**: month calendar (90-day horizon), PaymentSheet-or-hosted payment via `presentBeautyPayment`, retry payment, no success before payment path for online modes.
6. **Website booking**: Stripe Payment Element (`BeautyStripePay`) before confirmation; BookingConfirmation retry pay.
7. **Stripe helper**: reuse open PaymentIntents; retrieve `client_secret` on idempotent retries.
8. **Revenue**: collected = paid + deposits only; breakdown for outstanding / pay-at-location / refunds.

## Changed files (primary)

- `artifacts/api-server/src/routes/messages.ts`
- `artifacts/api-server/src/routes/beauty.ts`
- `artifacts/api-server/src/lib/beautyStripe.ts`
- `artifacts/api-server/src/lib/beautyChatCard.ts` *(new)*
- `artifacts/api-server/src/tests/beautyMessaging.smoke.test.ts` *(new)*
- `artifacts/api-server/src/tests/beautyRoutes.smoke.test.ts`
- `artifacts/mobile/app/beauty/book.tsx`
- `artifacts/mobile/app/beauty/[id].tsx`
- `artifacts/mobile/app/chat/[id].tsx`
- `artifacts/mobile/app/(tabs)/inbox.tsx`
- `artifacts/mobile/lib/beautyApi.ts`
- `artifacts/mobile/lib/beautyChatCard.ts` *(new)*
- `artifacts/mobile/lib/beautyNavContext.ts` *(new)*
- `artifacts/mobile/lib/beautyStripePay.ts` *(new)*
- `artifacts/mobile/lib/chatApi.ts`
- `artifacts/mobile/i18n/nativeScreens.ts`
- `artifacts/marketplace/src/pages/beauty/Book.tsx`
- `artifacts/marketplace/src/pages/beauty/BookingConfirmation.tsx`
- `artifacts/marketplace/src/pages/beauty/BusinessDetail.tsx`
- `artifacts/marketplace/src/pages/beauty/ServiceDetail.tsx`
- `artifacts/marketplace/src/pages/beauty/ProfessionalDetail.tsx`
- `artifacts/marketplace/src/pages/beauty/center/Revenue.tsx`
- `artifacts/marketplace/src/components/beauty/BeautyStripePay.tsx` *(new)*
- `artifacts/marketplace/src/lib/beautyChatCard.ts` *(new)*
- `artifacts/marketplace/src/lib/beautyNavContext.ts` *(new)*
- `artifacts/marketplace/src/pages/messages/MessageThread.tsx`
- `artifacts/marketplace/src/pages/Messages.tsx`
- `artifacts/marketplace/src/pages/messages/chatTheme.ts`
- `artifacts/marketplace/src/lib/beautyApi.ts`

## Database / API

- **No new Neon usage.** Migrations remain startup Postgres (`beauty_*`, `conversations.beauty_business_id`, `beauty_conversation_links`).
- **API:** beauty conversation card seeding; revenue breakdown fields; payment client_secret recovery on dedupe/retry.
- Schema additive only; no destructive migrations.

## Tests run (this environment)

| Suite | Result |
|---|---|
| `beautyMessaging.smoke.test.ts` | Pass |
| `beautyRoutes.smoke.test.ts` | Pass |
| `beautySchedule.test.ts` | Pass |
| Full api-server vitest suite | Not claimed green (pre-existing unrelated failures outside Beauty) |
| Live Stripe charge E2E | **Not run** — no production Stripe keys / customer+pro test accounts in this VM |
| Android / iOS device builds | **Not run** — native PaymentSheet requires EAS rebuild with `@stripe/stripe-react-native` linked |
| Website visual screenshots | Deferred — requires authenticated Super Admin + seeded Beauty businesses against DO DB |

## Remaining blockers

1. **Native Stripe PaymentSheet SDK** — code uses dynamic `require("@stripe/stripe-react-native")` with hosted `/beauty/booking/:id?pay=1` fallback. Adding the native module + Expo config plugin + EAS rebuild is required for in-app PaymentSheet on device.
2. **Live payment / webhook E2E** against DigitalOcean Stripe secrets and real test accounts.
3. **Screenshot pack** (Android / iOS / website) after staging deploy with SA accounts.
4. Broader KYC UX parity deepening, concurrent booking soak tests, and App Store reviewer walkthrough still need human-gated staging.

## Explicit non-goals honored

- No Neon
- No FM Card / wallet / recharge / transfer in native Beauty
- No new subscriptions or commissions
- Existing Marketplace / Wholesale / Restaurant / Services / Autoparts messaging preserved
- Public launch configuration preserved (`BEAUTY_PUBLIC_LAUNCH = true`)
