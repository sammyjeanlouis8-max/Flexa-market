# PR #816 production readiness

**Hold release.** This review covers code through 6c90baf. Earlier regression fixes and their [evidence](README.md) remain in place. Flexa Music is disabled in this environment. No release, submission, OTA, merge or live payment was attempted. Owner authorization remains mandatory after verification.

## Country and account checks

[Stripe Connect cross-border regions](https://docs.stripe.com/connect/cross-border-payouts) and [bank payout availability](https://docs.stripe.com/payouts) describe product coverage. Only a platform-specific check can establish the applicable agreement, supported capabilities and bank availability.

| Seller country | Finding and operational boundary |
| --- | --- |
| United States | Listed for domestic payouts and self-service cross-border Connect transfers among eligible regions. Verify Flexa's actual platform country, agreement, seller identity, transfer capability, payout readiness and external bank in Test Mode. |
| Haiti | Absent from the reviewed self-service list and bank payout table. Express onboarding for an HT profile is blocked. Existing domestic FM policy remains. Do not infer Stripe eligibility from an overseas listing or settle to an unrelated US account. |
| Dominican Republic | Stripe lists DO only for Connect cross-border payout accounts. DO is absent from the standard self-service regions. No approved special arrangement was available. Keep this Express flow blocked pending Stripe confirmation. |

The platform country setting retains the existing US default. Verify the setting against the actual Stripe account before any release. Unmapped countries can no longer fall through to Stripe's platform default during onboarding. Refresh and dashboard links check country and conflicting provider ownership metadata. Existing accounts lacking ownership metadata still rely on the stored account association. Audit those mappings before enabling transfers. The self-service region check also restricts other non-domestic destinations outside Stripe's documented list. Confirm any custom agreements separately.

Mandatory Market escrow release and retry recheck seller geography and transfer readiness. The existing Haiti-admin overseas listing rule still uses listing geography when applicable. Profile and listing geography can change. Review those exceptions and legacy orders separately. Wholesale destination charges recheck the provider before creating the intent. The existing platform-only Wholesale path still exists.

## Policies requiring owner review

These are existing implementation rules. No pricing was added or changed. Only Market seller and Beauty fee overrides are editable here. Disabling an override restores existing defaults. An explicit zero is distinct.

| Module | Existing behavior | Decision still required |
| --- | --- | --- |
| Flexa Market | Regular Stripe product subtotal excludes delivery. Buyer 3%, Pro seller 7%, Free seller 9%. Other payment rails retain their rules. Delivery-gated escrow. | Confirm buyer fee treatment on returns, partial refunds, post-release recovery, disputes and losses. |
| Flexa Restaurant | Launch commission 0%, platform intent. | Confirm settlement recipient, release timing, cancellations and whether launch terms continue. |
| Séduire Beauty | Full payment 6%. Default deposit 20% with 30% of deposit as commission. Balance due locally. Booking snapshot retained. | Approve provider settlement, cancellations, no-shows, deposit refunds and partial refund accounting. |
| Flexa Wholesale | Existing 7% application fee on eligible destination charges with at least 50 minor units left. Otherwise no destination fee on that intent. | Approve fallback handling, currency limits, fee refunds and reversal responsibility. |
| Flexa Services Local | Launch commission 0%, platform booking intent. | Confirm release after service, cancellations, dispute window and seller payouts. |
| Flexa Services Digital | Existing 15% order snapshot in digitalBilling. Payment deferred. | Classify fulfillment and store billing before enabling checkout. Approve refund and release rules. |
| Flexa Auto Parts | Platform intent. Delivery commission is separate from product commission. No distinct approved seller Connect rate established. | Approve product commission, return shipping, settlement and refund terms. |
| Video Boost | Native store products use store billing. No Connect seller allocation inferred. | Confirm store entitlements, revocations, refunds and web reconciliation separately. |

For each applicable module approve who bears Stripe and FX costs, rounding and settlement currency, transfer timing, payout schedule, reserve and failed payout handling, chargeback liability and proportional or full recovery after transfer. Store receipts and store refunds must stay separate from physical-commerce Connect flows. No store purchase was executed.

## Financial verification boundary

Local PostgreSQL tests exercised migration rollback to a savepoint, repeat application, authorization, stale writes, validation, actor/version history, charge fee deduplication, transaction snapshots and successful refund totals. The Super Admin summary covers the current USD page of Market and Beauty. Seller values are booked amounts. They do not establish available balances or net payouts. Fee and partial-refund data can be missing. The audit history uses inserts at the API layer. Production database grants and backup restore remain unverified.

The [read-only reconciliation query](../../scripts/qa/connect-reconciliation.sql) reads processed webhook records, separates mode and account, retains failed payouts after a paid notification and takes the maximum cumulative reversed amount per transfer. Duplicate and delayed signed fixtures were exercised locally. Investigate missing or inconsistent fields, currencies and destinations against Stripe. A payout may cover multiple sales. Never sum transfers and payouts as additional revenue. This query does not issue refunds, collect debt or trigger reversals. Existing post-payout recovery still requires review.

**No Stripe provider tests ran.** No authorized sandbox key pair, webhook secret or configured Replit connector was available. Provision these only on the test runner. Confirm Test Mode, separate endpoints for the correct account scopes and non-live event flags before sending funds. Record redacted provider IDs and reconcile each step by account, currency and balance transaction.

1. Complete hosted onboarding and verification, exercise restricted sellers and confirm country eligibility on the actual platform.
2. Run successful and declined purchases, replay requests with identical idempotency keys, change rules and verify previously booked amounts. Compare buyer total, fees, platform balance, seller balance, transfers and bank payouts including failures.
3. Exercise partial then full refunds before and after settlement, partial and full reversals, insufficient balance, disputes and chargebacks. Reconcile fees, recovery and status with the approved policy.
4. Replay valid, invalid, duplicated and delayed webhooks. Verify no duplicate financial postings. Exercise supported settlement currencies and FX, including rounding and currency-specific minor units. USD fixture arithmetic cannot establish Stripe FX correctness.

For rollback, pause payment writes and automated retries, preserve event IDs, snapshots, audit rows and recovery reservations, reconcile in-flight objects with Stripe and revert application changes to the last compatible version. Retain additive tables. Restore a backup in isolation and compare balances before resuming. Never roll back an external transfer by deleting a database row. A production restore drill has not run.

## Screens and native compatibility

Chromium rendered the actual web commission component in isolation with a fixture user, local auth token, Express and PostgreSQL. The [1440](web-1440.png), [768](web-768.png), [390](web-390.png) and [320](web-320.png) captures matched the prior files byte for byte. All four had zero document overflow. Invalid input blocked saving. The new [loading](web-loading.png), [error](web-error.png) and [empty](web-empty.png) captures used a delayed request, an injected 503 and an empty response fixture, respectively. Retry reached the empty state. These are browser screenshots.

The component renderer exercised empty data, decimal comma entry and save payloads with mock controls and API. No iOS simulator, Android emulator, connected device or authorized device farm was available. No native screenshots were obtained. Both platforms still require native Super Admin and denied-role checks, onboarding, checkout, payment failures, history, refund management, balances, state transitions, keyboard and safe area, accessibility and localization checks. Confirm store purchase separation on devices.

Both Hermes exports completed. The OTA production gate exited 1 before querying finished builds because EXPO_TOKEN was unavailable. Local fingerprints were iOS `a74dc868cd94b9d3bbd4819699c08d819f710346` and Android `9bdb93b24f5dcf85c1cc8e962b42f89e9c575390`. Rerun the gate in the authorized EAS environment and compare each platform against its production binary. A missing match requires a new build for that platform. No signed build or OTA compatibility is claimed.

## Regression results

| Run | Result |
| --- | --- |
| API Vitest with Boost, catalog and restaurant database opt-ins on isolated PostgreSQL | 2,220 passed, 305 files |
| API Node .mjs tests and separate MonCash Vitest file outside default discovery | 5 and 12 passed |
| Standalone API and web JS suites plus native pricing and engagement via tsx | 74 passed |
| Web Node and web Vitest with JSDOM | 217 and 134 passed |
| Mobile Node and overlapping release preflight | 789 passed, 55 preflight files passed |
| Workspace typecheck, API build, Vite production build, iOS and Android exports | Passed. Vite chunk warnings remain. Exports are unsigned. |
| Biome lint of 11 changed TypeScript files | Exit 0 with 134 warnings and 3 informational diagnostics. No workspace lint script. |
| Native wallet-monitor exclusion and admin navigation translation keys | Passed, 59 keys |
| Production gate | Exit 2 with 37 passes, zero automatic failures and four reviews required |
| EAS runtime gate | Blocked before remote lookup |

No skipped cases in these completed regression runs. The six previous database skips ran with local fixtures. The first typecheck caught a missing seller country selection and an incomplete return path. Both were fixed. The standalone Node run required tsx to resolve TypeScript imports. Two Nginx assertions exposed missing SPA prefix protections. Nested crawler locations preserve previews. Nginx 1.26.3 with local ports, fixture files and a loopback preview origin passed syntax and HTTP checks for both SPA roots, detail routes, static files and crawler targets. No test assertions were relaxed.

The four manual reviews are Apple privacy labels, Google Play Data Safety, current store rules and device visual QA. [GitHub PR checks](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/816/checks) are separate from the production gate. Publication workflows were excluded.
