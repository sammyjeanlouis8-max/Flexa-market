import { pgTable, serial, integer, real, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * Tracks the $0.40 purchase commission earned by a referrer when
 * someone they referred makes a marketplace purchase > $15.
 *
 * Monetary values: prefer *_minor (integer cents). Float columns kept for
 * backward-compatible reads until fully backfilled.
 *
 * cycle_month = "YYYY-MM" of the purchase.
 * status:
 *   pending     — current-month earnings (locked)
 *   available   — past-month, ready to payout (or derived from pending+old month)
 *   processing  — payout in flight
 *   paid        — successfully paid out (Stripe or web fulfillment)
 *   withdrawn   — legacy wallet credit (treated as paid in UI)
 *   reversed    — source purchase refunded / reversed
 *   failed      — payout failed; may return to available
 *
 * Unique on transaction_id prevents duplicate commissions per purchase.
 */
export const promoPurchaseCommissionsTable = pgTable(
  "promo_purchase_commissions",
  {
    id: serial("id").primaryKey(),
    referrerUserId: integer("referrer_user_id").notNull().references(() => usersTable.id),
    buyerUserId: integer("buyer_user_id").notNull().references(() => usersTable.id),
    transactionId: integer("transaction_id"),
    purchaseAmount: real("purchase_amount").notNull(),
    commissionAmount: real("commission_amount").notNull().default(0.4),
    purchaseAmountMinor: integer("purchase_amount_minor"),
    commissionAmountMinor: integer("commission_amount_minor"),
    currency: text("currency").notNull().default("USD"),
    cycleMonth: text("cycle_month").notNull(), // "YYYY-MM"
    status: text("status").notNull().default("pending"),
    payoutId: integer("payout_id"),
    /** When commission becomes withdrawable (delivery + validation period). */
    availableAt: timestamp("available_at", { withTimezone: true }),
    /** Flexa Market net revenue (platform fee) at award time, minor units. */
    platformRevenueMinor: integer("platform_revenue_minor"),
    /** Referral rate in basis points (500 = 5%). */
    referralRateBps: integer("referral_rate_bps"),
    /** purchase = referred user bought; sale = referred user sold. */
    sourceType: text("source_type").notNull().default("purchase"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    /** One commission row per (order, referred user) — buyer purchase + seller sale can both award. */
    txReferredUidx: uniqueIndex("promo_purchase_commissions_tx_referred_uidx").on(
      t.transactionId,
      t.buyerUserId,
    ),
    referrerIdx: index("promo_purchase_commissions_referrer_idx").on(t.referrerUserId),
    statusIdx: index("promo_purchase_commissions_status_idx").on(t.status),
  }),
);

export type PromoPurchaseCommission = typeof promoPurchaseCommissionsTable.$inferSelect;
