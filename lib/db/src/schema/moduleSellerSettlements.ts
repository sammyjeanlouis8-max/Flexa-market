import { pgTable, integer, text, timestamp, primaryKey, index, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { usersTable } from "./users";

/** A new checkout's immutable payout obligation. No migration backfill. */
export const moduleSellerSettlementsTable=pgTable("module_seller_settlements",{
  module:text("module").notNull(),
  orderId:integer("order_id").notNull(),
  buyerId:integer("buyer_id").notNull().references(()=>usersTable.id),
  sellerId:integer("seller_id").notNull().references(()=>usersTable.id),
  country:text("country").notNull(),
  route:text("route").notNull(),
  currency:text("currency").notNull(),
  grossMinor:integer("gross_minor").notNull(),
  commissionMinor:integer("commission_minor").notNull(),
  sellerMinor:integer("seller_minor").notNull(),
  source:text("source").notNull(),
  paymentRef:text("payment_ref").notNull().unique(),
  status:text("status").notNull().default("held"),
  stripeDestination:text("stripe_destination"),
  stripeTransferId:text("stripe_transfer_id").unique(),
  settlementGrossMinor:integer("settlement_gross_minor"),
  settlementSellerMinor:integer("settlement_seller_minor"),
  stripeChargeId:text("stripe_charge_id"),
  recoveryPending:integer("recovery_pending").notNull().default(0),
  recoveredMinor:integer("recovered_minor").notNull().default(0),
  recoveryTargetMinor:integer("recovery_target_minor").notNull().default(0),
  buyerAcceptedAt:timestamp("buyer_accepted_at",{withTimezone:true}),
  createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
  updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
},t=>({
  pk:primaryKey({columns:[t.module,t.orderId]}),
  held:index("module_seller_settlements_held_idx").on(t.status,t.createdAt),
  moduleCheck:check("module_seller_settlements_module_check",sql`${t.module} IN ('wholesale','restaurant','restaurant_reservation','beauty','services','autoparts')`),
  ids:check("module_seller_settlements_ids_check",sql`${t.orderId}>0 AND ${t.buyerId}<>${t.sellerId}`),
  route:check("module_seller_settlements_route_check",sql`${t.route} IN ('fm_wallet','stripe_connect')`),
  currency:check("module_seller_settlements_currency_check",sql`${t.currency} ~ '^[A-Z]{3}$' AND (${t.source}<>'fm_card' OR ${t.currency}='USD')`),
  amount:check("module_seller_settlements_amount_check",sql`${t.grossMinor}>0 AND ${t.commissionMinor}>=0 AND ${t.sellerMinor}>=0 AND ${t.commissionMinor}+${t.sellerMinor}=${t.grossMinor}`),
  source:check("module_seller_settlements_source_check",sql`${t.source} IN ('stripe','fm_card') AND (${t.source}<>'fm_card' OR (${t.module}='wholesale' AND ${t.route}='fm_wallet'))`),
  status:check("module_seller_settlements_status_check",sql`${t.status} IN ('held','paid','review','cancelled')`),
}));
