# Flexa Market store privacy disclosures

**Updated:** 2026-12-19 (America/New_York)  
**Privacy policy:** https://flexamarket.com/privacy-policy  
**Account deletion:** https://flexamarket.com/delete-account  
**Status:** Prepared from repository behavior. Not submitted to Google Play or App Store Connect.

These answers are for the owner to enter in the consoles. They are not a completed console submission.

## Applications

| Store | Identifier | Public listing checked 2026-12-19 |
|---|---|---|
| Google Play legacy | `com.flexa.market` | Public. Data safety currently says "No data collected" and "No data shared with third parties". Those public answers are inaccurate. |
| Google Play current | `com.flexamarket.app` | Public listing URL returned 404. An unpublished Play Console record may still exist. Not verified from here. |
| Apple | App Store ID `6754947270`, bundle `com.flexamarket.mobile` | Public lookup `resultCount: 0`. Console labels not verified. |

Use the same data inventory for the current Android package and the iOS app. Do not copy the legacy Play answers.

## Google Play Data Safety

Data is collected. Data is encrypted in transit over HTTPS. Users can request deletion in the app and at https://flexamarket.com/delete-account.

Google treats transfer to a service provider processing data on the developer's behalf as collection, and not as "sharing", when the provider is limited to that processing. Stripe, Twilio, DigitalOcean, Wasabi, Cloudinary, Expo, Resend, Google Gemini, RevenueCat, Apple, and Google Play Billing are declared here as service providers. Wasabi stores new uploads. Cloudinary still serves some older listing and video URLs. Confirm each processor contract before submitting. Do not declare "No data shared" until that service-provider review is done. The current public legacy listing's "No data shared" answer is still wrong if any non-provider disclosure exists, and it is already wrong because collection is declared as none.

| Play data type | Collected | Required | Purpose | Linked to user |
|---|---|---|---|---|
| Name | Yes | Required for account | Account management | Yes |
| Email address | Yes | Required for email account | Account management, communications | Yes |
| Phone number | Yes | Required for phone account / OTP | Account management, fraud prevention | Yes |
| User IDs | Yes | Required after sign-in | Account management | Yes |
| Address | Yes | Optional, required for delivery checkout | App functionality | Yes |
| Approximate location | Yes | Optional | App functionality, analytics | Yes when signed in |
| Precise location | Yes, only if permission granted | Optional | Nearby listings | Yes when signed in |
| Photos and videos | Yes | Optional until the user uploads | Listings, chat, verification | Yes |
| Voice or sound recordings | Yes, chat voice notes | Optional | App functionality | Yes |
| Messages | Yes | Optional until the user sends | App functionality, safety | Yes |
| Purchase history | Yes | Required to complete an order | App functionality, fraud prevention | Yes |
| Payment info | Card data stays with Stripe / Apple / Google. Flexa stores payment status, not full card numbers | Required to pay | App functionality | Yes |
| Other financial info | Seller payout status | Optional until seller payout | App functionality | Yes |
| Contacts | No | | | |
| Calendar | No calendar permission in `app.json` | | | |
| Health | No | | | |
| Installed apps | No | | | |
| Device or other IDs | Push token, device id | Optional until notifications are allowed | App functionality | Yes |
| App interactions | Yes | Automatic while using the service | Analytics, app functionality | Yes when signed in |
| Crash logs / diagnostics | Not verified in a store binary | | | |
| Files and docs | Identity documents when verification is requested | Optional until verification | Account management, fraud prevention | Yes |

Account deletion deletes or anonymizes the profile. Transaction and anti-fraud records may be retained for up to 7 years.

## Apple App Privacy

Privacy Policy URL: https://flexamarket.com/privacy-policy

Tracking: the app config has no App Tracking Transparency prompt and no `NSUserTrackingUsageDescription`. RevenueCat is configured with the Flexa user id only. A compiled store binary was not inspected in this pass, so Tracking = No is the code-level finding, not a binary audit.

Data linked to the user:

- Contact Info: name, email, phone, physical address
- Location: precise location if allowed, coarse/approximate location
- User Content: photos, videos, messages, voice notes, customer support
- Identifiers: user ID, device/push token
- Purchases: purchase history
- Financial Info: payment status and payout status. Full card numbers are not stored by Flexa
- Usage Data: product interaction, search, listing views
- Sensitive Info: government ID and selfie when verification is requested
- Diagnostics: not verified in a store binary

Data not linked to the user:

- Anonymous visit counts use an opaque visitor key. A signed-in visit can be associated with the user id.

Not collected, based on current app config:

- Contacts, browsing history outside the app, health, fitness
- Advertising data for third-party ads

## Manual console actions

1. Replace the legacy Play Data safety answers. Do not leave "No data collected".
2. If `com.flexamarket.app` has an unpublished Play record, complete Data safety there before publishing.
3. Complete App Store Connect privacy labels for ID `6754947270`.
4. Keep the privacy policy URL on both stores.
5. Provide a reviewer demo account.
6. Submit a new binary only after those console answers match this inventory.
