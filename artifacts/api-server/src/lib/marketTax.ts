import { getStripeOnlySellerCountryCode } from "./usSellerPayoutPolicy";
import type Stripe from "stripe";
import { z } from "zod";
import { check, address } from "./marketFulfillment";

// Deployment review and Super Admin activation are independent. No default
// registration, exempt product, commission, delivery tax code or FX assumption.
const code = z.string().regex(/^txcd_\d{8}$/);
const policy = z
  .object({
    account: z.string().regex(/^acct_[A-Za-z0-9]+$/),
    country: z.string().length(2),
    region: z.string(),
    liability: z.enum(["seller", "platform"]),
    revision: z.number().int().positive(),
    pricing: z.enum(["inclusive", "exclusive"]),
    buyerFeeCode: code,
    deliveryCode: code,
    products: z.record(
      z.string(),
      z
        .object({
          code,
          listings: z.array(z.number().int().positive()).min(1),
          unattended: z.boolean(), // reviewed ordinary physical goods only
        })
        .strict(),
    ),
    methods: z.array(z.enum(["pickup", "personal", "carrier"])),
    validUntil: z.string().datetime(),
    allowVerifiedZero: z.boolean(),
  })
  .strict();
export type Approval = z.infer<typeof policy>;
export type Jurisdiction = {
  country: string;
  region: string;
  enabled: boolean;
  registration: string;
  provider: string;
  liability: string | null;
  pricing: string | null;
  revision: number;
};
export function approvals(): Approval[] {
  try {
    return z
      .array(policy)
      .parse(JSON.parse(process.env.MARKET_APPROVALS ?? "[]"));
  } catch {
    return [];
  }
}
// Only new marketplace Direct Charges are gated. Keep webhooks, refunds and
// reconciliation available for existing orders even when checkout is paused.
export function directCheckoutEnabled() {
  return process.env.MARKET_DIRECT_CHECKOUT_ENABLED === "true";
}
export function configuration(j: Jurisdiction, account?: string) {
  const approval = approvals().find(
    (a) =>
      a.country === j.country &&
      a.region === j.region &&
      (!account || a.account === account) &&
      a.pricing === j.pricing &&
      a.revision === j.revision &&
      a.liability === j.liability &&
      Date.parse(a.validUntil) > Date.now(),
  );
  const errors = [];
  if (!directCheckoutEnabled()) errors.push("DIRECT_CHECKOUT_DISABLED");
  if (!getStripeOnlySellerCountryCode(j.country))
    errors.push("COUNTRY_UNSUPPORTED");
  if (!approval) errors.push("APPROVAL_REQUIRED");
  if (j.provider !== "verified" || j.registration !== "verified")
    errors.push("TAX_UNVERIFIED");
  if (!["inclusive", "exclusive"].includes(j.pricing ?? ""))
    errors.push("PRICING_REQUIRED");
  // Platform liability needs a separately authorized remittance and funds flow.
  if (j.liability !== "seller") errors.push("LIABILITY_REVIEW");
  if (
    !process.env.STRIPE_CONNECT_WEBHOOK_SECRET ||
    !["live", "test"].includes(process.env.STRIPE_CONNECT_MODE ?? "") ||
    !/^https:\/\/[a-z0-9.-]+$/i.test(process.env.FRONTEND_URL ?? "") ||
    Buffer.from(process.env.MARKET_PIN_KEY ?? "", "base64").length !== 32
  )
    errors.push("SERVER_CONFIGURATION");
  return { approval, errors };
}
export function checkTax(
  calc: Pick<
    Stripe.Tax.Calculation,
    | "amount_total"
    | "tax_amount_inclusive"
    | "tax_amount_exclusive"
    | "currency"
  >,
  base: number,
  allowZero: boolean,
) {
  const tax = calc.tax_amount_inclusive + calc.tax_amount_exclusive;
  check(
    calc.currency === "usd" &&
      Number.isSafeInteger(calc.tax_amount_inclusive) &&
      Number.isSafeInteger(calc.tax_amount_exclusive) &&
      calc.tax_amount_inclusive >= 0 &&
      calc.tax_amount_exclusive >= 0 &&
      Number.isSafeInteger(tax) &&
      (tax > 0 || (tax === 0 && allowZero)) &&
      calc.amount_total === base + calc.tax_amount_exclusive &&
      calc.amount_total <= 99999999 &&
      tax <= calc.amount_total,
    "TAX_UNVERIFIED",
  );
  return tax;
}
export async function calculateTax(
  stripe: Stripe,
  a: Approval,
  location: z.infer<typeof address>,
  pricing: string,
  items: { id: number; category: number; amount: number }[],
  fee: number,
  delivery: number,
) {
  const lines = items.map((i) => {
    const product = a.products[String(i.category)];
    check(product?.listings.includes(i.id), "CATEGORY_UNVERIFIED");
    return {
      amount: i.amount,
      reference: "listing-" + i.id,
      tax_code: product.code,
    };
  });
  if (fee)
    lines.push({
      amount: fee,
      reference: "buyer-fee",
      tax_code: a.buyerFeeCode,
    });
  if (delivery)
    lines.push({
      amount: delivery,
      reference: "delivery",
      tax_code: a.deliveryCode,
    });
  const calc = await stripe.tax.calculations.create(
    {
      currency: "usd",
      customer_details: {
        address_source: "shipping",
        address: {
          country: location.country,
          state: location.region,
          city: location.city,
          line1: location.street,
          postal_code: location.postal,
        },
      },
      line_items: lines.map((l) => ({
        ...l,
        tax_behavior: pricing === "inclusive" ? "inclusive" : "exclusive",
      })),
      expand: ["line_items.data.tax_breakdown"],
    },
    { stripeAccount: a.account },
  );
  check(
    calc.id &&
      calc.expires_at &&
      calc.expires_at > Date.now() / 1000 + 3600 &&
      calc.line_items?.data.length === lines.length &&
      !calc.line_items.has_more,
    "TAX_UNVERIFIED",
  );
  const expected = new Map(lines.map((line) => [line.reference, line.amount]));
  let lineTax = 0;
  for (const line of calc.line_items.data) {
    check(
      expected.has(line.reference) &&
        expected.get(line.reference) === line.amount &&
        Number.isSafeInteger(line.amount_tax) &&
        line.amount_tax >= 0 &&
        line.tax_breakdown?.length &&
        line.tax_breakdown.every(
          (rate) =>
            !["not_collecting", "not_supported"].includes(
              rate.taxability_reason,
            ),
        ) &&
        (line.amount_tax > 0 || a.allowVerifiedZero),
      "TAX_UNVERIFIED",
    );
    expected.delete(line.reference);
    lineTax += line.amount_tax;
  }
  const tax = checkTax(
    calc,
    lines.reduce((s, l) => s + l.amount, 0),
    a.allowVerifiedZero,
  );
  check(!expected.size && tax === lineTax, "TAX_UNVERIFIED");
  return { id: calc.id, tax, total: calc.amount_total };
}
