import {
  pgTable,
  serial,
  integer,
  text,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { transactionsTable } from "./transactions";

/** Durable provider/refund/dispute work deferred while escrow is processing. */
export const settlementRecoveryReservationsTable = pgTable("settlement_recovery_reservations", {
  id: serial("id").primaryKey(),
  transactionId: integer("transaction_id").notNull().references(() => transactionsTable.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  referenceId: text("reference_id").notNull(),
  status: text("status").notNull().default("pending"),
  reason: text("reason").notNull(),
  payload: jsonb("payload"),
  createdByUserId: integer("created_by_user_id").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (t) => ({
  dedupe: uniqueIndex("settlement_recovery_reservation_uidx")
    .on(t.transactionId, t.kind, t.referenceId),
  pendingIdx: index("settlement_recovery_pending_idx")
    .on(t.status, t.createdAt),
}));

export type SettlementRecoveryReservation = typeof settlementRecoveryReservationsTable.$inferSelect;

// One durable request per cumulative target. A pending request is resumed
// before considering newer losses, including after a process crash.
export const sellerTransferRecoveriesTable = pgTable("seller_transfer_recoveries", {
  recoveryKey: text("recovery_key").primaryKey(),
  transactionId: integer("transaction_id").notNull().references(() => transactionsTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  transferId: text("transfer_id").notNull(),
  accountId: text("account_id").notNull(),
  originalCents: integer("original_cents").notNull(),
  targetCents: integer("target_cents").notNull(),
  amountCents: integer("amount_cents").notNull(),
  recoveredCents: integer("recovered_cents").notNull().default(0),
  debtCents: integer("debt_cents").notNull().default(0),
  insufficientCount: integer("insufficient_count").notNull().default(0),
  debtRecordedAt: timestamp("debt_recorded_at", { withTimezone: true }),
  retryAt: timestamp("retry_at", { withTimezone: true }),
  reversalId: text("reversal_id").unique(),
  status: text("status").notNull().default("pending"),
  sources: jsonb("sources").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, t => ({
  target: uniqueIndex("seller_recovery_target_idx").on(t.transferId, t.targetCents),
  order: index("seller_recovery_order_idx").on(t.transactionId),
}));
