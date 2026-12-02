import { pgTable, serial, integer, text, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * Anonymized AI image-scan usage events.
 * Stores only content hash + metadata — never the image bytes.
 */
export const aiScanEventsTable = pgTable(
  "ai_scan_events",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
    /** sha256 of image buffer (or barcode/qr payload hash). */
    contentHash: text("content_hash").notNull(),
    /** search | product_suggest | barcode | qr */
    mode: text("mode").notNull(),
    language: text("language").notNull().default("en"),
    confidence: text("confidence"),
    success: boolean("success").notNull().default(false),
    latencyMs: integer("latency_ms"),
    approxTokens: integer("approx_tokens").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index("ai_scan_events_user_idx").on(t.userId),
    modeIdx: index("ai_scan_events_mode_idx").on(t.mode),
    createdIdx: index("ai_scan_events_created_idx").on(t.createdAt),
    hashIdx: index("ai_scan_events_hash_idx").on(t.contentHash),
  }),
);

export type AiScanEvent = typeof aiScanEventsTable.$inferSelect;
