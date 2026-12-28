# RevenueCat / App Store / Play Console setup sheet

Use this catalog to verify the store integrations. Keep private keys and webhook credentials out of git and chat.

Derived from API mount: production base `https://flexamarket.com/api` (same path pattern as existing RevenueCat routes in `subscription.ts`).

## Webhooks (server)

| Purpose | URL | Auth env (server secret — never commit) |
|---------|-----|-----------------------------------------|
| Apple / shared RevenueCat | `POST https://flexamarket.com/api/subscription/revenuecat/webhook` | `REVENUECAT_WEBHOOK_AUTH` — Authorization header must match exactly |
| Android dedicated | `POST https://flexamarket.com/api/subscription/revenuecat/android/webhook` | `REVENUECAT_ANDROID_WEBHOOK_AUTH` |

App User ID = Flexa numeric user id as string (never email).

## Public SDK keys (mobile binary / EAS env)

| Key | Where |
|-----|--------|
| `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` | iOS app env / EAS |
| `ANDROID_PUBLIC_SDK_KEY` | Public client identifier in `artifacts/mobile/lib/revenueCat.ts` for `com.flexamarket.app`. Update it here when rotating. |

Only public SDK keys belong in the mobile app. The Android client ignores legacy shared and Android environment keys.

## Google Play app routing

| Play package | RevenueCat app ID | Products |
|---|---|---|
| `com.flexamarket.app` | `app29f5b3dabd` | Basic, Business, Professional and two Video Boost consumables |
| `com.flexa.market` | `app516a5c6a4b` | Existing purchases including legacy Standard and Premium |

Verify Play service credentials for each app. Configure Google developer notifications for the current package. Keep the legacy Android webhook active and route the new app's subscription events to the authenticated Android endpoint above. Test delivery with a license tester and confirm a successful server response and the correct seller plan.

For `video_boost`, map `video_boost_1day` to `com.flexamarket.mobile.boost.video.1day` and `video_boost_7day` to `com.flexamarket.mobile.boost.video.7day`. These consumables grant no repeating entitlement. The server verifies the exact transaction in RevenueCat using `REVENUECAT_SECRET_API_KEY` before granting a boost.

## Optional server config

| Env | Purpose |
|-----|---------|
| `NATIVE_PROFESSIONAL_MARKET_LIMIT` | Professional Market listing cap (default `100`) |
| `WEB_PROFESSIONAL_MARKET_LIMIT` | Same cap for web_v2 (also consulted) |

## Paid plan row (one per store product)

| Plan | Canonical plan ID | iOS product ID | Apple subscription group | Google Play subscription ID | Android base plan ID | RevenueCat entitlement ID(s) | Offering / package ID | USD target | Server-side rights |
|------|-------------------|----------------|--------------------------|------------------------------|----------------------|------------------------------|-----------------------|------------|--------------------|
| Free | `free` (legacy store: `basic`) | — none — | — | — | — | — | — | $0 | Market listings **3**; modules **no**; **proposed** catalog (legacy free was 4) |
| Basic | `native_basic` | `com.flexamarket.mobile.subscription.basic.monthly` **proposed** | Flexa Seller Subscriptions **proposed** (create one group for all three) | `flexa_basic_monthly` | `monthly` | `seller_basic` | `default` / `basic_monthly` | $5.00 | Market **15**; modules **no**; video **no** |
| Business | `native_business` | `com.flexamarket.mobile.subscription.business.monthly` **proposed** | same group **proposed** | `flexa_business_monthly` | `monthly` | `seller_business` | `default` / `business_monthly` | $7.99 | Market **3**; modules **yes** (Restaurant, Beauty, Wholesale, Services, Auto Parts); video **yes** |
| Professional | `native_professional` | `com.flexamarket.mobile.subscription.professional.monthly` **proposed** | same group **proposed** | `flexa_professional_monthly` | `monthly` | `seller_professional` | `default` / `professional_monthly` | $14.99 | Market **100** (env); modules **yes**; video **yes** |

## Legacy products (keep — verified existing)

| Plan label | Canonical plan ID | iOS product ID | Google Play ID | Status | Server rights |
|------------|-------------------|----------------|----------------|--------|---------------|
| Standard | `standard` | `com.flexamarket.subscription.standard.monthly` + `com.flexamarket.mobile.subscription.standard.monthly` **verified existing** | `flexa_standard_monthly` (+ `:monthly`) **verified existing** | keep | Unlimited Market + modules (legacy) |
| Premium | `premium` | `…premium.monthly` (+ mobile variant) **verified existing** | `flexa_premium_monthly` (+ `:monthly`) **verified existing** | keep | Unlimited Market + modules (legacy) |

## Notes for console work

1. Free has **no** store product.
2. For Play subscriptions, validate the signed-in Flexa user mapping, webhook authorization, app ID, store, environment and product ID. Ignore client entitlement claims.
3. Display **store localized price** in the app; USD above is the target only.
4. Stripe / `web_*` plans stay on web checkout; native must not open Stripe for these seller plans.
5. Prevent double billing: entitlement API returns `canPurchaseNative: false` when any verified paid sub is active.
