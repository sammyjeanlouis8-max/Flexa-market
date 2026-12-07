import { pgTable, serial, integer, text, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * Referral commission payouts — monetary only (separate from referral_points).
 * Amounts are always integer minor units (e.g. USD cents).
 *
 * method:
 *   stripe — US (and other Connect-eligible) Stripe Transfer
 *   web_request — Haiti (and web-only countries); fulfilled on flexamarket.com
 *
 * status: pending | processing | paid | failed | cancelled
 */
export const referralPayoutsTable = pgTable(
  "referral_payouts",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull().default("USD"),
    method: text("method").notNull(),
    status: text("status").notNull().default("pending"),
    country: text("country"),
    stripeTransferId: text("stripe_transfer_id"),
    stripeAccountId: text("stripe_account_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    failureReason: text("failure_reason"),
    commissionIds: text("commission_ids").notNull().default("[]"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => ({
    idempotencyUidx: uniqueIndex("referral_payouts_idempotency_uidx").on(t.idempotencyKey),
    userIdx: index("referral_payouts_user_idx").on(t.userId),
    statusIdx: index("referral_payouts_status_idx").on(t.status),
  }),
);

export type ReferralPayout = typeof referralPayoutsTable.$inferSelect;
