import { pgTable, serial, integer, text, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { boostsTable, listingsTable } from "./listings";
import { usersTable } from "./users";

/**
 * Automatic promotional-video exposure ledger for server-side frequency caps.
 * Authenticated viewers use viewer_key = `u:<userId>` (cross-device).
 * Anonymous viewers use a hashed opaque session key.
 */
export const boostAutoExposuresTable = pgTable(
  "boost_auto_exposures",
  {
    id: serial("id").primaryKey(),
    viewerKey: text("viewer_key").notNull(),
    listingId: integer("listing_id")
      .notNull()
      .references(() => listingsTable.id, { onDelete: "cascade" }),
    boostId: integer("boost_id").references(() => boostsTable.id, { onDelete: "set null" }),
    viewerUserId: integer("viewer_user_id").references(() => usersTable.id, { onDelete: "set null" }),
    /** Server-issued delivery token — unique so retries are idempotent. */
    deliveryToken: text("delivery_token"),
    /** homepage | product_page | search | other automatic placements */
    source: text("source").notNull().default("homepage"),
    exposedAt: timestamp("exposed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    viewerListingTimeIdx: index("bae_auto_viewer_listing_time_idx").on(
      t.viewerKey,
      t.listingId,
      t.exposedAt,
    ),
    listingTimeIdx: index("bae_auto_listing_time_idx").on(t.listingId, t.exposedAt),
    deliveryTokenUniq: uniqueIndex("bae_auto_delivery_token_uniq")
      .on(t.deliveryToken)
      .where(sql`${t.deliveryToken} is not null`),
  }),
);

export type BoostAutoExposure = typeof boostAutoExposuresTable.$inferSelect;
