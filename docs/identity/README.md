# Personal delivery and shared identity

**Draft, blocked for production.** No live identity vendor, real identity data, paid verification, production migration, OTA, deployment, or store submission was used. Music remains disabled. The scope is the Flexa Market monorepo, including its built-in modules and Expo app. External Wholesale deployment and any independently maintained Swift client remain unverified.

## Evidence

Local Chromium screenshots from the compiled web application running against the authentication and KYC routers with a disposable PostgreSQL account. Manual upload UI was enabled for the screenshot. No document or provider result was submitted. The admin database contained no verification requests.

[Mobile web](identity-mobile.png) · [Desktop admin](identity-admin.png)

## Migration and compatibility

Use the existing startup migration runner. After users.kyc_columns_v1, users.identity_controls_v2 adds nullable expiry, back image key, unique provider session, result, consent time, decision mode and representative_for, plus personal_delivery_suspended defaulting to false. The representative reference is cleared on account deletion. users.identity_history_v2 adds the event ledger. users.identity_history_index_v2 indexes subject and descending event ID. No identity database or replacement user table is needed. Existing orders and listing records are left in place.

The user status field retains its legacy strings. GET /api/kyc/status adds identityStatus with the eight canonical states and identityEligible, identitySource, suspended, representativeFor, country, hosted, manual and history. Eligibility uses the shared Market, seller profile, Restaurant, Beauty and Services lookup. A negative central status blocks reuse even when a local module has a copied approval. Pending Market KYC also blocks reuse until resolved. Historical module approvals lack consistent expiry and assurance metadata. Investigate provenance, establish migration rules for legacy evidence, and audit remaining local status consumers before enabling this globally.

## API changes

All routes below use the /api prefix.

| Route | Change |
|---|---|
| POST /kyc/session | Requires authentication, explicit consent and matching profile country. Creates a single resumable hosted attempt under a row lock. |
| POST /kyc/provider-event | Signed final JSON result. Checks the current session, account country and state. A matching transition, event and notification commit together. |
| POST /kyc/submit | Manual multipart submission with consent, country, docType, document, selfie and back except for passports. Only enabled for configured manual countries with private storage. Old clients lack required fields. |
| POST /kyc/appeal | Reopens a rejected application once per submission. |
| PUT /kyc/representative | A verified representative authorizes one merchant by merchantId. Null removes the authorization. |
| GET /admin/kyc | Metadata, current status counts, submitted accounts and assigned couriers. Filters include q, country, module, status, date, sort and page. Module means merchant affiliation. |
| GET /admin/kyc/:userId/history | Super Admin event history and current eligible source. |
| GET /admin/kyc/:userId/documents | MFA and Super Admin required. Audited, short-lived previews of pending manual evidence. |
| PATCH /admin/kyc/:userId/decide | MFA, Super Admin, no self-review. Approve requires audited access and future expiry. Reject, request, suspend, restore and revoke require reasons. Legacy user verify and unverify shortcuts no longer write decisions. |
| Listings, Stripe and wallet checkout | Checks personal delivery against the seller. Multi-item wallet cart uses individual checkout for personal delivery. |
| POST /delivery/:id/seller-accept and /delivery/:id/reassign | Optional representativeId, prior consent, independent eligibility. Reassignment checks the existing assignment and status and rotates the PIN. |
| Seller shipment, status and PIN routes | Record or recheck the courier. The legacy seller deliver shortcut is restricted. Buyer PIN confirmation provides attended proof. |

## Provider and privacy controls

This is a proposed interface for the existing Restaurant provider configuration. No compatible provider was found in the repository. Do not point it at a vendor without validating the full protocol, including retries, revocation, user binding and the vendor's assurance definitions. Do not enable production collection until the country-specific legal, storage and risk reviews below are complete.

* RESTAURANT_IDV_PROVIDER_URL must be an approved HTTPS gateway. POST sessions receives a bearer IDV_PROVIDER_TOKEN, session UUID as Idempotency-Key, and JSON fields session, country, requireLiveSelfie, requireDocumentIntegrity. Its response url must match IDV_CAPTURE_ORIGIN. The vendor must support resuming the same session without replaying evidence.
* Require IDV_APPROVED_COUNTRIES as a pipe-separated allowlist of profile country names. Use a separate random IDV_WEBHOOK_SECRET of at least 32 characters. The gateway signs the Unix seconds in x-idv-time, a dot, and the raw JSON bytes with HMAC-SHA256. Send lowercase hex in x-idv-signature within five minutes. The event must include final=true, session and country. Only the first matching final event changes an in-progress account.
* Auto-approval additionally requires approved decision, explicit authentic, intact, complete, live and faceMatch checks, fraudDetected=false, future expiresAt as UTC ISO with milliseconds and a numeric confidence at least IDV_MIN_CONFIDENCE on a 0–1 scale. Missing threshold disables automatic approval. No threshold was calibrated here. Human review is required for other final results. No general-purpose AI or timer decides identity.
* IDV_MANUAL_COUNTRIES is separate. Manual review requires private Wasabi configuration and WASABI_PUBLIC=false. The upload path requests AES256 server-side encryption and validates size, MIME, signature and dimensions. A manual selfie has no automated liveness guarantee. No unattended proof capture is added.
* No service was purchased. Actual gateway charges are unknown. [Stripe Identity](https://stripe.com/identity) listed USD 1.50 per completed document and selfie verification when checked. This is a comparison only. Stripe Identity was not selected or connected. Obtain provider, pricing and risk approval before spending.

## Security review and remaining release work

1. Validate provider sandbox and live contracts. Hosted review needs authorized vendor evidence access and a manual approval path. At present reviewers can request information or reject a hosted case, but cannot approve it from the Flexa manual document viewer. Provide accessible alternatives, per-country document and residency rules, signed provider revocation handling and appeal support for revocations.
2. Validate actual bucket policy, encryption at rest for databases and backups, TLS, key rotation, least privilege, CDN and telemetry exclusions. Signed links expire after 90 seconds. Audit records track preview issuance, not each subsequent fetch. Verify older storage key formats and inventory prior public links before rollout. Add full image decoding and sanitization, orphan cleanup, per-country deletion deadlines and deletion workflows for previous submissions, logs and vendor copies. The database currently cascades history on account deletion. Obtain legal approval for consent language, retention, legal holds and biometric processing.
3. Review suspended couriers across every legacy dispatch, tracking, payout and return path. Validate concurrent revocation during confirmation, assignment notifications, reconciliation after partial payment failures, customer address access and preservation of historical orders. Test direct representative selection during listing setup, customer pickup parity, country selection beyond profile country, offline recovery for manual captures and accessibility on real devices. Some copy and notification strings still require translation.
4. Current admin counters describe current Market applications and assignments. A historical request total spanning all modules, module-specific assurance levels, activity metadata and scoped reviewer delegation require additional integration. The review page restricts sensitive operations to enrolled Super Admins. Verify MFA enrollment, scoped access, logging and fallback procedures on staging.
5. Validate mobile compatibility before any release. No new native dependency or permission was added. Signed platform builds, physical camera/liveness, tablet layouts, real storage, notification delivery, OTA eligibility, and store declarations remain unchecked.

## Store review

[Apple review guidelines](https://developer.apple.com/app-store/review/guidelines/) sections 2.5.14 and 5.1 cover recording consent, indication, privacy policies, purpose strings, minimization, withdrawal and deletion. Review third-party handling and disclose linked photos and sensitive biometric data under [App privacy details](https://developer.apple.com/app-store/app-privacy-details/). [Android runtime permissions](https://developer.android.com/training/permissions/requesting) call for contextual requests and handling denial. [Google Play Data safety guidance](https://developer.android.com/privacy-and-security/declare-data-use) covers user data collected or shared by the app and SDKs. Validate camera disclosures, photo picker behavior, privacy policy, security, retention and deletion against actual vendor flows. Google Play Help returned HTTP 429 for the [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311). Recheck current Play policy and both store consoles before release. This review does not establish legal or store compliance.

## Rollback

Freeze new personal assignments and identity submissions at the API edge. Stop creating provider sessions, reconcile outstanding callbacks and open orders, and retain suspension and revocation enforcement. Keep customer pickup and external shipping available. Revert the PR on an isolated branch, review the old document access and delivery endpoints before allowing traffic, and deploy compatible web, API and mobile versions together. Preserve the additive columns, history and private objects for reconciliation. Do not drop evidence, reset revocations or change existing orders as a rollback step. Restore from an encrypted snapshot only under an approved incident procedure.

## Executed checks

| Check | Result |
|---|---|
| Shared TypeScript build and API, web, mobile TypeScript checks | Passed |
| Temporary ESLint 9 configuration with TypeScript parser, nine correctness rules on 32 changed source files | 0 errors, 13 unused disable warnings. No project lint script was available. |
| Drizzle schema and startup DDL on isolated local PostgreSQL 19 beta | The existing KYC columns and three new migration entries executed twice. No production data or full upgrade rollback was tested. |
| Focused API, identity, delivery and security tests | 117 passed across 13 files |
| Full API Vitest run with FLEXA_IDENTITY_TEST_DB=1 | 2,210 passed, 11 failed, 6 skipped. 296 files passed, 8 failed. |
| Mobile preflight | Passed 55 files |
| API esbuild and marketplace Vite production builds | Passed with Vite source map and chunk size warnings |
| Expo offline export for iOS and Android | Both Hermes bundles exported. Expo warned of missing ios.appleTeamId. No signed builds. |

The HTTP integration tests use a disposable database, mock outgoing pushes and a hosted session URL, and exercise listing creation, direct activation denial, wallet purchases by an unverified customer, seller profile reuse, negative states, reviewer isolation, representative consent, revocation, PIN rotation, interrupted sessions, signed inconclusive callbacks and replay. The provider policy unit test uses synthetic inputs. No biometric verification was performed. The isolated schema rejected a noncritical listing moderation notification with a null actor ID, while purchase and publication checks succeeded.

The eight failing files were authSendOtpEmailOnly (Vitest found no suite), beautyProduction.hardening, globalOgShare, homeMix, homePromoRotation, musicPersonalizedRouteOrder, promoVideoContact and videoIngestion. Investigate native source assertions, link formats, recommendation ratios and upload HTTP 500 responses before release. These failures have not been independently baselined.

## Changed files

- artifacts/api-server/src/lib/identityProvider.ts
- artifacts/api-server/src/lib/migrations.ts
- artifacts/api-server/src/lib/personalDelivery.ts
- artifacts/api-server/src/lib/servicesSafety.ts
- artifacts/api-server/src/lib/userIdentityEligibility.ts
- artifacts/api-server/src/lib/wasabi.ts
- artifacts/api-server/src/lib/wholesaleWarehouseVerification.ts
- artifacts/api-server/src/routes/admin.ts
- artifacts/api-server/src/routes/delivery.ts
- artifacts/api-server/src/routes/jobs.ts
- artifacts/api-server/src/routes/kyc.ts
- artifacts/api-server/src/routes/listings.ts
- artifacts/api-server/src/routes/restaurants.ts
- artifacts/api-server/src/routes/sellerVerification.ts
- artifacts/api-server/src/routes/storage.ts
- artifacts/api-server/src/routes/stripeCheckout.ts
- artifacts/api-server/src/routes/transactions.ts
- artifacts/api-server/src/tests/personalIdentity.integration.test.ts
- artifacts/api-server/src/tests/personalIdentity.test.ts
- artifacts/marketplace/src/App.tsx
- artifacts/marketplace/src/components/admin/adminSections.ts
- artifacts/marketplace/src/pages/Admin.tsx
- artifacts/marketplace/src/pages/DeliveryTracking.tsx
- artifacts/marketplace/src/pages/IdentityReview.tsx
- artifacts/marketplace/src/pages/KYCVerification.tsx
- artifacts/marketplace/src/pages/OrderDetail.tsx
- artifacts/marketplace/src/pages/Sell.tsx
- artifacts/mobile/app/delivery-tracking.tsx
- artifacts/mobile/app/kyc.tsx
- artifacts/mobile/components/seller/ListingEditor.tsx
- artifacts/mobile/lib/kycApi.ts
- docs/identity/README.md
- docs/identity/identity-admin.png
- docs/identity/identity-mobile.png
- lib/identityCopy.ts
