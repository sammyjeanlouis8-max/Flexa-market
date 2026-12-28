import { pgTable, text, serial, timestamp, integer, boolean, uniqueIndex } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

/**
 * Comments table.
 * NOTE: is_edited / edited_at / updated_at exist via startup migration but are
 * intentionally NOT mapped here. Selecting/returning unmapped-missing columns
 * through Drizzle caused production 500s on POST /listings/:id/comments when
 * the migration had not yet applied (same class of outage as listings like_count).
 * Routes read/write edit metadata with optional raw SQL.
 */
export const commentsTable = pgTable("comments", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => listingsTable.id),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  content: text("content").notNull(),
  parentId: integer("parent_id"),
  isDeleted: boolean("is_deleted").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commentLikesTable = pgTable("comment_likes", {
  id: serial("id").primaryKey(),
  commentId: integer("comment_id").notNull().references(() => commentsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex("comment_likes_comment_user_idx").on(t.commentId, t.userId),
}));

export type Comment = typeof commentsTable.$inferSelect;
export type CommentLike = typeof commentLikesTable.$inferSelect;
