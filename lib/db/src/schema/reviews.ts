import { pgTable, text, serial, timestamp, integer, boolean, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { listingsTable } from "./listings";
import { transactionsTable } from "./transactions";

export const reviewsTable = pgTable("reviews", {
  id: serial("id").primaryKey(),
  reviewerId: integer("reviewer_id").notNull().references(() => usersTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  listingId: integer("listing_id").references(() => listingsTable.id),
  /** Delivered purchase transaction (orders/:id) — one review per order. */
  orderId: integer("order_id").references(() => transactionsTable.id),
  rating: integer("rating").notNull(),
  comment: text("comment").notNull(),
  isVerifiedPurchase: boolean("is_verified_purchase").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  reviewsSellerIdx: index("reviews_seller_id_idx").on(t.sellerId),
  reviewsListingIdx: index("reviews_listing_id_idx").on(t.listingId),
  reviewsReviewerIdx: index("reviews_reviewer_id_idx").on(t.reviewerId),
  reviewsOrderIdx: index("reviews_order_id_idx").on(t.orderId),
  // Unique order_id (when set) applied in migrations as reviews_order_uidx.
  // Partial unique (reviewer_id, listing_id) WHERE listing_id IS NOT NULL
  // is applied in api-server migrations — not expressible as a plain drizzle uniqueIndex.
}));

export const insertReviewSchema = createInsertSchema(reviewsTable).omit({ id: true, createdAt: true });
export type InsertReview = z.infer<typeof insertReviewSchema>;
export type Review = typeof reviewsTable.$inferSelect;
