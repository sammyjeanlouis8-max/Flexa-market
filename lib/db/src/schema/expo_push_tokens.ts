import { pgTable, text, serial, timestamp, integer, uniqueIndex, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const expoPushTokensTable = pgTable("expo_push_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  token: text("token").notNull(),
  deviceId: text("device_id"),
  platform: text("platform"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tokenIdx: uniqueIndex("expo_push_tokens_token_idx").on(table.token),
  /** Speeds logout / account-switch ownership transfers by install. */
  deviceIdIdx: index("expo_push_tokens_device_id_idx").on(table.deviceId),
}));

export type ExpoPushToken = typeof expoPushTokensTable.$inferSelect;
