# PR #816 verification follow-up

**Release blocked.** Code under review is 75c1c4e. The [initial audit](../commission-verification.md) describes the original failures and policy questions. No publication, deployment, store submission or merge was attempted.

## Regression investigation

- The four independent database suites were opt-in. The three catalog cases, two restaurant cases and Boost wallet concurrency case ran against a disposable local PostgreSQL database with the Drizzle schema and finance migration applied.
- The upload tests now identify their Boost purpose explicitly. Listing uploads retain the subscription check. The OTP tests now register with Vitest. The geocoder tests exercise the local index offline and check mixed-country Photon responses with deterministic fixtures. They no longer depend on an external provider returning before the timeout.
- Listing discovery retains its explicit 5/2/3 distribution. The personalized default and the disabled Music consumer use the 7/2/1 distribution. Both exact distributions remain tested. Promo contacts use direct watch links. The native share test verifies delegation to the listing component and its actual Open Graph share implementation.
- Native Beauty no longer defaults an unknown country to Haiti. Native promo videos use a video frame when a poster fails. The wholesale owner and buyer actions share one ownership check.
- Additional web tests exposed the missing tenth fallback banner when Music is disabled. Restaurant fills that slot. Desktop sizing and profile redirects were aligned with their existing contracts.
- Two previously conflicting checks required and forbade the same phrase in the Video Boost screen source. The web smoke test now verifies the translated error messages and an early return before checkout when store billing is unavailable. The native compliance test still requires genuine store products. Existing store billing remains enabled for eligible products. No store purchase was made.

## Payment evidence and limits

The tests cover Market Pro and Free rates, delivery exclusion, rounding in minor units, Beauty deposits and full payments, zero overrides, the original booked snapshot after a rate change, cumulative successful refunds, rejection of stale writes, and the existing transfer recovery decision. Beauty now checks currency, amount, booking mode and ownership before accepting payment. A failed provider lookup cannot create a second intent. Requests to switch payment mode after booking return HTTP 409. No commission rate was assigned to another module.

The webhook test signs a synthetic test event locally with Stripe's SDK. A modified body fails signature verification and a duplicate event records only one fee. The API fixture uses temporary tables for paid, partially refunded and fully refunded records. These checks do not independently validate external settlement.

| Mandatory verification | Evidence or remaining blocker |
| --- | --- |
| Seller account creation and onboarding | Mocked Express account creation, retry key and account reuse. Hosted onboarding and capability changes still require a Stripe sandbox. |
| Purchases, transfers and bank payouts | Local payment state and recovery tests only. No provider-side transaction IDs or payouts exist for this run. |
| Partial and full refunds, reversals | Local ledger aggregation and recovery tests. No Stripe refund or reversal was sent. Existing post-payout recovery marks debt for review. Confirm liability and reversal rules before changing it. |
| Fees and reconciliation | Local USD records and synthetic charge balance transactions. Reconcile against Stripe balance entries, refunds, transfers and connected-account payouts before release. |
| Other modules | Await confirmation of fee payer, transfer timing, refund allocation and eligible modules. No new pricing policy was inferred. |

## Screen evidence

These are unedited Chromium captures of the actual Super Admin page component in isolation. The harness supplied the logged-in user context and a test JWT. The application API client, Express endpoint, authorization middleware and PostgreSQL ran locally. The sale, fee, user and audit rows are synthetic. The page was exercised at all four widths with zero measured document overflow. The transaction table scrolls inside its card. A rule was saved via PUT and refetched. Invalid input disabled submission.

[Desktop 1440](web-1440.png) · [Tablet 768](web-768.png) · [Narrow web 390](web-390.png) · [Narrow web 320](web-320.png)

The React Native component test used simulated host controls. No iOS or Android screenshots were fabricated. Neither Xcode nor an Android emulator or attached device was available. Physical or simulator verification remains required.

## Production checks

Workspace typecheck, the API build, the production Vite build, mobile release preflight and both Expo Hermes exports completed. Vite reported sourcemap and chunk-size warnings. Expo reported missing ios.appleTeamId for Apple targets. No signed binaries were built.

The release command returned exit 2 with 37 passes, zero automated failures and four manual reviews. Review App Store privacy labels, Google Play Data Safety, current store guidelines and device visual QA.

The OTA gate now reads Expo fingerprints directly and checks the two platforms independently. The sandbox omitted autolinked inputs from its fingerprint. The full environment produced different hashes, with the iOS result independently matched by the Expo CLI. The gate stopped before querying EAS because EXPO_TOKEN was absent. Confirm both runtime versions in the authorized EAS build environment. OTA eligibility is unconfirmed. A platform with no compatible binary needs a new build.

No Stripe Test Mode credentials were available. Do not use live credentials. Test Mode and device verification remain release requirements.

## Final local regression output

API command from artifacts/api-server with DATABASE_URL pointing at the isolated database

```sh
BOOST_TEST_DATABASE=local RESTAURANT_DB_TEST=1 CATALOG_DB_TEST=1 pnpm exec vitest run --maxWorkers=3
```

Web Node tests used tsx for the tests directory and node:test sources. Web Vitest used the marketplace source alias and JSDOM for window, events and storage. Mobile used Node type stripping for the tests and lib directories. The preflight subset overlaps the mobile suite. Counts below are separate runs.

```text
API Vitest exit 0
Test Files  304 passed (304)
Tests  2207 passed (2207)

API Node .mjs exit 0
ℹ tests 2
ℹ pass 2
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0

Web Node exit 0
ℹ tests 217
ℹ pass 217
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0

Web Vitest exit 0
Test Files  34 passed (34)
Tests  134 passed (134)

Mobile Node exit 0
ℹ tests 191
ℹ pass 191
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0

Mobile preflight exit 0
Mobile preflight tests passed (55 files).

Expo export exit 0
Android Bundled 28509ms artifacts/mobile/index.js (2065 modules)
iOS Bundled 60186ms artifacts/mobile/index.js (2066 modules)

Web build exit 0
✓ built in 58.99s

Release gate exit 2
PASS=37 FAIL=0 MANUAL_REVIEW=4

OTA production gate exit 1
iOS fingerprint: a74dc868cd94b9d3bbd4819699c08d819f710346
Android fingerprint: 9bdb93b24f5dcf85c1cc8e962b42f89e9c575390

```
