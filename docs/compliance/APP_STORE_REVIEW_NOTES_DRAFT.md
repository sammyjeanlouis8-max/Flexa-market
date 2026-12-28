# Flexa Market iOS 1.0.1

DRAFT for Sammy, December 22, 2026. Device behavior, store transactions and final privacy disclosures remain UNVERIFIED. Keep credentials in Sign-In Information only.

## Review notes

Use the account in Sign-In Information. Browsing and search are free. For seller tools, sign in and open My Account, then Subscription. Basic, Business and Professional renew monthly through Apple. Choose a plan to see the purchase sheet. Restore Purchases is on the subscription screen. Manage or cancel subscriptions in Apple Account settings.

For Video Boost, open My Listings and choose a listing you own. Tap Boost, select the video option, configure the campaign and continue to the purchase screen. Each boost is a one-time purchase for one day or seven days. In the test environment, a successful purchase confirms the receipt without showing the ad to buyers.

Physical orders and on-site services use a separate checkout with Stripe PaymentSheet. The iOS app does not offer loans or wallet transfers. Users can report content and block accounts. Account deletion is available in Settings.

[Privacy policy](https://flexamarket.com/privacy-policy) · [Apple Standard EULA](https://www.apple.com/legal/internet-services/itunes/dev/stdeula/)

## Internal checks before release

1. Use a dedicated non-staff demo seller with an eligible listing and a short approved video. Confirm sign-in, account terms, report, block and deletion using a separate disposable account. Verify the paths above on the actual release build on iPhone and in iPad compatibility mode.
2. For server verification, configure REVENUECAT_PROJECT_ID and a server-only REVENUECAT_V2_SECRET_API_KEY with purchase and product read access. Verify the V2 customer ID, store transaction ID, SKU, status and USD gross against a provider transaction. Legacy V1 requires an exact store transaction ID and an explicit sandbox flag. If either is missing the server must not grant a campaign. Reconcile iap_pending_price rows using provider records. The zero placeholder indicates an unknown gross and must be excluded from price averages. Never use an ad budget as revenue.
3. Set REVENUECAT_SANDBOX_USER_IDS to a comma-separated list of dedicated QA and App Review account IDs on the server. Empty means no sandbox subscription grants. Test accounts can use seller features, so keep real customer accounts off the list. Check access after a renewal, billing issue, cancellation, expiration and restoration. Verify the webhook delivery settings before relying on billing issue notifications. Audit any historic sandbox grants separately.
4. Use a fresh signed binary. Check permissions, voice recording, the absence of the music widget when disabled, deep links after a cold start, account switching, country filters, gallery playback and interrupted uploads. The release profile uses remote build numbers. Do not reuse the rejected build.
5. Test the three subscriptions and both Video Boost durations in Sandbox. Capture the actual localized price and purchase UI for each product. Interrupt one activation and retry without repurchasing. Confirm no wallet credit for store purchases. Verify production behavior separately without creating a live charge during QA.
6. Review addresses, location sharing, messaging, uploads, searches, advertising interactions, purchases, identity verification, diagnostic settings and any third-party AI sharing. Confirm purpose, linkage, consent and tracking with the final SDK configuration before publishing privacy responses. Recheck country availability, release timing and platform compatibility.
7. Replace the old demo link with a recording of the selected build. Confirm all five review screenshots are attached and associate the five products with the correct version. Keep the review response and submission pending until authorized.
