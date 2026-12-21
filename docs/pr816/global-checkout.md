# Physical checkout implementation and release decision

[Draft PR #816](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/816) · [Files relative to a3baf34](files.txt) · [Country and store review with source URLs](compliance.md) · [Tax owner checklist](tax-owner-checklist.md)

**Hold release.** No merge into main, deployment, OTA, store submission, paid service activation, production database operation or real transaction. Live settings are unchanged. No jurisdiction is authorized by this change. Flexa Music stays disabled. The owner alone may later perform a legitimate low-value purchase after approval. Stripe test credentials are optional for implementation. Provider verification remains outstanding.

The earlier [module audit](readiness.md) and [evidence](README.md) describe previous revisions. This report updates them for b2427a9 (checkout), 1f91b84 (main including Wholesale #819 integrated into this branch), 86ab056 and 63cb990 (desktop and form corrections), and 98ce77a (Stripe Tax expansion). The PR records the evidence commit and hosted CI status.

## Deployment impact

The five legacy Market POST paths for Stripe checkout and payment intents, listing purchase, cart checkout and BNPL checkout return HTTP 409 FULFILLMENT_REQUIRED. They lack verified tax and fulfillment inputs. **Deploying now would interrupt purchases, including legacy clients.** Confirm every client and payment entry point, including offers, BNPL, older versions and deep links, before cutover. A compatible client rollout, compliant fallback or approved maintenance window is required. Prior orders remain in their original flows. Other modules do not inherit this tax implementation. No digital purchase was moved into physical checkout.

## Implemented boundaries

- Web and native clients share form logic and API contracts through lib/finance/fulfillment.ts. Open /fulfillment for orders, ?view=settings for sellers and ?view=admin for monitoring and tax configuration. React Native uses native controls, camera capture and external Stripe Checkout. The four languages cover the new shared flow. Some backend status codes and administrative text need language review.
- Seller terms cover pickup, personal delivery and carriers, hours, timing, fees, free threshold, instructions, restrictions and service areas. Eligibility is checked per seller and country. Radius-based delivery is unavailable without trusted distance verification. Each seller needs a separate quote and payment. No atomic multi-merchant payment is promised.
- The existing Connect onboarding and country rules are reused. New USD orders require matching account ownership, active capabilities, approved jurisdiction, seller, product and method. Stripe Checkout runs on the connected account with the existing buyer fee and seller commission as application fee. No new platform wallet, transfer queue or payout schedule. Direct orders are excluded from legacy escrow release. Fulfillment actions do not move funds. Obtain explicit approval of this model before enabling it.
- The server snapshots the price, commission, tax, location and seller terms. It reserves inventory, uses request and Stripe idempotency keys and checks payment details before recording a completed transaction. The separate raw signed /api/stripe/connect/webhook uses the existing event deduplication mechanism. Preserve /api/stripe/webhook for platform events. Verify connected events for Checkout completion and expiration, charges, refunds, disputes, account changes and payouts. Balance records distinguish actual settlement and fees. Payout monitoring is not a bank reconciliation.
- Stripe Tax uses the pickup or destination address, inclusive or exclusive pricing and approved line codes. Absent approval or breakdown blocks payment. A successful charge records the tax transaction. Cumulative confirmed full refunds trigger a full reversal. Partial refunds require review. The scoped tax report exposes dated sales and adjustments. No automatic tax filing, remittance, partial allocation or facilitator collection is enabled.
- Orders use locked, versioned transitions with separate payment, refund and dispute fields. The buyer can retrieve an expiring order-bound encrypted PIN. The seller submits it under attempt limits. Handover invalidates it. Unattended personal delivery requires opt-in, reviewed products, location confirmation and evidence. In-app notifications, failed attempts, rescheduling, customer issue reporting and support review are included. Cancellation and refund requests enter review. Staff must separately authorize and execute money movement. No automatic consumer deadline applies.
- Tracking links are constructed for UPS, USPS and FedEx. Entering tracking does not prove delivery. Carrier milestones and customer receipt are manual. No authenticated carrier feed, GPS collection, driver network or continuous tracking was added.
- Evidence uses a restricted JPEG input up to 5 MiB, ffmpeg re-encoding, private Wasabi storage, participant or scoped staff access, expiring signed links and access logs. A photo cannot establish authenticity or extinguish a dispute. No real bucket was tested. Verify private bucket policy, encryption, version retention, deletion protection, lifecycle, legal holds, abuse handling and orphan cleanup. Capture only the package and safe location.
- APIs enforce roles and country scope. Super Admin controls regional changes. Narrow city or department roles cannot use country aggregates. Finance commission editing remains restricted to Super Admin. Monitor views show up to 100 recent orders. Review pagination, customer support escalation, notification delivery, accessibility, address masking, retention and deletion before wider use.

## Database, configuration and recovery

The additive startup migration market_fulfillment.v1 in artifacts/api-server/src/lib/marketFulfillmentMigration.ts adds market_jurisdictions, market_seller_terms, market_fulfillments, market_fulfillment_audit, market_direct_balances and market_tax_adjustments. US/FL, HT/* and DO/* start disabled. Repeated application ran on disposable PostgreSQL. Existing commission migrations remain in this PR. No production migration or production rollback rehearsal was performed.

Use existing secure server configuration. Verify HTTPS FRONTEND_URL, STRIPE_CONNECT_MODE matching the production endpoint, distinct STRIPE_CONNECT_WEBHOOK_SECRET, a protected 32-byte base64 MARKET_PIN_KEY with a rotation plan, MARKET_APPROVALS, the existing Wasabi server credentials, a private WASABI_PROOF_BUCKET distinct from public media, WASABI_PROOF_PRIVATE_VERIFIED only after validation, PROOF_RETENTION_DAYS from 1 to 3650 and a working ffmpeg executable. Confirm the deployed Stripe API version, connected webhook subscriptions, rate limits, key rotation and redaction. Never put secrets in app bundles, screenshots or PRs.

1. Back up and rehearse restoration in isolation. Record schema versions and reconcile pre-change orders, inventory, payments and provider balances.
2. To stop intake, disable the affected region and withdraw its approval. Preserve webhook handling, keys, evidence access and historical order support. Disabling new quotes cannot invalidate an existing hosted session.
3. Identify open sessions and reserved stock. Check Stripe before expiring sessions or releasing stock. Reconcile delayed, duplicate and out-of-order events, tax IDs, adjustments, application fees and seller balances. Escalate uncertain provider outcomes without repeating charges or refunds.
4. Drain or retain a compatible handler for active orders before rolling back clients and API. Keep legacy purchase paths blocked where compliance is unverified. Retain additive tables, provider IDs and audit data. Use a forward fix for discrepancies. Do not drop data or rewind a production ledger over new financial activity.

## Verification evidence

Local runs used disposable PostgreSQL and simulated external responses. Counts below are separate runs with overlapping coverage.

| Check | Observed result |
| --- | --- |
| API Vitest with Boost, Restaurant and Catalog database cases enabled | 2,255 passed in 308 files, no skips. Two earlier HTTP import timeouts passed serially and in the full rerun. Additional API Node tests 5 passed and MonCash 12 passed. |
| Targeted fulfillment after Tax expansion | 7 passed including the temporary PostgreSQL scenario, authenticated quotes, repeated payment initiation, PIN access and replay, evidence checks, support review, partial and cumulative full refund reconciliation. |
| Web | 217 Node tests and 134 Vitest tests passed. Fixed the compact desktop button regression from Wholesale and reran both suites. Vite production build passed with source map and chunk warnings. |
| Mobile and additional suites | 792 Node tests passed, 55 preflight files passed, 74 supplemental tests passed. Unsigned Expo exports for both platforms succeeded. No signed binary or device validation. |
| Compilation and lint | Workspace TypeScript and build passed. No workspace lint script. Extended Biome scan found 67 errors across the PR's 76 TypeScript files. Comparison with main found 68 on existing files and no increase per file and rule. This is not a clean lint result. |
| Release gate | Blocked with 37 automated passes and 4 manual items. App Store privacy labels, Play Data Safety, current store guidelines and device visual QA remain outstanding. |
| OTA | Production channel check stopped because EXPO_TOKEN was unavailable. Local fingerprints iOS a74dc868cd94b9d3bbd4819699c08d819f710346 and Android 9bdb93b24f5dcf85c1cc8e962b42f89e9c575390 require comparison against finished production binaries. Recompute at release. A mismatch requires a new build for that platform. |

### Browser captures

Chromium rendered the actual React page in an isolated harness with fixture identity, local API and database, simulated seller availability and production CSS. Saved settings returned HTTP 200. Consent started unchecked. Switching to pickup removed delivery fields. Each measured viewport had zero horizontal overflow. These images do not demonstrate provider checkout, app-wide navigation or native execution.

[English tax dashboard, 1440 px](global-tax.png) · [French seller settings, 768 px](global-seller.png) · [Haitian Creole delivery, 390 px](global-checkout.png) · [Spanish order list, 320 px](global-orders.png)

## Owner decisions and remaining verification

1. Review the country matrix and tax checklist. Approve responsible parties, fee treatment, refunds and reversals, disputes, negative balances, payout terms, restricted goods, carrier terms, retention and consumer remedies. Confirm every undefined module policy in the earlier audit. No new rates were chosen.
2. Confirm Stripe seller eligibility and the direct-charge model. Verify actual onboarding, account verification, success and decline, retries after timeouts, settlement, transfers where applicable, payouts and failures, refunds, fee recovery, disputes, chargebacks, tax reversals and webhook delivery. No provider end-to-end test was performed. FX, non-USD orders and international shipping remain unsupported. A small purchase alone cannot validate these cases.
3. Complete private storage, recovery, migration rehearsal and client cutover checks. Verify account deletion, privacy disclosures, support procedures and review access. Exercise all checkout, handover, cancellation, refund, error, loading and accessibility paths on physical or simulated iOS and Android, including actual camera use and return from Stripe. No devices or native screenshots were available here.
4. Provide EAS access through secure configuration. Compare both runtimes, review hosted CI and remaining lint findings, finish manual gates and authorize a release separately. Do not publish an OTA on the basis of an unsigned export.
