# Native seller subscriptions — store & RevenueCat checklist

Do **not** put API secrets in this file or in git. Configure consoles separately.

## Canonical Flexa plans

| Plan | Target USD | Market listings | Professional modules | Store product |
|------|------------|-----------------|----------------------|---------------|
| Free | $0 | 3 | No | none |
| Basic (`native_basic`) | $5.00 | 15 | No | yes |
| Business (`native_business`) | $7.99 | 3 | Yes (5 modules) | yes |
| Professional (`native_professional`) | $14.99 | 100 (env `NATIVE_PROFESSIONAL_MARKET_LIMIT`) | Yes | yes |

Legacy `basic` on the server means **Free**, never paid Basic. Legacy paid `standard` / `premium` / `vip` stay valid with unlimited Market + modules.

## App Store Connect (iOS)

Create auto-renewable monthly subscriptions (bundle `com.flexamarket.mobile`):

| Product ID | Reference name | Suggested price |
|------------|----------------|-----------------|
| `com.flexamarket.mobile.subscription.basic.monthly` | Flexa Seller Basic | $4.99–$5.99 USD tier |
| `com.flexamarket.mobile.subscription.business.monthly` | Flexa Seller Business | ~$7.99 |
| `com.flexamarket.mobile.subscription.professional.monthly` | Flexa Seller Professional | ~$14.99 |

Keep existing legacy products (`…standard.monthly`, `…premium.monthly`) mapped on the server.

## Google Play Console (Android)

Package `com.flexamarket.app`. Create subscriptions with base plan id `monthly`:

| Product ID | Base plan | Maps to |
|------------|-----------|---------|
| `flexa_basic_monthly` | `monthly` | `native_basic` |
| `flexa_business_monthly` | `monthly` | `native_business` |
| `flexa_professional_monthly` | `monthly` | `native_professional` |

Legacy: `flexa_standard_monthly`, `flexa_premium_monthly` (keep).

## RevenueCat

1. Link App Store + Play apps (existing Android app id used in mapping: `app516a5c6a4b`).
2. Add the three new products to an Offering (e.g. `seller_plans` or `current`).
3. Packages: map each store product to entitlements if used for client UI; **server ignores entitlement claims** and maps `product_id` only.
4. Webhooks:
   - iOS / shared: `POST /api/subscription/revenuecat/webhook` — Authorization header = `REVENUECAT_WEBHOOK_AUTH`
   - Android dedicated (existing): `POST /api/subscription/revenuecat/android/webhook` — `REVENUECAT_ANDROID_WEBHOOK_AUTH`
5. App User ID = Flexa numeric user id (string). Never email.
6. Mobile env (next binary): `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` (public SDK keys only).

## Server env

- `REVENUECAT_WEBHOOK_AUTH` / `REVENUECAT_ANDROID_WEBHOOK_AUTH` (secrets)
- Optional: `NATIVE_PROFESSIONAL_MARKET_LIMIT` (default 100)

## What still needs console / device access

- Creating the three products in ASC / Play
- Attaching products to a RevenueCat offering
- Sandbox purchase on a device build that includes `react-native-purchases`
- Confirming localized price strings from the store (never hardcode USD as the button price when store returns another)
