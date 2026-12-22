import { pgTable, text, serial, timestamp, integer, boolean, jsonb, index } from "drizzle-orm/pg-core";

/** Append-only audit trail for listing moderation decisions (AI + admin). */
export const listingModerationEventsTable = pgTable("listing_moderation_events", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull(),
  event: text("event").notNull(),
  actorId: integer("actor_id"),
  reason: text("reason"),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  byListing: index("listing_moderation_events_listing_idx").on(t.listingId, t.createdAt),
}));

/**
 * One row per admin review queue scope (country or "global").
 * `active` is flipped atomically so only ONE grouped notification is sent while
 * the queue stays non-empty; it is reset when the queue empties.
 */
export const adminReviewQueueNoticeTable = pgTable("admin_review_queue_notice", {
  scope: text("scope").primaryKey(),
  active: boolean("active").notNull().default(false),
  pendingCount: integer("pending_count").notNull().default(0),
  notifiedAt: timestamp("notified_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
