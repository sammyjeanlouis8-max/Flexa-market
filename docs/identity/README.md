# Personal delivery and shared identity

**Draft, blocked for production.** No live identity vendor, real identity data, paid verification, production migration, OTA, deployment, or store submission was used. Music remains disabled. The scope is the Flexa Market monorepo, including its built-in modules and Expo app. External Wholesale deployment and any independently maintained Swift client remain unverified.

## Remediation on PR #820

The branch includes main at a3baf3418e70a50d7ef4696bbd478a06f8c121b4. Do not merge while push to main runs DigitalOcean deployment in .github/workflows/deploy.yml or triggers preview OTA for mobile changes in .github/workflows/eas-update-preview.yml. Neither workflow was modified. No EAS build or store submission was requested.

* Restored the default 70/20/10 home mix while retaining the explicit paginated 50/20/30 mix, direct promo watch links, canonical listing share URLs, and video poster fallback by media source. Removed silent Haiti selection during Beauty onboarding.
* Ran OTP assertions under Vitest. Video tests now exercise the actual role helper, a subscribed uploader, and a ten-second HEVC input meeting the nine-second minimum. Added free-plan and subminimum-duration rejection cases. Original assertions remain. System moderation messages use the existing notification account when the actor is absent. PostgreSQL fixtures clean up the resulting conversations.
* Corrected the profile alias, wholesale layout and desktop media caps. Added an official Restaurant fallback to keep ten banners with Music disabled. Fixed invalid shipping quote fallback, effect dependencies and obsolete lint directives.
* Updated identity eligibility to consider the most recent Restaurant review, central expiry, country changes and bans. Personal couriers must match the delivery country. The reassignment, acceptance, arrival and seller PIN routes lock and recheck the courier account before writing. Removed buyer PINs from status update responses.
* Added four-language consent notice links, upload progress, retry and evidence deletion actions, representative controls and reviewer labels. The document choice is saved on the server. Unsaved images and consent are deliberately excluded from persistent client storage. Hosted sessions resume using the original session. Restarting a manual capture before submission still requires reselecting images.

## Evidence

Local Chromium screenshots from the compiled web application running against the authentication and KYC routers with a disposable PostgreSQL account. Manual upload UI was enabled for the screenshot. No document or provider result was submitted. The admin queue has no pending applications. The expired count is from the disposable regression database.

[Mobile web](identity-mobile.png) · [Desktop admin](identity-admin.png)

## Migration and compatibility

Use the existing startup migration runner. After users.kyc_columns_v1, users.identity_controls_v2 adds nullable expiry, back image key, unique provider session, result, consent time, decision mode and representative_for, plus personal_delivery_suspended defaulting to false. The representative reference is cleared on account deletion. users.identity_history_v2 adds the event ledger. users.identity_history_index_v2 indexes subject and descending event ID. No identity database or replacement user table is needed. Existing orders and listing records are left in place.

Four additional idempotent steps in identityMigrations add nullable kyc_policy_version, kyc_country, kyc_draft_type and kyc_delete_after, the identity_evidence cleanup ledger and fingerprint and expiry indexes. The ledger stores an opaque object key, nullable subject, keyed fingerprint and deletion deadline. It cannot grant identity eligibility. The cleanup job detaches expired evidence and changes stale open reviews to additional information required. Every five minutes it deletes up to 100 due or orphaned objects using row locks, retaining failed deletions for retry. Legacy evidence requires a separate inventory and approved retention schedule.

The user status field retains its legacy strings. GET /api/kyc/status adds identityStatus with the eight canonical states and identityEligible, identitySource, suspended, representativeFor, country, hosted, manual and history. Eligibility uses the shared Market, seller profile, Restaurant, Beauty and Services lookup. A negative central status blocks reuse even when a local module has a copied approval. Pending Market KYC also blocks reuse until resolved. Historical module approvals lack consistent expiry and assurance metadata. Investigate provenance, establish migration rules for legacy evidence, and audit remaining local status consumers before enabling this globally.

## API changes

All routes below use the /api prefix.

| Route | Change |
|---|---|
| PUT /kyc/draft | Save a supported document type for the authenticated user. |
| DELETE /kyc/evidence | Detach evidence and schedule all retained objects for deletion. Cancels open attempts. Does not erase audit events or revoke a completed verification. |
| POST /kyc/session | Requires authentication, explicit consent and matching profile country. Creates a single resumable hosted attempt under a row lock. |
| POST /kyc/provider-event | Signed final JSON result. Checks the current session, account country and state. A matching transition, event and notification commit together. |
| POST /kyc/submit | Manual multipart submission with consent, country, docType, document, selfie and back except for passports. Only enabled for configured manual countries with private storage. Old clients lack required fields. |
| POST /kyc/appeal | Reopens a rejected application once per submission. |
| PUT /kyc/representative | A verified representative authorizes one merchant by merchantId. Null removes the authorization. |
| GET /admin/kyc | Metadata, current status counts, submitted accounts and assigned couriers. Filters include q, country, module, status, date, sort and page. Module means merchant affiliation. |
| GET /admin/kyc/:userId/history | Authorized reviewer event history and current eligible source. |
| GET /admin/kyc/:userId/documents | Enrolled reviewer with MFA required. Audited, short-lived previews of pending manual evidence. |
| PATCH /admin/kyc/:userId/decide | Reviewer MFA, reason for every decision, matching submittedAt for pending cases, no self-review. Approve requires audited access and future expiry. Reject, request, suspend, restore and revoke require reasons. Legacy user verify and unverify shortcuts no longer write decisions. |
| Listings, Stripe and wallet checkout | Checks personal delivery against the seller. Multi-item wallet cart uses individual checkout for personal delivery. |
| POST /delivery/:id/seller-accept and /delivery/:id/reassign | Optional representativeId, prior consent, independent eligibility. Reassignment checks the existing assignment and status and rotates the PIN. |
| Seller shipment, status and PIN routes | Record or recheck the courier. The legacy seller deliver shortcut is restricted. Buyer PIN confirmation provides attended proof. |

## Provider and privacy controls

This is a proposed interface for the existing Restaurant provider configuration. No compatible provider was found in the repository. Do not point it at a vendor without validating the full protocol, including retries, revocation, user binding and the vendor's assurance definitions. Do not enable production collection until the country-specific legal, storage and risk reviews below are complete.

* IDV_HOSTED_ENABLED and IDV_AUTOMATION_ENABLED are off by default. The validated provider registry is empty. Environment variables alone cannot authorize live capture or automatic approval. The session protocol can currently be exercised in tests only. IDV_DELEGATION_ENABLED must be explicitly enabled for representatives. Turning it off blocks their eligibility and requires safe reassignment.
* IDV_COUNTRY_POLICIES is a JSON object keyed by exact profile country with version, HTTPS noticeUrl, and integer retentionDays. No default policy. The client must return the version with consent. Legal review must set and approve each value. Set IDV_MANUAL_COUNTRIES only for reviewed jurisdictions, with a dedicated high-entropy IDV_EVIDENCE_SECRET of at least 32 characters. Keep this key stable while fingerprints are in use.
* IDV_REVIEWER_IDS is a comma-separated allowlist for unscoped administrators. Super Admins retain reviewer access. Live role, scope, ban and suspension checks precede access. Preview and mutation additionally require enrolled MFA. Support and Finance are excluded. No customer or seller status response includes image keys.
* RESTAURANT_IDV_PROVIDER_URL must be an approved HTTPS gateway. POST sessions receives a bearer IDV_PROVIDER_TOKEN, session UUID as Idempotency-Key, and JSON fields session, country, requireLiveSelfie, requireDocumentIntegrity. Its response url must match IDV_CAPTURE_ORIGIN. The vendor must support resuming the same session without replaying evidence.
* Require IDV_APPROVED_COUNTRIES as a pipe-separated allowlist of profile country names. Use a separate random IDV_WEBHOOK_SECRET of at least 32 characters. The gateway signs the Unix seconds in x-idv-time, a dot, and the raw JSON bytes with HMAC-SHA256. Send lowercase hex in x-idv-signature within five minutes. The event must include final=true, session and country. Only the first matching final event changes an in-progress account.
* Auto-approval additionally requires approved decision, explicit authentic, intact, complete, live and faceMatch checks, fraudDetected=false, future expiresAt as UTC ISO with milliseconds and a numeric confidence at least IDV_MIN_CONFIDENCE on a 0–1 scale. Missing threshold disables automatic approval. No threshold was calibrated here. Human review is required for other final results. No general-purpose AI or timer decides identity.
* IDV_MANUAL_COUNTRIES is separate. Manual review requires private Wasabi configuration and WASABI_PUBLIC=false. The upload path requests AES256 server-side encryption and validates size, MIME, signature and dimensions. FFmpeg decodes and re-encodes one frame in memory without metadata. HMAC fingerprints and database locks block duplicate normalized images across accounts during retention. Altered images and forged IDs still require specialist fraud review. A manual selfie has no automated liveness guarantee. No unattended proof capture is added.
* No service was purchased. Actual gateway charges are unknown. [Stripe Identity](https://stripe.com/identity) listed USD 1.50 per completed document and selfie verification when checked. This is a comparison only. Stripe Identity was not selected or connected. Obtain provider, pricing and risk approval before spending.

## Security review and remaining release work

1. Validate provider sandbox and live contracts. Hosted review needs authorized vendor evidence access and a manual approval path. At present reviewers can request information or reject a hosted case, but cannot approve it from the Flexa manual document viewer. Provide accessible alternatives, per-country document and residency rules, signed provider revocation handling and appeal support for revocations.
2. Validate actual bucket policy, encryption at rest for databases and backups, TLS, key rotation, least privilege, CDN and telemetry exclusions. Signed links expire after 90 seconds. Audit records track preview issuance, not each subsequent fetch. Verify older storage key formats and inventory prior public links before rollout. Reconcile historical uploads, interrupted writes, object versions, logs and vendor copies. Verify deletion and retry throughput on live storage. The existing administrative TOTP implementation stores the enrollment secret without application-level encryption despite the column name. Verify database encryption and migrate these secrets to managed encryption before release. The database currently cascades history on account deletion. Obtain legal approval for consent language, retention, legal holds and biometric processing.
3. Review suspended couriers across every legacy dispatch, tracking, payout and return path. Validate concurrent revocation during confirmation, assignment notifications, reconciliation after partial payment failures, customer address access and preservation of historical orders. Test direct representative selection during listing setup, customer pickup parity, country selection beyond profile country, offline recovery for manual captures and accessibility on real devices. Some copy and notification strings still require translation.
4. Current admin counters describe current Market applications and assignments. A historical request total spanning all modules, module-specific assurance levels, activity metadata and scoped reviewer delegation require additional integration. The review page restricts sensitive operations to enrolled reviewers. Verify MFA enrollment, scoped access, logging and fallback procedures on staging.
5. Validate mobile compatibility before any release. No new native dependency or permission was added. Signed platform builds, physical camera/liveness, tablet layouts, real storage, notification delivery, OTA eligibility, and store declarations remain unchecked.

## Store review

[Apple review guidelines](https://developer.apple.com/app-store/review/guidelines/) sections 2.5.14 and 5.1 cover recording consent, indication, privacy policies, purpose strings, minimization, withdrawal and deletion. Review third-party handling and disclose linked photos and sensitive biometric data under [App privacy details](https://developer.apple.com/app-store/app-privacy-details/). [Android runtime permissions](https://developer.android.com/training/permissions/requesting) call for contextual requests and handling denial. [Google Play Data safety guidance](https://developer.android.com/privacy-and-security/declare-data-use) covers user data collected or shared by the app and SDKs. Validate camera disclosures, photo picker behavior, privacy policy, security, retention and deletion against actual vendor flows. Google Play Help returned HTTP 429 for the [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311). Recheck current Play policy and both store consoles before release. This review does not establish legal or store compliance.

## Rollback

Freeze new personal assignments and identity submissions at the API edge. Stop creating provider sessions, reconcile outstanding callbacks and open orders, and retain suspension and revocation enforcement. Keep customer pickup and external shipping available. Revert the PR on an isolated branch, review the old document access and delivery endpoints before allowing traffic, and deploy compatible web, API and mobile versions together. Preserve the additive columns, history and private objects for reconciliation. Do not drop evidence, reset revocations or change existing orders as a rollback step. Restore from an encrypted snapshot only under an approved incident procedure.

## Executed checks

| Check | Result |
|---|---|
| Full Vitest API regression on disposable PostgreSQL | 2,236 passed in 304 files, zero skipped. Enabled FLEXA_IDENTITY_TEST_DB, BOOST_TEST_DATABASE=local, RESTAURANT_DB_TEST and CATALOG_DB_TEST. All six previously skipped cases ran. |
| Identity suites | 11 passed. Tests used synthetic image fixtures, real FFmpeg and PostgreSQL, mocked storage and a simulated transport for an inconclusive signed provider callback. No successful biometric result was simulated. |
| Migration checks | Applied the eight identity DDL entries twice. Replayed the actual statements in a separate schema with an existing user, rolled back to a savepoint and verified the original record. No production snapshot or online load test. |
| Web | Node 217 passed across 46 files. Vitest with temporary jsdom 133 passed and one failed across 34 files. See the contradictory assertions below. |
| Mobile | All 55 mobile preflight files passed. Offline Expo Android and iOS exports succeeded. Apple target plugin warned about missing ios.appleTeamId. These were JavaScript exports only. |
| TypeScript | Shared build and API, web and mobile no-emit checks passed. |
| API and Vite builds | Both passed. Vite reported sourcemap and large-chunk warnings. |
| ESLint 9 | Temporary TypeScript parser config with nine correctness rules, 52 changed TS and TSX files, zero errors and zero warnings. No project lint script. |
| Biome 2.6.11 | The 14 identity implementation and test files passed with 45 informational suggestions. Across all 52 changed source files the check failed with 208 errors and 1,462 warnings. The 43 pre-existing counterparts on main produced 212 errors and 1,498 warnings. No mass rewrite or rule suppression was applied. |

The web smoke assertion in artifacts/marketplace/src/lib/marketCoreProMax.smoke.test.ts requires the string “Purchase unavailable in app” in artifacts/mobile/app/boost-video.tsx. artifacts/mobile/tests/storeComplianceGaps.test.js requires the same string to be absent in that file and checks the native store flow. These assertions cannot both pass against one source file. Resolve the expected store behavior and reconcile the tests before merging. Both assertions and the purchase implementation are unchanged.

## Changed files

- artifacts/api-server/src/app.ts
- artifacts/api-server/src/index.ts
- artifacts/api-server/src/lib/adminMfa.ts
- artifacts/api-server/src/lib/identityImage.ts
- artifacts/api-server/src/lib/identityProvider.ts
- artifacts/api-server/src/lib/identityRetention.ts
- artifacts/api-server/src/lib/listingModerationNotify.ts
- artifacts/api-server/src/lib/logger.ts
- artifacts/api-server/src/lib/migrations.ts
- artifacts/api-server/src/lib/personalDelivery.ts
- artifacts/api-server/src/lib/personalizedFeed.ts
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
- artifacts/api-server/src/tests/authSendOtpEmailOnly.test.ts
- artifacts/api-server/src/tests/personalIdentity.integration.test.ts
- artifacts/api-server/src/tests/personalIdentity.test.ts
- artifacts/api-server/src/tests/videoIngestion.test.ts
- artifacts/marketplace/src/App.tsx
- artifacts/marketplace/src/components/admin/adminSections.ts
- artifacts/marketplace/src/components/wholesale/WholesaleShell.tsx
- artifacts/marketplace/src/components/wholesale/wholesaleButtons.ts
- artifacts/marketplace/src/lib/marketHeroBanners.ts
- artifacts/marketplace/src/lib/promoVideoContact.ts
- artifacts/marketplace/src/pages/Admin.tsx
- artifacts/marketplace/src/pages/DeliveryTracking.tsx
- artifacts/marketplace/src/pages/IdentityReview.tsx
- artifacts/marketplace/src/pages/KYCVerification.tsx
- artifacts/marketplace/src/pages/OrderDetail.tsx
- artifacts/marketplace/src/pages/Sell.tsx
- artifacts/marketplace/src/pages/WholesaleProduct.tsx
- artifacts/mobile/app/(tabs)/index.tsx
- artifacts/mobile/app/beauty/onboarding.tsx
- artifacts/mobile/app/delivery-tracking.tsx
- artifacts/mobile/app/kyc.tsx
- artifacts/mobile/app/listing/[id].tsx
- artifacts/mobile/components/listing/PremiumListingDetail.tsx
- artifacts/mobile/components/seller/ListingEditor.tsx
- artifacts/mobile/lib/kycApi.ts
- docs/identity/README.md
- docs/identity/identity-admin.png
- docs/identity/identity-mobile.png
- lib/identityCopy.ts
- lib/identityUpload.ts
