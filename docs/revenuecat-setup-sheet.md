# RevenueCat / App Store / Play Console setup sheet

**Status:** Code is ready for console configuration. Do **not** paste secret values into git or chat.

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
| `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` | Android app env / EAS |
| `EXPO_PUBLIC_REVENUECAT_API_KEY` | optional shared fallback |

These are **public** SDK keys. Server webhook auth vars above are **secrets**.

## Optional server config

| Env | Purpose |
|-----|---------|
| `NATIVE_PROFESSIONAL_MARKET_LIMIT` | Professional Market listing cap (default `100`) |
| `WEB_PROFESSIONAL_MARKET_LIMIT` | Same cap for web_v2 (also consulted) |

## Paid plan row (one per store product)

| Plan | Canonical plan ID | iOS product ID | Apple subscription group | Google Play subscription ID | Android base plan ID | RevenueCat entitlement ID(s) | Offering / package ID | USD target | Server-side rights |
|------|-------------------|----------------|--------------------------|------------------------------|----------------------|------------------------------|-----------------------|------------|--------------------|
| Free | `free` (legacy store: `basic`) | — none — | — | — | — | — | — | $0 | Market listings **3**; modules **no**; **proposed** catalog (legacy free was 4) |
| Basic | `native_basic` | `com.flexamarket.mobile.subscription.basic.monthly` **proposed** | Flexa Seller Subscriptions **proposed** (create one group for all three) | `flexa_basic_monthly` **proposed** | `monthly` **proposed** | `seller_basic` **proposed** | Offering `seller_plans` **proposed** / package `$rc_monthly` or `basic` **proposed** | $5.00 | Market **15**; modules **no**; video **no** |
| Business | `native_business` | `com.flexamarket.mobile.subscription.business.monthly` **proposed** | same group **proposed** | `flexa_business_monthly` **proposed** | `monthly` **proposed** | `seller_business` **proposed** (+ grant `seller_modules` **proposed**) | Offering `seller_plans` / package `business` **proposed** | $7.99 | Market **3**; modules **yes** (Restaurant, Beauty, Wholesale, Services, Auto Parts); video **yes** |
| Professional | `native_professional` | `com.flexamarket.mobile.subscription.professional.monthly` **proposed** | same group **proposed** | `flexa_professional_monthly` **proposed** | `monthly` **proposed** | `seller_professional` **proposed** (+ `seller_modules` **proposed**) | Offering `seller_plans` / package `professional` **proposed** | $14.99 | Market **100** (env); modules **yes**; video **yes** |

## Legacy products (keep — verified existing)

| Plan label | Canonical plan ID | iOS product ID | Google Play ID | Status | Server rights |
|------------|-------------------|----------------|----------------|--------|---------------|
| Standard | `standard` | `com.flexamarket.subscription.standard.monthly` + `com.flexamarket.mobile.subscription.standard.monthly` **verified existing** | `flexa_standard_monthly` (+ `:monthly`) **verified existing** | keep | Unlimited Market + modules (legacy) |
| Premium | `premium` | `…premium.monthly` (+ mobile variant) **verified existing** | `flexa_premium_monthly` (+ `:monthly`) **verified existing** | keep | Unlimited Market + modules (legacy) |

Android RevenueCat app id used in mapping: `app516a5c6a4b` **verified existing** in `androidSubscriptionMapping.ts`.

## Notes for console work

1. Free has **no** store product.
2. Server maps **product_id only** — never trust client plan id or entitlement claim alone.
3. Display **store localized price** in the app; USD above is the target only.
4. Stripe / `web_*` plans stay on web checkout; native must not open Stripe for these seller plans.
5. Prevent double billing: entitlement API returns `canPurchaseNative: false` when any verified paid sub is active.
