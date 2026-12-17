import {
  pgTable,
  serial,
  integer,
  text,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * Server-synced sell-flow listing drafts (form fields + remote media URLs only).
 * Scoped per owner; clientDraftId is the stable client UUID for offline/local drafts.
 */
export const listingDraftsTable = pgTable(
  "listing_drafts",
  {
    id: serial("id").primaryKey(),
    ownerId: integer("owner_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    clientDraftId: text("client_draft_id").notNull(),
    country: text("country").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    version: integer("version").notNull().default(1),
    publishIdempotencyKey: text("publish_idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    ownerClientDraftUniq: uniqueIndex("listing_drafts_owner_client_draft_uidx").on(
      t.ownerId,
      t.clientDraftId,
    ),
    ownerIdx: index("listing_drafts_owner_idx").on(t.ownerId),
  }),
);