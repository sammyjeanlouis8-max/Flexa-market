# PR 816 · Legacy checkout cutover and recovery

**Production hold.** Revision c00ea12 follows c488def. This update changes the API, its database migration and its tests. Existing [browser captures and native audit](remediation/README.md) are historical. No signed build, store submission, OTA or live payment is part of this check.

## Client compatibility

The blanket refusal in the API router has been removed. Authentication and review now run on each handler. Existing success formats remain available only for a reviewed legacy sale. There are **zero seeded approvals**. On a fresh migration all five routes still refuse unapproved purchases. This is a rollout blocker for existing clients. Do not remove the guard to restore traffic.

| POST under /api | Checked with PostgreSQL and simulated provider responses |
| --- | --- |
| /stripe/checkout | Hosted URL and embedded session secret, conflict with an open PaymentIntent |
| /stripe/payment-intent | PaymentSheet order and secret, same retry across iOS and Android user agents, rejection of wrong owner, country and changed total |
| /bnpl/checkout | Enabled plan and amount bounds required, disabled provider denied, same session and order on retry |
| /listings/:id/purchase | Existing web wallet debit and purchase together, replay and banned seller denied. Other legacy rails require separate validation |
| /cart/checkout | Web wallet only, insufficient funds, rollback of first item and debit when second item loses stock, replay and native wallet refusal |

Use one fresh checkoutAttemptId per intended purchase and reuse it for every retry. Check order history after an uncertain outcome. The fallback without an attempt ID or payment reference can block repeat purchases of identical listings even after completion. Old app handling of 409, the review path and recovery must be tested on installed versions. User-agent fixtures do not establish device compatibility.

## Financial controls and outstanding decisions

* The new direct path uses the seller account and application fee. Never run a second seller transfer for direct orders. Existing legacy platform charges retain their separate settlement path. No commission, payout, custody or refund policy is approved by this change.
* The additive market_legacy.v1 migration introduces market_legacy_approvals, market_legacy_attempts and market_transfer_claims. Limit approval writes to a controlled database operator. Keep proof of approval outside the application with a non-sensitive reference. Require documented tax exemption including fees, seller and listing, category, exact USD price and delivery fee in minor units, geography, route, rail, method, reviewer and expiry. Replace an approval with a new row when terms change. Never provision a blanket exemption. Sellers using market_seller_terms use the new flow. Taxable, unsupported and unreviewed legacy combinations remain blocked.
* New direct and legacy checkout claims serialize by buyer and seller. Provider retries with changed parameters, unbound transfer retries or ambiguous claims require reconciliation. The provider retry window is capped at 23 hours. Never rotate keys or delete claims to clear an uncertain attempt. Match the order, charge, transfer group, account, amount, currency, reversal, dispute and refund ledger against Stripe before resolving manually.
* US eligibility remains conditional on account capabilities and verified jurisdiction. Haiti and Dominican Republic Stripe seller routes remain disabled by current policy. Confirm eligibility for the actual platform, agreement, currency and account with Stripe. No account-level proof was available. Use the [tax checklist](tax-owner-checklist.md). Verify registrations, seller liability, pricing, location and product codes, delivery fees, refunded tax and matching MARKET_APPROVALS revision. Keep platform-liable, unsupported currency and unconfigured cases disabled.

## Sequence for authorized operators

1. Rehearse on an isolated DigitalOcean restore to a separate target. Disconnect workers, outbound payments, mail and webhooks before starting services. Check the restore point, schema, order counts, balances, ledger totals per currency, unresolved refunds, claims and audit continuity. Record recovery time and data gap. A local PostgreSQL cold-copy restore cannot verify managed backups.
2. Inject only test credentials into isolated staging through the secret manager. Use STRIPE_CONNECT_MODE=test, matching test secret and publishable keys and separate webhook secrets for platform and Connect. Verify test mode on objects and events. Replay signed, tampered, reordered and duplicate events. Exercise onboarding, suspended capabilities, failed and successful charges, repeated requests, application fees, transfers, failed payouts, partial and full refunds, reversals and disputes. Reconcile balance transactions and tax to each order. Do not change production secrets.
3. Use a private staging Wasabi proof bucket distinct from public media. Verify anonymous read denial, conditional write protection, lifecycle, encryption, deletion restrictions and access by participants only. Check a canary signed link before and after expiry. Set WASABI_PROOF_PRIVATE_VERIFIED only after independent verification and approve PROOF_RETENTION_DAYS. Local tests exercise JPEG processing, private upload parameters and real SDK signing with dummy credentials.
4. Validate archived clients and new builds on iOS, Android and responsive web. Verify Apple team, certificate validity, profiles for app and widget, capabilities and Android signing key in remote EAS credentials. Do not revoke credentials or run a build-and-submit workflow. Verify store privacy forms and current rules. Require explicit build credit authorization. [Prior authenticated runtime comparison](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50643159353) rejected OTA for both platforms. Prepare new binaries and compare final fingerprints before considering future updates.
5. After separate authorization, take a fresh backup and drain checkout writes and settlement workers. Apply migrations first with all approvals off. Verify indexes, old order reads and idempotency. Deploy compatible API and clients, then enable only reviewed cohorts. Monitor duplicate attempts, declines, unmatched webhooks, fulfillment failures, tax differences, refunds and settlement holds. A main push triggers production deployment. Do not merge as a test.

## Rollback

Stop new checkouts, disable approvals and jurisdiction activation, pause outgoing transfers and retain authenticated event ingestion. Reconcile sessions already created at Stripe before retrying anything. Roll back to the last tested compatible API with the checkout gate and settlement workers held. Keep all additive tables, audit records, evidence and provider identifiers. Do not drop tables or rewind financial history. Restore to an isolated target only if data repair is required. Reconcile later provider events before any approved cutover. Resume workers only after verifying a single settlement per order and matching balances.
