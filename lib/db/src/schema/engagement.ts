/**
 * Social engagement — product reactions, listing rating aggregates helpers,
 * music play events, music dislikes, timestamped music comments.
 */
import {
  pgTable,
  text,
  serial,
  timestamp,
  integer,
  boolean,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { listingsTable } from "./listings";

/** One reaction per user per listing: like XOR dislike. */
export const listingReactionsTable = pgTable(
  "listing_reactions",
  {
    id: serial("id").primaryKey(),
    listingId: integer("listing_id")
      .notNull()
      .references(() => listingsTable.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull(), // "like" | "dislike"
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniq: uniqueIndex("listing_reactions_user_listing_uidx").on(t.userId, t.listingId),
    listingIdx: index("listing_reactions_listing_idx").on(t.listingId),
  }),
);

/** Comment like/dislike (extends soft engagement beyond like-only). */
export const commentReactionsTable = pgTable(
  "comment_reactions",
  {
    id: serial("id").primaryKey(),
    commentId: integer("comment_id").notNull(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull(), // "like" | "dislike"
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniq: uniqueIndex("comment_reactions_user_comment_uidx").on(t.userId, t.commentId),
  }),
);

/** Music dislike (like table already exists as music_likes). */
export const musicDislikesTable = pgTable(
  "music_dislikes",
  {
    id: serial("id").primaryKey(),
    trackId: integer("track_id").notNull(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniq: uniqueIndex("music_dislikes_user_track_uidx").on(t.userId, t.trackId),
  }),
);

/**
 * Idempotent play sessions. A valid play is counted once per sessionId after
 * ≥30s listened (or track end for short tracks).
 */
export const musicPlayEventsTable = pgTable(
  "music_play_events",
  {
    id: serial("id").primaryKey(),
    trackId: integer("track_id").notNull(),
    userId: integer("user_id"),
    sessionId: text("session_id").notNull(),
    listenedMs: integer("listened_ms").notNull().default(0),
    counted: boolean("counted").notNull().default(false),
    clientIpHash: text("client_ip_hash"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    countedAt: timestamp("counted_at", { withTimezone: true }),
  },
  (t) => ({
    uniqSession: uniqueIndex("music_play_events_session_uidx").on(t.sessionId),
    trackIdx: index("music_play_events_track_idx").on(t.trackId),
  }),
);

export const musicCommentReactionsTable = pgTable(
  "music_comment_reactions",
  {
    id: serial("id").primaryKey(),
    commentId: integer("comment_id").notNull(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uniq: uniqueIndex("music_comment_reactions_uidx").on(t.userId, t.commentId),
  }),
);

export type ListingReaction = typeof listingReactionsTable.$inferSelect;
export type MusicPlayEvent = typeof musicPlayEventsTable.$inferSelect;
