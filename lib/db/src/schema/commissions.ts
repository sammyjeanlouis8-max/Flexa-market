import { sql } from "drizzle-orm";
import {
  boolean, check, integer, pgTable, primaryKey, text, timestamp,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const commissionRevisionsTable = pgTable("commission_revisions", {
  scope: text("scope").notNull(),
  version: integer("version").notNull(),
  bps: integer("bps").notNull(),
  enabled: boolean("enabled").notNull(),
  actor: integer("actor").notNull().references(() => usersTable.id),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ name: "commission_revisions_pkey", columns: [t.scope, t.version] }),
  check("commission_revisions_scope_check", sql`${t.scope} IN ('market_pro','market_free','beauty_full','beauty_deposit')`),
  check("commission_revisions_version_check", sql`${t.version} > 0`),
  check("commission_revisions_bps_check", sql`${t.bps} BETWEEN 0 AND 10000`),
]);

export const stripeChargeFeesTable = pgTable("stripe_charge_fees", {
  chargeId: text("charge_id").primaryKey(),
  intent: text("intent").notNull().unique("stripe_charge_fees_intent_key"),
  balanceId: text("balance_id").notNull().unique("stripe_charge_fees_balance_id_key"),
  currency: text("currency").notNull(),
  fee: integer("fee").notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("stripe_charge_fees_fee_check", sql`${t.fee} >= 0`)]);
