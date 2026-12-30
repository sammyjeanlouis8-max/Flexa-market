# Boost #948 isolated QA (not production)
Candidate: 9e5e0d059dd4d8ee1e95e341b805eb82364d7e45. This branch overlays a QA-only entry point, synthetic credentials/accounts/assets, and a guard against live store receipts. Never merge the QA overlay into main.

## Provisioning prerequisites
- Build Dockerfile.boost-qa and require the image validation workflow to pass before deployment.
- Separate disposable App Platform service named flexa-boost-qa-948-* with no production domain, database, storage credentials, push, or email integrations. Respect the approved QA spending limit and do not replace another QA app without confirmation.
- Runtime settings: FLEXA_BOOST_QA=1, QA_CANDIDATE_SHA pinned to the candidate above, QA_EXPIRES_AT within 48h, FLEXA_TV_ENABLED=false, FLEXA_MUSIC_ENABLED=false, FRONTEND_URL pointing to its dedicated HTTPS ondigitalocean.app origin, FLEXA_CORS_ALLOWED_ORIGINS set to that origin, and PORT supplied by App Platform.
- Add SESSION_SECRET, QA_SELLER_PASSWORD and QA_BUYER_PASSWORD in runtime secret storage; never commit or send secrets in chat. Use distinct randomly generated values.
- Stripe: dedicated isolated QA account (acct_1UryedBmGhz0vgbw), sk_test_ and matching pk_test_ runtime variables named STRIPE_SECRET_KEY and STRIPE_PUBLISHABLE_KEY. Preflight verifies account ID and balance livemode=false before startup. No production credential fallback.
- RevenueCat: project ID and read-only V2 key for exact store transaction/product queries. Dedicated Apple sandbox tester and Google license tester; never make a live purchase. The API rejects real store receipts on this branch.
- Signed iOS/Android test clients must use this staging origin and match the candidate; do not redirect a shared production/preview channel or build with secrets embedded. Check runtime compatibility and channel isolation before any QA OTA.

## Acceptance, not yet executed
1. Verify /qa-health and /api/version, and confirm the actual deployed QA overlay commit and pinned candidate.
2. Sign in with synthetic seller/viewer accounts (credentials in runtime secret storage). Use distinct platform/duration listings for 1-day and 7-day tests; video and photo variants available. Synthetic H.264 clip served locally with Range support, not real Wasabi verification.
3. Each native platform: open product Boost, confirm existing clip auto-reused and plays (mute/unmute), verify photo-only option, purchase each duration using actual store sandbox, verify exact transaction with RevenueCat, cancel/retry, duplicate transaction protection, no wallet debit, no public delivery of native sandbox purchases. Record provider-confirmed evidence with sensitive IDs redacted.
4. Web: verify same preview behavior; use Stripe test card in actual hosted checkout, verify completed test session via return verification, no live charge. Webhook delivery is deliberately blocked on this harness: validate signed webhook separately in a dedicated sandbox integration environment before treating it as passed.
5. Playback/impressions: verify actual qualified playback with viewer, one-second threshold, 60% visibility, dedupe/cooldown, daily limit and analytics on isolated eligible campaign; native sandbox purchases must not be eligible. Use a synthetic approved media fixture where needed and label it; do not claim actual Wasabi/media moderation verified.
6. No production merge/publish until all required evidence is recorded and all current candidate CI gates pass; then merge only original PR #948 with expected head SHA, verify production deployment and compatible iOS/Android OTA separately. Keep TV and Music disabled. No App Store submission or paid native build.
