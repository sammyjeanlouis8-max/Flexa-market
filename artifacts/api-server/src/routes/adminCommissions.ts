import { Router } from "express";
import { pool } from "@workspace/db";
import { z } from "zod";
import { requireSuperAdmin } from "../middlewares/auth";
import { currentRules, saveRule, scopes } from "../lib/commissionRules";

const router = Router();
const path = "/admin/commissions";
const schema = z
  .object({
    scope: z.enum(
      Object.keys(scopes) as [keyof typeof scopes, ...(keyof typeof scopes)[]],
    ),
    version: z.number().int().min(0).max(2147483646),
    enabled: z.boolean(),
    bps: z.number().int().min(0).max(10000),
  })
  .strict();

// Restrict the summary to the displayed page and a single settlement currency.
// Unknown amounts must not be counted as zero.
export const reportSql = `
WITH sales AS (
 SELECT 'Market' AS module,t.id,t.created_at AS date,t.stripe_payment_intent_id AS intent,
 round(t.amount::numeric*100)::bigint AS sales,
 round(t.commission_amount::numeric*100)::bigint AS commission,
 round(t.seller_earnings::numeric*100)::bigint AS seller,
 round(t.commission_rate::numeric*10000)::int AS bps,t.payment_status AS status
 FROM transactions t WHERE t.type='purchase' AND t.payment_method='stripe'
 AND t.currency='USD' AND t.payment_status IN ('completed','refunded','partially_refunded')
 UNION ALL
 SELECT 'Beauty',id,created_at,stripe_payment_intent_id,
 CASE WHEN payment_mode='deposit' THEN deposit_minor_snapshot ELSE total_minor END,
 flexa_fee_minor_snapshot,
 (CASE WHEN payment_mode='deposit' THEN deposit_minor_snapshot ELSE total_minor END)-flexa_fee_minor_snapshot,
 (commission_policy_snapshot->>CASE WHEN payment_mode='deposit'
 THEN 'depositCommissionBasisPoints' ELSE 'fullPaymentCommissionBasisPoints' END)::int,payment_status
 FROM beauty_appointments WHERE currency='USD' AND stripe_payment_intent_id IS NOT NULL
 AND payment_status IN ('paid','deposit_paid','refunded','partial_refund')
 ORDER BY date DESC,module,id DESC LIMIT 21 OFFSET $1
)
SELECT s.module,s.id,s.date,s.status,s.bps,s.sales::float8,s.commission::float8,s.seller::float8,f.fee,
 CASE WHEN s.module='Market' THEN coalesce(
 (SELECT sum(amount_cents) FROM stripe_refund_ledger r WHERE r.transaction_id=s.id
 AND r.provider_status='succeeded' AND upper(r.currency)='USD'),
 CASE WHEN s.status='completed' THEN 0 END)
 WHEN s.status='refunded' THEN s.sales WHEN s.status<>'partial_refund' THEN 0 END::float8 AS refunds
 FROM sales s LEFT JOIN stripe_charge_fees f ON f.intent=s.intent AND f.currency='USD'
 ORDER BY date DESC,module,id DESC`;

router.get(path, requireSuperAdmin, async (req, res) => {
  const page = z
    .string()
    .regex(/^[1-9]\d{0,4}$/)
    .safeParse(req.query.page ?? "1");
  if (!page.success) {
    res.status(400).json({ error: "Paj envalid" });
    return;
  }
  const [rules, { rows }, history] = await Promise.all([
    currentRules(),
    pool.query(reportSql, [(Number(page.data) - 1) * 20]),
    pool.query(
      "SELECT scope,version,bps,enabled,actor,changed_at FROM commission_revisions ORDER BY changed_at DESC LIMIT 10",
    ),
  ]);
  res
    .set("Cache-Control", "private, no-store")
    .json({
      rules,
      transactions: rows.slice(0, 20),
      more: rows.length > 20,
      history: history.rows,
    });
});
router.put(path, requireSuperAdmin, async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !req.userId) {
    res.status(400).json({ error: "Règ envalid" });
    return;
  }
  if (!(await saveRule(parsed.data, req.userId))) {
    res.status(409).json({ error: "Règ la chanje. Rechaje paj la." });
    return;
  }
  res.json({ ok: true });
});
export default router;
