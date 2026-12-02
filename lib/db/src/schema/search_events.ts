import { pgTable, serial, integer, text, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * Marketplace search analytics events (Phase 4 prep).
 * Covers text / image / barcode / QR search funnel.
 */
export const searchEventsTable = pgTable(
  "search_events",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
    query: text("query").notNull(),
    /** text | image | barcode | qr */
    searchType: text("search_type").notNull(),
    moduleScope: text("module_scope"),
    country: text("country"),
    resultCount: integer("result_count").notNull().default(0),
    converted: boolean("converted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    queryIdx: index("search_events_query_idx").on(t.query),
    createdIdx: index("search_events_created_idx").on(t.createdAt),
    typeIdx: index("search_events_type_idx").on(t.searchType),
    countryIdx: index("search_events_country_idx").on(t.country),
  }),
);

/**
 * Optional daily aggregates for search analytics dashboards (Phase 4).
 */
export const searchAnalyticsTable = pgTable(
  "search_analytics",
  {
    id: serial("id").primaryKey(),
    day: text("day").notNull(),
    searchType: text("search_type").notNull(),
    country: text("country"),
    moduleScope: text("module_scope"),
    searchCount: integer("search_count").notNull().default(0),
    resultTotal: integer("result_total").notNull().default(0),
    conversionCount: integer("conversion_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    dayTypeIdx: index("search_analytics_day_type_idx").on(t.day, t.searchType),
    countryIdx: index("search_analytics_country_idx").on(t.country),
  }),
);

export type SearchEvent = typeof searchEventsTable.$inferSelect;
export type SearchAnalytics = typeof searchAnalyticsTable.$inferSelect;
