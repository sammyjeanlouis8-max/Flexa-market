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

Package `com.flexamarket.app`. Subscriptions use base plan ID `monthly`:

| Product ID | Base plan | Maps to |
|------------|-----------|---------|
| `flexa_basic_monthly` | `monthly` | `native_basic` |
| `flexa_business_monthly` | `monthly` | `native_business` |
| `flexa_professional_monthly` | `monthly` | `native_professional` |

Keep `flexa_standard_monthly` and `flexa_premium_monthly` on the legacy package.

## RevenueCat

1. Use `app29f5b3dabd` for `com.flexamarket.app`. Keep `app516a5c6a4b` for `com.flexa.market`.
2. Use the three monthly packages in the `default` offering. See [product IDs](revenuecat-setup-sheet.md).
3. Attach each monthly product to its seller entitlement. The server validates the Play app and product independently.
4. Webhooks:
   - iOS / shared: `POST /api/subscription/revenuecat/webhook` — Authorization header = `REVENUECAT_WEBHOOK_AUTH`
   - Android dedicated (existing): `POST /api/subscription/revenuecat/android/webhook` — `REVENUECAT_ANDROID_WEBHOOK_AUTH`
5. App User ID = Flexa numeric user id (string). Never email.
6. Verify the Android public SDK key in `artifacts/mobile/lib/revenueCat.ts` matches the current package. iOS can use `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY`.

## Server env

- `REVENUECAT_WEBHOOK_AUTH` / `REVENUECAT_ANDROID_WEBHOOK_AUTH` (secrets)
- Optional: `NATIVE_PROFESSIONAL_MARKET_LIMIT` (default 100)

## What still needs console / device access

- Confirm Play credentials, notification delivery and webhook app filters for both Android apps.
- Verify the current Play app reports all five store products correctly in RevenueCat.
- Sandbox purchase on a device build that includes `react-native-purchases`
- Confirming localized price strings from the store (never hardcode USD as the button price when store returns another)
