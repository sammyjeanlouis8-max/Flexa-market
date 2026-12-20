import { pool } from "@workspace/db";
import type Stripe from "stripe";
import { BEAUTY_PAYMENT_POLICY } from "./beautyPaymentPolicy";

export const scopes = {
  market_pro: "Flexa Market · Pro",
  market_free: "Flexa Market · Gratis",
  beauty_full: "Séduire Beauty · Peman konplè",
  beauty_deposit: "Séduire Beauty · Depo",
};
export type Scope = keyof typeof scopes;
type Revision = {
  scope: Scope;
  version: number;
  bps: number;
  enabled: boolean;
};
export async function currentRules() {
  const { rows } =
    await pool.query<Revision>(`SELECT DISTINCT ON (scope) scope,version,bps,enabled
 FROM commission_revisions ORDER BY scope,version DESC`);
  return (Object.keys(scopes) as Scope[]).map((scope) => ({
    scope,
    label: scopes[scope],
    version: 0,
    enabled: false,
    bps: null as number | null,
    ...rows.find((row) => row.scope === scope),
  }));
}

export async function saveRule(rule: Revision, actor: number) {
  // Concurrent saves of the same revision cannot both win.
  const result = await pool.query(
    `INSERT INTO commission_revisions(scope,version,bps,enabled,actor)
 SELECT $1,$2::integer+1,$3,$4,$5 WHERE $2=(SELECT coalesce(max(version),0)
 FROM commission_revisions WHERE scope=$1)
 ON CONFLICT DO NOTHING RETURNING version`,
    [rule.scope, rule.version, rule.bps, rule.enabled, actor],
  );
  return result.rowCount === 1;
}

export async function activeRates() {
  const rates: Partial<Record<Scope, number>> = {};
  for (const rule of await currentRules())
    if (rule.enabled && rule.bps !== null) rates[rule.scope] = rule.bps;
  return rates;
}
export async function beautyPolicy() {
  const rates = await activeRates();
  return {
    ...BEAUTY_PAYMENT_POLICY,
    fullPaymentCommissionBasisPoints:
      rates.beauty_full ??
      BEAUTY_PAYMENT_POLICY.fullPaymentCommissionBasisPoints,
    depositCommissionBasisPoints:
      rates.beauty_deposit ??
      BEAUTY_PAYMENT_POLICY.depositCommissionBasisPoints,
  };
}

// Charge events can precede order persistence. Join later by PaymentIntent.
export async function recordChargeFee(
  charge: Stripe.Charge,
  getClient: () => Promise<Stripe>,
) {
  if (
    !charge.paid ||
    !charge.captured ||
    !charge.payment_intent ||
    !charge.balance_transaction
  )
    return;
  const intent =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent.id;
  const balance =
    typeof charge.balance_transaction === "string"
      ? await (
          await getClient()
        ).balanceTransactions.retrieve(charge.balance_transaction)
      : charge.balance_transaction;
  const source =
    typeof balance.source === "string" ? balance.source : balance.source?.id;
  if (source !== charge.id) throw new Error("Unmatched balance transaction");
  await pool.query(
    `INSERT INTO stripe_charge_fees(charge_id,intent,balance_id,currency,fee)
 VALUES ($1,$2,$3,$4,$5) ON CONFLICT (charge_id) DO NOTHING`,
    [
      charge.id,
      intent,
      balance.id,
      balance.currency.toUpperCase(),
      balance.fee,
    ],
  );
}
