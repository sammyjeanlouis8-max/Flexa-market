# Owner checklist for Stripe Tax and filing

No registration, provider subscription, tax return, remittance or payment has been submitted. Keep every region disabled until the applicable items are verified. Keep production credentials in the existing secure configuration.

## Before configuring a region

- [ ] Obtain a written determination from a qualified local adviser on nexus, facilitator status, merchant of record, sourcing for pickup and delivery, effective dates, invoicing, exemptions, refund obligations and record retention. Include county or municipal taxes. See the [country review](compliance.md).
- [ ] Determine the legally responsible collector for each sale. If Flexa must collect, keep this route disabled. The direct-charge implementation only handles approved seller liability. A filing service does not change liability.
- [ ] Verify each seller's Connect account, capabilities, banking and product eligibility with Stripe. Approve the application fee base, fee tax treatment, inclusive or exclusive prices, payout terms, returns, partial credits and chargeback liability. Keep unapproved methods and goods excluded.
- [ ] Complete registration with each authority. Record evidence, frequency, filing periods and start dates securely. Configure the same registrations, origin address and tax settings in the liable Stripe account. Review any cost before enabling a paid product.
- [ ] Map approved listing IDs and their category or subcategory IDs to Stripe product tax codes. Classify the buyer fee and delivery separately. Verify exemptions and zero-tax cases individually. Exclude restricted products from unattended handover.

## With the deployment administrator

- [ ] Create the disabled country and region in Tax Configuration. Verify registration and provider externally. Have the authorized database administrator record the evidence reference in the change log and set the corresponding market_jurisdictions registration and provider fields to verified. Keep filing and remittance statuses accurate. These values are not synchronized from the authorities.
- [ ] Configure MARKET_APPROVALS on the server following the strict schema in artifacts/api-server/src/lib/marketTax.ts. Supply account, country, region, liability, pricing, revision matching the next saved jurisdiction version, buyerFeeCode, deliveryCode, products keyed by category with code, listings and unattended, methods, validUntil and allowVerifiedZero. Do not set the last flag for an unverified exemption. Use separate entries for each eligible account. Confirm how a change or expiry blocks new quotes.
- [ ] Verify account-scoped Stripe Tax calculation, breakdown, transaction posting and reversal responses against the deployed API version. Compare a tax-inclusive and exclusive invoice, taxable delivery, fee, pickup, zero, missing registration, rejected location, duplicate event, cancelled payment and partial and full return against approved examples. Confirm receipts and disclosures with counsel.
- [ ] Verify webhook routing, retry handling, private evidence and security settings in the [implementation report](global-checkout.md). Leave activation to Super Admin after all release checks. Do not use a real purchase to bypass missing configuration.

## Filing and remittance

- [ ] Verify that TaxJar AutoFile or an equivalent provider covers each jurisdiction, liable entity, currency and direct-charge data source. Approve fees, authorizations and bank debit separately. Assign a filing owner, backup, calendar and reconciliation reviewer.
- [ ] Map the authenticated GET /api/fulfillment/admin/tax-records report to the provider's required import. Request from and to in UTC ISO format with Z, inclusive start and exclusive end, up to 366 days per request. Page through results and match sale references and refund IDs once. Supply any additional invoice, exemption and locality fields securely from the source documents. No automated submission adapter is enabled.
- [ ] Resolve partial adjustments with missing tax allocation before filing. Reconcile gross, collected tax, refunded tax, actual processor fees, application fees, net proceeds and bank payouts to Stripe and the ledger. Check prior-period credits, amendments, rounding and zero returns. Collected less reversed tax alone is not a legal return calculation.
- [ ] Validate the first draft with the adviser. After separate authorization, retain filing acknowledgments, payment confirmations and exceptions before changing status. Review renewals, economic nexus and provider failures each period.
