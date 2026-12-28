import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";

/**
 * LEGAL REVIEW REQUIRED — draft commercial terms for Flexa Wholesale B2B.
 * Do not advertise escrow, Trade Assurance, or guaranteed refunds unless
 * corresponding legal/financial infrastructure exists.
 */
export default function WholesaleTerms() {
  return (
    <WholesalePageGate>
      <WholesaleShell
        title="Wholesale Terms & Conditions"
        subtitle="Draft for business and legal review — not a guarantee of escrow or Trade Assurance."
      >
        <article className="prose prose-sm max-w-none dark:prose-invert space-y-4 rounded-2xl border border-border/70 bg-white p-5 dark:bg-[hsl(152,16%,12%)]">
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
            <strong>Flagged for legal review.</strong> These terms are operational draft copy for product
            flows. They are not final counsel-approved contracts.
          </p>
          <section>
            <h2>1. Quotation validity</h2>
            <p>
              Quotations are valid until the stated expiration date. Expired quotations cannot be accepted
              or paid without a revised quotation from the supplier.
            </p>
          </section>
          <section>
            <h2>2. Payment obligations</h2>
            <p>
              After acceptance, payment requests must be settled through Flexa-supported methods only.
              Card numbers must never be shared in chat. Payment confirmation requires verified Stripe
              webhooks or validated FM Card debit — never a client-only success callback.
            </p>
          </section>
          <section>
            <h2>3. Supplier responsibilities</h2>
            <p>
              Suppliers must honor accepted quotations, maintain accurate inventory, and update shipping
              status honestly. Silent edits of accepted quotations are prohibited.
            </p>
          </section>
          <section>
            <h2>4. Delivery responsibilities</h2>
            <p>
              Delivery estimates are commercial estimates, not platform-guaranteed transit times unless
              separately contracted.
            </p>
          </section>
          <section>
            <h2>5. Cancellation rules</h2>
            <p>
              Cancellation after payment follows order status rules and applicable refund procedures.
              Platform may cancel fraudulent or prohibited transactions.
            </p>
          </section>
          <section>
            <h2>6. Refund procedures</h2>
            <p>
              Refunds are processed through the original payment rail when eligible. Flexa does not
              advertise guaranteed refunds or Alibaba-style Trade Assurance unless that infrastructure
              is contractually live.
            </p>
          </section>
          <section>
            <h2>7. Dispute resolution</h2>
            <p>
              Parties may open disputes from the order dashboard. Administrators may review evidence and
              update dispute status. This is not an escrow service unless separately enabled.
            </p>
          </section>
          <section>
            <h2>8. Prohibited transactions</h2>
            <p>
              Illegal goods, fraud, misrepresented inventory, and payment circumvention are prohibited.
            </p>
          </section>
          <section>
            <h2>9. Fraud prevention</h2>
            <p>
              Flexa may delay, reverse, or freeze suspicious payments and require identity verification.
            </p>
          </section>
          <section>
            <h2>10. Platform fees</h2>
            <p>
              Applicable platform and payment-processing fees may be deducted or invoiced according to
              seller agreements and Stripe fee schedules. Seller payouts require verified Stripe Connect
              eligibility where applicable.
            </p>
          </section>
        </article>
      </WholesaleShell>
    </WholesalePageGate>
  );
}
