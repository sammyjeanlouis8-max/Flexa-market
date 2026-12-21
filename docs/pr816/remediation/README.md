# PR 816 · Production remediation

[Existing PR](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/816) · [Code changes](https://github.com/sammyjeanlouis8-max/Flexa-market/compare/fa01db0...83a0705) · [Full implementation and rollback](../global-checkout.md) · [Jurisdictions](../compliance.md) · [Owner tax checklist](../tax-owner-checklist.md)

**Hold production.** Code revision 83a0705d73d2b0478ac2bd7127f6d6f84b3f5c9c on top of fa01db0. The PR description tracks hosted checks and the evidence commit. All external payment and evidence operations in the automated tests were simulated. No new database migration, rate, operating country, payment method, service subscription or Music activation. Existing Stripe Live configuration is untouched.

## Changes and local evidence

| Area | Verified result |
| --- | --- |
| Biome | All 67 previously identified errors corrected. Biome lint at error severity checked all 83 changed TS, TSX and JavaScript files relative to a3baf34 with zero errors. No lint suppression or test edits to relax assertions. This scope excludes unrelated files and warnings. |
| UI corrections | Native HTML controls, keyboard access, labels, explicit button types, scoped declarations, Drizzle row types, stable placeholder keys, hook dependencies, location action naming and platform-specific video picker. The first mobile rerun failed two home layout assertions and one preflight file. Restored the original spacer calculation with stable keys. Both suites passed on rerun. |
| Workspace | Workspace TypeScript, subsequent API typecheck, API production build, Vite production build, Expo dependency validation, iOS and Android unsigned exports passed. The Vite build reported source map and chunk warnings. Expo reported missing ios.appleTeamId for Apple targets. No signed archive, store build or device test. |
| Regression | API Vitest 2,259 passed in 309 files with local Boost, Restaurant and Catalog DB switches. API Node 5, MonCash 12, web Node 217, web Vitest 134, mobile Node 792 and supplemental 74 passed. Mobile release preflight passed 55 files. No skipped cases reported by these final runs. Counts overlap. |
| Isolated staging | 168 checks passed across six suites after cold backup restoration. This reruns a subset of the API cases. Temporary PostgreSQL 19 used a private Unix socket and separate data directories. Legacy synthetic transaction and audit sentinel survived the copy. Migration rollback, double application and default-disabled jurisdictions verified. |
| Release | Local production gate returned 2 with 37 passes, zero automated failures and four manual reviews. Required items are Apple privacy labels, Play Data Safety, current policy review and first-run device QA. A green CI policy check does not complete this gate. |

### Payment and identity findings

- Express onboarding exercises mocked creation and account reuse, seller ownership, geographic denials and provider readiness. Direct Checkout validates the server credential pair against STRIPE_CONNECT_MODE before using the connected account. The application fee remains the approved buyer fee plus seller commission. No operational-bank transfer or new wallet was added.
- Tested signed SDK events and rejection of invalid signatures, duplicate events, account mismatch, idempotent reservation and payment initiation, settlement accounting, refund deduplication and full tax reversal. A dispute arriving before a linked order now requests a retry. Provider closure keeps the case in manual review. Existing payout tests exercise signed failed and paid notifications. No actual bank settlement was observed.
- The identity source is the existing userHasVerifiedIdentity reader. The seller setting, customer options, quote, payment start, seller actions, PIN access and photo submission check approval for personal delivery. Reporting and failure handling remain available. The tests exercise Market KYC, shared seller profiles, Restaurant records and verification submissions, Beauty and Services on real temporary tables. A different user cannot inherit approval. Revocation removes personal delivery and stops the quote and photo. Module-specific business documents and Stripe verification remain separate.
- Tests cover pickup without delivery fees, rejected and accepted PINs, replay and lockout, personal delivery eligibility, consent, private conditional upload and real JPEG transcoding, unauthorized evidence access, failure and rescheduling rules, carrier tracking, seller self-confirmation denial and customer receipt. No carrier feed or real Wasabi policy, signed link or lifecycle was exercised. Photo authenticity needs operational review.
- Stripe Tax checks nonnegative integer components, exact references, unique lines, amounts and summed tax. Unverified registration, unapproved listings, platform liability, unsupported jurisdictions and unintended FX fail closed. Partial tax credits still require reviewed allocations. Reporting is not automated filing.

### Geographic decision

Rechecked on 2026-12-20 UTC using [Stripe cross-border regions](https://docs.stripe.com/connect/cross-border-payouts), [bank payout information](https://docs.stripe.com/payouts), [Connect tax obligations](https://docs.stripe.com/tax/connect) and [Stripe Tax coverage](https://docs.stripe.com/tax/supported-countries). See the [legal matrix](../compliance.md) for Florida and local government sources and outstanding questions.

| Market | Release decision |
| --- | --- |
| US | Listed region and tax coverage. The individual platform, connected seller, registrations, liability and effective dates have not been verified. Only USD is accepted. Florida stays off pending marketplace-provider and destination surtax review. |
| Haiti | No reviewed standard self-service route. Neither HT nor HTG is enabled for new direct checkout. Obtain written bank, processor and local tax confirmation. |
| Dominican Republic | DOP in a payout table does not authorize standard Express onboarding or Direct Charges. DO is outside the reviewed self-service list. Keep DO and DOP off pending specific provider and local clearance. |

### Reproduce private staging

On a non-root Linux host use Node 24, the locked workspace dependencies, ffmpeg and matching PostgreSQL initdb, pg_ctl and postgres binaries on PATH. From the repository root run the following command.

```sh
node --experimental-strip-types artifacts/api-server/scripts/market-staging.mjs
```

The runner creates an isolated synthetic database, disables TCP listeners, uses owner-only directories and strips inherited provider credentials from child processes. It restores a stopped-cluster copy, verifies data and runs the six test suites. It stops the test server and removes only its temporary workspace. Use a checkout without local secrets or environment files. Do not copy a running production data directory. For DigitalOcean verify managed backups, retention and point-in-time recovery in a separately authorized restore drill.

## Web and mobile evidence

Actual Chromium captures use test records. The full web production bundle ran offline with intercepted API responses. Real-time sockets were unavailable. The isolated pages used production CSS and local APIs with simulated order and availability cases. Initial listing and sales fixtures omitted required response fields. After matching the API contract both screens rendered. These are controlled examples, not customer transactions.

| Coverage | Screens |
| --- | --- |
| Production bundle | [Listing](listing.png) · [Cart](cart.png) · [Checkout](app-checkout.png) · [Order history](history.png) · [Sales](sales.png) · [Wholesale](wholesale.png) · [Admin](app-admin.png) |
| Fulfillment | [Seller settings](seller.png) · [Unverified identity](identity.png) · [Delivery choice](checkout.png) · [Pickup](pickup.png) · [Evidence upload](proof.png) · [Carrier](carrier.png) · [Empty orders](orders.png) |
| Support | [Dispute](dispute.png) · [Tax](tax.png) |
| Commission management | [1440](finance-1440.png) · [768](finance-768.png) · [390](finance-390.png) · [320](finance-320.png) · [Loading](finance-loading.png) · [Empty](finance-empty.png) · [Error](finance-error.png) |

The browser checks measured zero horizontal overflow at the captured sizes. An authenticated settings save returned HTTP 200. Consent was off initially and switching to pickup removed delivery inputs. The finance flow exercised editing and invalid input rejection. The titles and records in these screenshots are fixtures.

React test renderer exercised the native fulfillment component with mocked native hosts in English, French, Spanish and Haitian Creole. All 28 combinations of orders, settings, admin, denied role, checkout, photo permission denial and error state passed. The commission component also passed empty state, decimal-comma edit and mocked PUT checks. The Home, Beauty, Boost, checkout forwarding, history, sales and admin entry points had automated coverage and static review only. No Xcode, simulator, emulator, connected device or native screenshot was available. These results cannot establish safe areas, keyboard behavior, camera hardware, push delivery or store acceptance.

## Runtime decision

**New iOS and Android binaries required. No OTA.** Local verification stopped at the missing local token. GitHub denied access to secret names, but the existing protected [verification-only workflow](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50643159353) successfully queried EAS through its own credential. No token replacement is necessary. The quality job passed. The production comparison returned exit code 3 for incompatible runtimes. The publish step was skipped. All eight standard PR checks passed for code commit 83a0705.

| Platform | Required production fingerprint | Observed production candidate |
| --- | --- | --- |
| iOS | `a74dc868cd94b9d3bbd4819699c08d819f710346` | Builds 109, 108 and 105 reported runtime 1.0.1 |
| Android | `9bdb93b24f5dcf85c1cc8e962b42f89e9c575390` | Build 84 reported `3aa7b14ca2a0ad18670835399e48986a122bc6e4`. Builds 80 and 77 did not match either. |

The gate compares each platform independently against the queried finished production builds. The project uses fingerprint policy. Do not overwrite runtimeVersion, switch channels or bypass the gate. The existing production profile uses remote signing credentials, automatic build number increments and the production channel. Android targets an app bundle. Signed builds consume EAS resources and do not resolve the checkout or policy blockers. No cloud build, auto-submit, TestFlight upload or store submission was initiated.

**Build preparation.** Local EAS CLI 28.5.0 archive inspection required an Expo login for both platforms and stopped before archive creation. GitHub credentials stayed in GitHub. Expo prebuild with --platform all --no-install succeeded on an isolated export of 83a0705. Verified the generated Xcode identifiers com.flexamarket.mobile and com.flexamarket.mobile.widget and Gradle application ID com.flexamarket.app. The local prebuild warned about the missing Apple team ID and Android status bar versus splash background colors. Review both on devices. Generated native directories are temporary build inputs and are excluded from the PR. This is not a signed build or an archive inspection.

## Owner and operations checklist

1. In Stripe Dashboard confirm the platform legal entity, Connect agreement and verification status. Confirm each seller's account ownership, charges, transfers, bank and payout capabilities. Use the [tax checklist](../tax-owner-checklist.md) with a qualified adviser. Approve fee liability, partial credit allocation, returns and dispute recovery before enabling any region. Keep unverified regions off.
2. For provider QA use an isolated Stripe sandbox and restricted test credentials in the staging server's secret store. Set the matching key pair, STRIPE_CONNECT_MODE=test and a distinct signing secret for /api/stripe/connect/webhook. Keep platform /api/stripe/webhook separate. Never put a live key in staging. Verify onboarding, success, decline, duplicates, refunds, disputes, actual seller balances, payouts, tax transactions and reconciliation. The owner alone may later conduct a legitimate small live checkout. No purchase is required for local tests.
3. Confirm existing private Wasabi storage, denied public reads and overwrites, encryption, retention, legal holds, short signed links and restricted deletion. Review access by buyer, seller and scoped support. Confirm DigitalOcean recovery in isolation. No public staging server or new paid resource was provisioned.
4. Resolve the five legacy HTTP 409 purchase routes, older clients, offer and BNPL cutover described in [deployment impact](../global-checkout.md). Verify the compliant purchase path with active configuration before any traffic switch.
5. Complete iOS and Android QA on signed internal builds with real camera permissions, keyboard, text scaling, account deletion, checkout return, seller status, refund and issue escalation. Review store privacy forms and current rules. Keep Music disabled. No store submission.
6. Confirm the Apple team and signing configuration and whether build credits may be used. After addressing the release blockers, use production build-only jobs for both platforms. In the existing iOS workflow explicitly enable skip_submit. Never dispatch its auto-submit path for this work. Run the production channel workflow with VERIFY_ONLY on the exact release revision to confirm both finished runtimes before considering any future OTA. Existing incompatible binaries cannot receive this update.
