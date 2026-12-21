# Personal delivery and shared identity

**Draft, blocked for production.** No live identity vendor, real identity data, paid verification, production migration, OTA, deployment, or store submission was used. Music remains disabled. The scope is the Flexa Market monorepo, including its built-in modules and Expo app. External Wholesale deployment and any independently maintained Swift client remain unverified.

## Remediation on PR #820

The branch includes main at ed524cf34e4bc35e2c84847c301ca9f2235390eb. This branch removes push triggers from DigitalOcean deployment and preview OTA. Both require manual dispatch on main. The production deployment defaults to dry run and preview publication defaults to false. Never restore automatic triggers during rollback. GitHub workflow changes only take effect on the branch where installed. Check DigitalOcean App Platform source settings for every component, including deploy_on_push, and any independent webhooks before merge. No deployment or OTA workflow was dispatched.

* Restored the default 70/20/10 home mix while retaining the explicit paginated 50/20/30 mix, direct promo watch links, canonical listing share URLs, and video poster fallback by media source. Removed silent Haiti selection during Beauty onboarding.
* Ran OTP assertions under Vitest. Video tests now exercise the actual role helper, a subscribed uploader, and a ten-second HEVC input meeting the nine-second minimum. Added free-plan and subminimum-duration rejection cases. Original assertions remain. System moderation messages use the existing notification account when the actor is absent. PostgreSQL fixtures clean up the resulting conversations.
* Corrected the profile alias, wholesale layout and desktop media caps. Added an official Restaurant fallback to keep ten banners with Music disabled. Fixed invalid shipping quote fallback, effect dependencies and obsolete lint directives.
* Updated identity eligibility to consider the most recent Restaurant review, central expiry, country changes and bans. Personal couriers must match the delivery country. The reassignment, acceptance, arrival and seller PIN routes lock and recheck the courier account before writing. Removed buyer PINs from status update responses.
* Added four-language consent notice links, upload progress, retry and evidence deletion actions, representative controls and reviewer labels. The document choice is saved on the server. Unsaved images and consent are deliberately excluded from persistent client storage. Hosted sessions resume using the original session. Restarting a manual capture before submission still requires reselecting images.

* The web smoke check required a purchase error literal in a native component where the store test forbids that literal. The web test now checks the English resource and the native guard before checkout. Native video purchases need iOS or Android, a ready billing SDK, matching product and plan, and a store price. Listing boosts stay unavailable in store builds. The native compliance suite is unchanged.
* A moderator with generic module access could reach legacy evidence endpoints. Shared reviewer checks now require current privileges, step-up MFA, matching retained evidence and an audit event. Reviewers cannot review themselves. Sensitive route errors are redacted and decisions no longer copy free-text reasons into the audit trail. Module capture uses private storage with retention. Legacy keys without a ledger entry are denied.
* Shared status is checked on capture, delegation and activation. Market, Restaurant, Beauty, Services and the Wholesale and Auto Parts seller profile use the same lookup. A valid result skips redundant collection. UI state is scoped to the signed-in user and refreshes after connectivity returns. Existing grants lack uniform identity-change and assurance metadata, so full cross-module equivalence remains unverified.
* Leave IDV_LEGACY_REVIEW_ENABLED unset. Unverified legacy capture attempts receive HTTP 409 with IDENTITY_REVIEW_REQUIRED and verificationPath /kyc. Validate client handling and existing review queues before rollout. Private normalization only accepts supported images. Legacy PDF and WebP clients need compatibility review. Production rate limits need gateway enforcement across processes.

## Additional remediation after 4a5876b

* A generic media client could operate on reserved identity keys. Both Wasabi clients now reject those keys on general read, write, signing and deletion paths. Private evidence requires the regional Wasabi endpoint, a private configuration and canonical keys. The signed URL lifetime is 90 seconds. The generic media restriction also covers encoded prefixes. KYC previews and approval require all applicable sides and the selfie to belong to the applicant in the unexpired ledger.
* The driver application path previously allowed a general upload fallback, links from outside storage and broad moderator access. It now requires a current notice, affirmative consent, a normalized JPEG or PNG input up to 8 MiB, a private object and an active ownership record. Old references need a provenance review. The driver application is a separate professional driver workflow, not a prerequisite for ordinary sellers. No historical rows were changed.
* The admin driver list omits photos, bank details, date of birth, address and licence number. Reviewers open one pending application with MFA, then enter a fresh code for the decision. Access is recorded in identity_history. Driver action requests are recorded separately from the decision state on the application. The approval update checks the audited preview, unchanged pending status and retained evidence. Do not allow new approvals of untracked legacy evidence.
* The retention worker continues past failed deletions and leaves them queued for retry. Test logs include a deliberate one-object failure followed by successful cleanup. Regional storage policy, retention of previous object versions and live deletion still need external proof.
* Hosted decisions additionally require explicit government issuance, no duplicate identity and no review flag. The validated provider registry remains empty. No real liveness, facial match or document authenticity result was obtained.

## Evidence

Local Chromium screenshots from the compiled web application running against the authentication and KYC routers with a disposable PostgreSQL account. Manual upload UI was enabled for the screenshot. No document or provider result was submitted. The admin queue has no pending applications. The KYC page fit 375, 768 and 1280 CSS pixels without horizontal overflow. Aborting the status request showed a localized alert and refreshing cleared it. These captures show mobile web and the empty Super Admin queue only.

[Mobile web](identity-mobile.png) · [Desktop admin](identity-admin.png) · [Driver review MFA prompt](driver-review.png)

The driver screenshot uses a disposable QA application with no evidence or biometric result. The driver review page also fit 375, 768 and 1280 CSS pixels. No real user data is shown.

## Migration and compatibility

Use the existing startup migration runner. After users.kyc_columns_v1, users.identity_controls_v2 adds nullable expiry, back image key, unique provider session, result, consent time, decision mode and representative_for, plus personal_delivery_suspended defaulting to false. The representative reference is cleared on account deletion. users.identity_history_v2 adds the event ledger. users.identity_history_index_v2 indexes subject and descending event ID. No identity database or replacement user table is needed. Existing orders and listing records are left in place.

Four additional idempotent steps in identityMigrations add nullable kyc_policy_version, kyc_country, kyc_draft_type and kyc_delete_after, the identity_evidence cleanup ledger and fingerprint and expiry indexes. The ledger stores an opaque object key, nullable subject, keyed fingerprint and deletion deadline. It cannot grant identity eligibility. The cleanup job detaches expired evidence and changes stale open reviews to additional information required. Every five minutes it deletes up to 100 due or orphaned objects using row locks, retaining failed deletions for retry. Legacy evidence requires a separate inventory and approved retention schedule.

The user status field retains its legacy strings. GET /api/kyc/status adds identityStatus with the eight canonical states and identityEligible, identitySource, suspended, representativeFor, country, hosted, manual and history. Eligibility uses the shared Market, seller profile, Restaurant, Beauty and Services lookup. A negative central status blocks reuse even when a local module has a copied approval. Pending Market KYC also blocks reuse until resolved. Historical module approvals lack consistent expiry and assurance metadata. Investigate provenance, establish migration rules for legacy evidence, and audit remaining local status consumers before enabling this globally.

## Operator prerequisites

* Use the existing DATABASE_URL with restricted database permissions and encrypted backups. Remote PostgreSQL now requires certificate and hostname validation, including DigitalOcean. For a private CA inject DATABASE_CA_CERT with the trusted cluster CA PEM from an authenticated administrator channel (actual or escaped newlines), or configure the runtime trust store. Validate in staging before any rollout. Keep the hostname in the URL authority. Remove host overrides, sslrootcert paths and libpq compatibility flags. Do not set sslmode=disable or ssl=no-verify remotely. Local loopback development remains supported. Coordinate CA rotation using overlapping trust roots and retain the verified connection policy on rollback. The separate Drizzle Kit CLI requires independent TLS configuration. The startup migration adds nullable admin_mfa_secrets.last_used_step. Verify the column exists before opening traffic. Never log MFA codes, secrets, provider payloads, image keys or signed links.
* Store ADMIN_MFA_ACTIVE_KEY_ID (1–32 ASCII letters, digits, underscore or hyphen) and ADMIN_MFA_KEYS_JSON (JSON object mapping key IDs to canonical standard Base64 encodings of 32 independent random bytes each) in the secret manager. Use separate keys per environment. Keep previous keys readable. The AES-256-GCM envelope binds each secret to the administrator and key ID with a fresh 12-byte nonce.
* Freeze MFA writes and drain existing instances. With restricted database access and the keyring injected, run `cd artifacts/api-server` then `../marketplace/node_modules/.bin/tsx scripts/rotate-admin-mfa.ts --apply` in a maintenance checkout with workspace dependencies. This converts legacy 32-character Base32 secrets or rotates existing envelopes in batches of 100. A failure can leave earlier batches committed. Resolve the cause and rerun. Verify all rows have the active version and no skipped locks before traffic. Test recovery and key restoration on staging first. Production backfill was not run.
* New recovery codes have 128 bits of randomness. The server stores digests and atomically consumes each once. Refresh legacy short codes under supervision. Confirmation expires after ten minutes and a used TOTP step cannot be replayed. Missing code checks read enrollment status only, avoiding unnecessary secret reads and transactions on refund paths.
* Supply WASABI_ACCESS_KEY, WASABI_SECRET_KEY, WASABI_BUCKET_NAME, WASABI_REGION, WASABI_ENDPOINT matching `https://s3.<region>.wasabisys.com` and WASABI_PUBLIC=false. Restrict get, put and delete to approved evidence prefixes. Test anonymous denial, signed-link expiry, encryption, object version cleanup and deletion retries against a private staging bucket. Check the impact on other media in the shared configuration before changing it.

### Read-only operating checks

From artifacts/api-server with workspace dependencies installed, run the following commands on a protected staging database first. Both report aggregate counts only.

* `../marketplace/node_modules/.bin/tsx scripts/identity-inventory.ts` uses a repeatable read-only PostgreSQL snapshot across Market, the combined Wholesale and Auto Parts seller profile, the latest Restaurant verification, Beauty and Services. One account may appear in more than one source. Exit 2 indicates records needing review, including expiry, country changes, central blocks, legacy-only grants and missing provenance. Exit 1 indicates execution failure. The disposable database returned exit 2 for expired fixture records. This report never grants or revokes eligibility.
* `../marketplace/node_modules/.bin/tsx scripts/rotate-admin-mfa.ts --check` authenticates the current key and checks all saved envelopes without rewrapping. Exit 2 indicates a required migration, exit 1 indicates invalid data, configuration or execution failure. The initial CLI check used an ephemeral key and no stored accounts. A second isolated CLI rehearsal converted 101 synthetic rows across two batches, verified the result, rotated them to a second ephemeral key and rejected missing keys. The temporary test schema was removed. Database-backed tests also exercised legacy and encrypted records, missing keys, and rotation. The explicit --apply mode now checks inventory before and after rotation and rejects an incomplete backfill.

## API changes

All routes below use the /api prefix.

| Route | Change |
|---|---|
| POST /delivery/application/upload | Requires X-Evidence-Consent matching the current country policy version. Obtain evidencePolicy from GET /delivery/application. |
| PUT /delivery/application/draft and POST /delivery/apply | Reject foreign, expired, duplicate required or noncanonical document references. |
| GET /admin/delivery/applications/:id/evidence | Authorized reviewer and fresh X-Admin-MFA-Code. Returns short-lived links for the selected application only. Driver application actions also require step-up. |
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
2. Validate actual bucket policy, encryption at rest for databases and backups, TLS, key rotation, least privilege, CDN and telemetry exclusions. Signed links expire after 90 seconds. Audit records track preview issuance, not each subsequent fetch. Verify older storage key formats and inventory prior public links before rollout. Reconcile historical uploads, interrupted writes, object versions, logs and vendor copies. Verify deletion and retry throughput on live storage. Existing MFA rows require the encrypted backfill described below. Verify managed key custody and database encryption before release. The database currently cascades history on account deletion. Obtain legal approval for consent language, retention, legal holds and biometric processing.
3. Review suspended couriers across every legacy dispatch, tracking, payout and return path. Validate concurrent revocation during confirmation, assignment notifications, reconciliation after partial payment failures, customer address access and preservation of historical orders. Test direct representative selection during listing setup, customer pickup parity, country selection beyond profile country, offline recovery for manual captures and accessibility on real devices. Some copy and notification strings still require translation.
4. Current admin counters describe current Market applications and assignments. A historical request total spanning all modules, module-specific assurance levels, activity metadata and scoped reviewer delegation require additional integration. The review page restricts sensitive operations to enrolled reviewers. Verify MFA enrollment, scoped access, logging and fallback procedures on staging.
5. Validate mobile compatibility before any release. No new native dependency or permission was added. Signed platform builds, physical camera/liveness, tablet layouts, real storage, notification delivery, OTA eligibility, and store declarations remain unchecked.

## Store review

[Apple review guidelines](https://developer.apple.com/app-store/review/guidelines/) sections 2.5.14 and 5.1 cover recording consent, indication, privacy policies, purpose strings, minimization, withdrawal and deletion. Review third-party handling and disclose linked photos and sensitive biometric data under [App privacy details](https://developer.apple.com/app-store/app-privacy-details/). [Android runtime permissions](https://developer.android.com/training/permissions/requesting) call for contextual requests and handling denial. [Google Play Data safety guidance](https://developer.android.com/privacy-and-security/declare-data-use) covers user data collected or shared by the app and SDKs. Validate camera disclosures, photo picker behavior, privacy policy, security, retention and deletion against actual vendor flows. Google Play Help returned HTTP 429 for the [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311). Recheck current Play policy and both store consoles before release. This review does not establish legal or store compliance.

## Rollback

Freeze new personal assignments and identity submissions at the API edge. Stop creating provider sessions, reconcile outstanding callbacks and open orders, and retain suspension and revocation enforcement. Keep customer pickup and external shipping available. Keep an encryption-compatible API and all historical key IDs. To reverse a rotation, restore the previous active key and rewrap before retiring any keys. Never serve encrypted rows through the old plaintext reader. Rehearse a code revert on an isolated branch, review the old document access and delivery endpoints before allowing traffic, and deploy compatible web, API and mobile versions together. Preserve the additive columns, history and private objects for reconciliation. Do not drop evidence, reset revocations or change existing orders as a rollback step. Restore from an encrypted snapshot only under an approved incident procedure.

## Executed checks

| Check | Result |
|---|---|
| Full API | Prior head 2,240 passed. Final 2,263 passed in 307 files, zero skipped. Disposable PostgreSQL with FLEXA_IDENTITY_TEST_DB=1, BOOST_TEST_DATABASE=local, RESTAURANT_DB_TEST=1 and CATALOG_DB_TEST=1. |
| Security and identity | Included in API. Tested eligibility, suspended and revoked couriers, reviewer isolation, consent, duplicate evidence, forged events, resumable attempts, key rotation, replay and single-use recovery. Synthetic files, real FFmpeg, mocked storage and an inconclusive test callback. No biometric approval simulated. |
| PostgreSQL TLS | Temporary TLS-enabled PostgreSQL rejected the untrusted certificate and connected with the trusted test CA. Confirmed encryption through pg_stat_ssl. Managed cluster CA validation is blocked. |
| Schema | Eight identity DDL entries applied twice, savepoint rollback preserved an existing account. Separate MFA ALTER replay and rollback preserved a temporary legacy row. No production migration or load test. |
| Web | Prior 350 passed and one failed. Final Node 217 passed in 46 files and Vitest 139 passed in 34 files with temporary jsdom. |
| Mobile | 56 preflight files passed after main sync. Offline iOS and Android Expo exports succeeded. Verify ios.appleTeamId before signing. No physical device or signed build. |
| TypeScript and builds | Shared build and API, web and mobile no-emit checks passed. API and Vite builds passed with Vite sourcemap and chunk-size warnings. |
| ESLint 9 | Temporary TypeScript parser config with nine correctness rules across 77 changed TS and TSX files. Zero errors and warnings. No project lint script. |
| Biome 2.6.11 | Focused 27 files passed with 64 informational suggestions. Expanded check remains red with 261 errors and 1,734 warnings. |

[Original diagnostics](biome-original.csv) cover all 208 errors and 1,462 warnings on 52 files at aac3b15 compared with a3baf34. 207 errors and 1,460 warnings already existed. Fixed two unused bindings in admin.ts and formatting in the native listing page. [Current diagnostics](biome-current.csv) cover 77 files compared with the 58 existing counterparts at ed524cf (289 errors and 1,812 warnings). All 1,995 remaining errors and warnings matched existing findings. Compared file, rule and unchanged source line through the diff, counting file-level formatting and import diagnostics by file and rule. No security-category rule appeared. Matching file-level diagnostics cannot establish formatting of each new line or absence of vulnerabilities. No rule suppression or repository-wide rewrite.

The final local Chromium run restored the passport draft after a reload, checked the selfie capture hint, then confirmed that three selected public icon previews survived a deliberately aborted upload and the second request was made. The two screenshots were byte-identical to the previous captures. The driver evidence API was exercised against PostgreSQL with mocked storage. The new driver UI still needs authenticated device and staging acceptance. None of these checks establish production security or legal approval.

## Other branches

Main integrated cleanly. At the comparison snapshot 108 other PR merge refs were available. #260 and #264 had no merge ref. Checked common changed files with three-way file merges, excluding existing main conflicts. #818 now agrees on store availability. Three future integration points remain. These are independent unmerged branches and were not pulled into #820.

* #762 Sell.tsx should retain nested shipping draft restoration and omit the obsolete lint directive.
* #816 retain the transaction-aware eligibility reader, negative and expiry checks and latest Restaurant decision. Preserve explicit feed profiles alongside the two existing recommendation mixes, the translated Restaurant fallback, responsive Wholesale height cap and trimmed Beauty country with no silent fallback.
* #821 PremiumListingDetail should keep the optional shareUrlFor prop and accept commentId alongside id for deep links. Rerun navigation and sharing tests on the combined branch.

## Changed files

- .github/workflows/deploy.yml
- .github/workflows/eas-update-preview.yml
- artifacts/api-server/scripts/identity-inventory.ts
- artifacts/api-server/scripts/rotate-admin-mfa.ts
- artifacts/api-server/src/app.ts
- artifacts/api-server/src/index.ts
- artifacts/api-server/src/lib/adminMfa.ts
- artifacts/api-server/src/lib/adminMfaKeys.ts
- artifacts/api-server/src/lib/beautyDocAccess.ts
- artifacts/api-server/src/lib/driverDocAccess.ts
- artifacts/api-server/src/lib/evidenceKeys.ts
- artifacts/api-server/src/lib/identityImage.ts
- artifacts/api-server/src/lib/identityInventory.ts
- artifacts/api-server/src/lib/identityProvider.ts
- artifacts/api-server/src/lib/identityRetention.ts
- artifacts/api-server/src/lib/identityReviewAccess.ts
- artifacts/api-server/src/lib/listingModerationNotify.ts
- artifacts/api-server/src/lib/logger.ts
- artifacts/api-server/src/lib/migrations.ts
- artifacts/api-server/src/lib/personalDelivery.ts
- artifacts/api-server/src/lib/personalizedFeed.ts
- artifacts/api-server/src/lib/restaurantDocAccess.ts
- artifacts/api-server/src/lib/s3.ts
- artifacts/api-server/src/lib/sellerVerificationDocs.ts
- artifacts/api-server/src/lib/servicesDocAccess.ts
- artifacts/api-server/src/lib/servicesSafety.ts
- artifacts/api-server/src/lib/userIdentityEligibility.ts
- artifacts/api-server/src/lib/wasabi.ts
- artifacts/api-server/src/lib/wholesaleWarehouseVerification.ts
- artifacts/api-server/src/routes/admin.ts
- artifacts/api-server/src/routes/beauty.ts
- artifacts/api-server/src/routes/delivery.ts
- artifacts/api-server/src/routes/jobs.ts
- artifacts/api-server/src/routes/kyc.ts
- artifacts/api-server/src/routes/listings.ts
- artifacts/api-server/src/routes/restaurants.ts
- artifacts/api-server/src/routes/sellerVerification.ts
- artifacts/api-server/src/routes/services.ts
- artifacts/api-server/src/routes/storage.ts
- artifacts/api-server/src/routes/stripeCheckout.ts
- artifacts/api-server/src/routes/transactions.ts
- artifacts/api-server/src/tests/adminMfaKeys.test.ts
- artifacts/api-server/src/tests/authSendOtpEmailOnly.test.ts
- artifacts/api-server/src/tests/identityBoundaries.test.ts
- artifacts/api-server/src/tests/personalIdentity.integration.test.ts
- artifacts/api-server/src/tests/personalIdentity.test.ts
- artifacts/api-server/src/tests/videoIngestion.test.ts
- artifacts/marketplace/src/App.tsx
- artifacts/marketplace/src/components/admin/adminSections.ts
- artifacts/marketplace/src/components/wholesale/WholesaleShell.tsx
- artifacts/marketplace/src/components/wholesale/wholesaleButtons.ts
- artifacts/marketplace/src/lib/marketCoreProMax.smoke.test.ts
- artifacts/marketplace/src/lib/marketHeroBanners.ts
- artifacts/marketplace/src/lib/promoVideoContact.ts
- artifacts/marketplace/src/pages/Admin.tsx
- artifacts/marketplace/src/pages/AdminApplicationsPanel.tsx
- artifacts/marketplace/src/pages/ApplyForDriver.tsx
- artifacts/marketplace/src/pages/DeliveryTracking.tsx
- artifacts/marketplace/src/pages/IdentityReview.tsx
- artifacts/marketplace/src/pages/KYCVerification.tsx
- artifacts/marketplace/src/pages/OrderDetail.tsx
- artifacts/marketplace/src/pages/Sell.tsx
- artifacts/marketplace/src/pages/WholesaleProduct.tsx
- artifacts/mobile/app/(tabs)/index.tsx
- artifacts/mobile/app/beauty/onboarding.tsx
- artifacts/mobile/app/boost-video.tsx
- artifacts/mobile/app/boost.tsx
- artifacts/mobile/app/delivery-tracking.tsx
- artifacts/mobile/app/kyc.tsx
- artifacts/mobile/app/listing/[id].tsx
- artifacts/mobile/components/listing/PremiumListingDetail.tsx
- artifacts/mobile/components/seller/ListingEditor.tsx
- artifacts/mobile/lib/kycApi.ts
- artifacts/mobile/lib/videoBoostEligibility.ts
- artifacts/mobile/locales/boostEn.ts
- docs/identity/README.md
- docs/identity/biome-current.csv
- docs/identity/biome-original.csv
- docs/identity/driver-review.png
- docs/identity/identity-admin.png
- docs/identity/identity-mobile.png
- lib/db/src/index.ts
- lib/db/src/transport.ts
- lib/identityCopy.ts
- lib/identityUpload.ts
