import { sql } from "drizzle-orm";
import { pgTable, serial, integer, text, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** Mirror the existing digital_service_listings.create_v1 production migration. */
export const digitalServiceListingsTable = pgTable("digital_service_listings", {
  id: serial("id").primaryKey(),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: text("category"),
  subcategory: text("subcategory"),
  keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
  coverImage: text("cover_image"),
  gallery: text("gallery").array().notNull().default(sql`'{}'::text[]`),
  country: text("country"),
  language: text("language").notNull().default("en"),
  status: text("status").notNull().default("draft"),
  checkoutEnabled: boolean("checkout_enabled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("digital_service_listings_seller_idx").on(table.sellerId),
  index("digital_service_listings_status_idx").on(table.status),
]);
