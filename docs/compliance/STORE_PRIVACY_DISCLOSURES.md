# Flexa Market — store privacy disclosure working inventory

Updated 2026-12-30 (America/New_York). Source reviewed: main `f23b21dc3119ef6684a133e20a0969f2b8681467`. Target iOS 1.0.1, bundle `com.flexamarket.mobile`, App Store ID 6754947270, TestFlight build 147 (owner-reported; binary not inspected). Android `com.flexamarket.app` Data Safety is a separate pending review.

**Status: DRAFT / NOT SUBMITTED / NOT RELEASE APPROVAL.** This inventory supersedes the older proposed provider-only text in #804, not the actual console answers. Do not copy unverified entries as final declarations.

- Public privacy URL: https://flexamarket.com/privacy-policy
- Privacy choices / deletion URL: https://flexamarket.com/delete-account
- Apple references: https://developer.apple.com/app-store/app-privacy-details/ and https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/

## Current source evidence

- `artifacts/marketplace/src/pages/PrivacyPolicy.tsx` and `artifacts/mobile/constants/legalContent.ts` already describe DigitalOcean, Wasabi, legacy Cloudinary media, Stripe, Resend, Twilio where enabled, Expo notifications, Google Gemini, Apple/Google store purchases, RevenueCat, and Sentry when enabled. Both cover communication, delivery/location, verification and account information. Do not revert these newer disclosures by merging the old policy patch.
- `artifacts/mobile/lib/crashReporting.ts` conditionally initializes Sentry using a configured DSN and available module. It disables default PII, removes authentication headers/request data/cookies, and can associate a numeric account ID. This does not prove diagnostics are off, anonymous, or free of all sensitive context in build 147.
- `artifacts/mobile/app.json` includes required-reason API privacy manifest configuration. Source configuration is not a verification of the signed binary or its third-party SDK manifests.
- `artifacts/mobile/app/settings/privacy.tsx` exposes privacy/legal and account deletion routes. Verify actual authenticated and reviewer-accessible flows on build 147.
- The older compliance checklist and review notes contain historical feature statements; use actual release flags and reviewed build, including current Video Boost and subscription status. TV and Music must stay disabled.

## Provisional Apple App Privacy inventory

Apple asks for data collected by the app and integrated third-party partners, the actual uses and linkage, including collection in embedded web flows. Optional permission alone does not make collection exempt. The following is a working list, not final selections. For linked collection below, verify guest and signed-in variants, data storage/retention, third-party handling and exact purposes before entry.

| Apple category | Code/policy evidence | Likely purpose; verification required |
|---|---|---|
| Contact Info: Name, Email Address, Phone Number, Physical Address | Account, contact details, delivery addresses | App functionality / account, fulfillment, fraud prevention; linked |
| Location: Coarse / Precise | Country, IP-derived area, opt-in GPS, live location sharing | Functionality; personalization/analytics where used; linked when stored with account |
| User Content: Emails or Text Messages | Buyer/seller and support chat | App functionality / safety; linked |
| User Content: Photos or Videos, Audio Data | Listing and profile media, chat uploads and voice notes, ID and selfie photos | Functionality / safety; linked; check upload and AI processing |
| User Content: Customer Support, Other User Content | Support conversations, listings, reviews and identity documents | App functionality; linked; confirm additional categories |
| Sensitive Info / Other Data Types | Government ID and selfie verification, birth date | Confirm exact stored fields and whether biometric information is collected or derived; classify against Apple's current definitions; linked |
| Identifiers: User ID, Device ID | Account ID, device IDs and push token | App functionality / security; linked or linkable |
| Purchases: Purchase History | Orders, payment status, Video Boost transaction/product IDs, subscriptions where enabled | App functionality and reconciliation; linked |
| Financial Info: Payment Info / Other Financial Info | Stripe checkout and seller payout records; Apple/Google purchase handling | Inspect actual PaymentSheet and server/provider storage, accessible bank/card fields, and provider use; do not claim exemption merely because Flexa never stores full raw card numbers |
| Search History | Search activity and recommendations | Functionality, personalization, analytics where used; linked when account-associated |
| Usage Data: Product Interaction | Viewing, clicks, favorites, search interaction, listing and Boost impressions | Analytics, personalization, functionality; linked when account/device-associated |
| Usage Data: Advertising Data | Promoted content impressions and clicks | Verify exact data/purpose for merchant-sponsored Boosts, and whether applicable advertising/marketing categories must be selected; determine linkage |
| Diagnostics: Crash Data / Other Diagnostic Data / Performance Data | Conditional Sentry source, possible account ID | Functionality; verify binary SDK, configuration and collected event fields; linked when account ID present |

Do not declare data unlinked simply because a numeric or pseudonymous identifier is used. Verify browsing history outside app, contacts, health, fitness, credit info, other data types, and all embedded web features against the actual release; do not select "not collected" without evidence.

## Tracking and third-party review

The current policy states no cross-app advertising tracking, and source config does not establish ATT usage. Verify actual production/TestFlight SDKs, server integrations, promoted-content targeting and partner contracts/config before answering Tracking. A policy statement or absence of an ATT prompt alone is not proof. Review each processor's actual data and purposes: hosting/database, media, payments/store receipts, email and SMS, push delivery, AI features and moderation, and diagnostics. Confirm what is collected rather than only transmitted or processed on-device. Check IP address purposes, data handling by embedded web content and any provider analytics. No secret values are needed for this review.

## Release checklist (manual, pending)

- [ ] Open App Store Connect for the correct app and selected build, read the current App Privacy answers and compare each collected type, purpose, linkage and tracking answer against verified actual behavior.
- [ ] Confirm the live public privacy URL, deletion URL and in-app privacy/deletion paths with the selected signed binary.
- [ ] Inspect build 147's bundled dependencies/SDK privacy manifests, enabled diagnostics, camera/photo/mic/location permission copy and actual behavior; verify installed configuration and no unwanted tracking/TV/Music.
- [ ] Confirm Sentry event fields, AI data sharing (including text/images/verification), payment and payout data, RevenueCat purchase and restoration data, push/device identifiers, ads/Boost and retention. Verify relevant partner contracts and whether consent/disclosure steps are required by the actual integration.
- [ ] Resolve any discrepancies before publishing revised privacy answers. Record the exact build and evidence, not credentials or customer personal data.
- [ ] Confirm reviewer demo account, actual payment paths and review notes, and that current release gate/manual device checks are satisfied. Do not submit without explicit release authorization.
- [ ] Separately update Google Play's current package Data Safety responses after Android binary/provider review. Do not copy legacy package answers or publish Android early.

The app's privacy responses remain unverified in the actual console as of this source review.
