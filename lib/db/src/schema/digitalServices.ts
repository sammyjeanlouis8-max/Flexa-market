import {
  pgTable,
  text,
  serial,
  timestamp,
  real,
  integer,
  boolean,
  index,
  uniqueIndex,
  jsonb,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * Digital Services — remote freelance marketplace (graphics, coding, marketing, etc.).
 * Second section under Services menu. No shipping addresses.
 * Monetary amounts use integer minor units.
 */

/** Admin-seeded digital service categories (Fiverr-style verticals). */
export const digitalServiceCategoriesTable = pgTable("digital_service_categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull(),
  nameEn: text("name_en").notNull(),
  nameFr: text("name_fr"),
  nameHt: text("name_ht"),
  nameEs: text("name_es"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  slugUniq: uniqueIndex("digital_service_categories_slug_uniq").on(t.slug),
  activeIdx: index("digital_service_categories_active_idx").on(t.isActive),
  sortIdx: index("digital_service_categories_sort_idx").on(t.sortOrder),
}));

export const digitalFreelancerProfilesTable = pgTable("digital_freelancer_profiles", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  displayName: text("display_name").notNull(),
  headline: text("headline").notNull().default(""),
  bio: text("bio").notNull().default(""),
  skills: jsonb("skills").$type<string[]>().notNull().default([]),
  languages: jsonb("languages").$type<Array<{ code: string; level?: string }>>().notNull().default([]),
  portfolio: jsonb("portfolio").$type<Array<{ title?: string; url?: string; imageUrl?: string; description?: string }>>().notNull().default([]),
  /** unverified | pending_review | verified | rejected | suspended */
  identityStatus: text("identity_status").notNull().default("unverified"),
  country: text("country"),
  /** draft | active | paused | suspended | closed */
  status: text("status").notNull().default("draft"),
  avgRating: real("avg_rating").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  completedOrders: integer("completed_orders").notNull().default(0),
  responseTimeHours: real("response_time_hours"),
  adminNotes: text("admin_notes"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  userUniq: uniqueIndex("digital_freelancer_profiles_user_uniq").on(t.userId),
  statusIdx: index("digital_freelancer_profiles_status_idx").on(t.status),
  identityIdx: index("digital_freelancer_profiles_identity_idx").on(t.identityStatus),
  countryIdx: index("digital_freelancer_profiles_country_idx").on(t.country),
}));

export const digitalServiceListingsTable = pgTable("digital_service_listings", {
  id: serial("id").primaryKey(),
  freelancerId: integer("freelancer_id").notNull().references(() => digitalFreelancerProfilesTable.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").notNull().references(() => digitalServiceCategoriesTable.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  tags: text("tags").array().notNull().default([]),
  /** draft | published | paused | rejected */
  status: text("status").notNull().default("draft"),
  /** When true, only the basic package is offered / shown. */
  isSinglePrice: boolean("is_single_price").notNull().default(false),
  currency: text("currency").notNull().default("USD"),
  coverImageUrl: text("cover_image_url"),
  galleryUrls: text("gallery_urls").array().notNull().default([]),
  avgRating: real("avg_rating").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  orderCount: integer("order_count").notNull().default(0),
  rejectionReason: text("rejection_reason"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  freelancerIdx: index("digital_service_listings_freelancer_idx").on(t.freelancerId),
  categoryIdx: index("digital_service_listings_category_idx").on(t.categoryId),
  statusIdx: index("digital_service_listings_status_idx").on(t.status),
}));

export const digitalServicePackagesTable = pgTable("digital_service_packages", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => digitalServiceListingsTable.id, { onDelete: "cascade" }),
  /** basic | standard | premium */
  tier: text("tier").notNull(),
  priceMinor: integer("price_minor").notNull(),
  description: text("description").notNull().default(""),
  deliverables: jsonb("deliverables").$type<string[]>().notNull().default([]),
  deliveryDays: integer("delivery_days").notNull().default(3),
  revisions: integer("revisions").notNull().default(1),
  features: jsonb("features").$type<Record<string, unknown>>().notNull().default({}),
  extras: jsonb("extras").$type<Array<{ name: string; priceMinor: number; description?: string }>>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  listingIdx: index("digital_service_packages_listing_idx").on(t.listingId),
  listingTierUniq: uniqueIndex("digital_service_packages_listing_tier_uniq").on(t.listingId, t.tier),
}));

/**
 * Digital order lifecycle (no shipping address):
 * awaiting_payment → awaiting_requirements → confirmed → in_progress → delivered
 * → revision_requested → completed | cancelled | disputed | refunded
 */
export const digitalOrdersTable = pgTable("digital_orders", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => digitalServiceListingsTable.id),
  packageId: integer("package_id").notNull().references(() => digitalServicePackagesTable.id),
  buyerId: integer("buyer_id").notNull().references(() => usersTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  /**
   * awaiting_payment | awaiting_requirements | confirmed | in_progress
   * | delivered | revision_requested | completed | cancelled | disputed | refunded
   */
  status: text("status").notNull().default("awaiting_payment"),
  requirements: text("requirements").notNull().default(""),
  requirementsAttachments: jsonb("requirements_attachments").$type<Array<{ url: string; name?: string }>>().notNull().default([]),
  deliveryFiles: jsonb("delivery_files").$type<Array<{ url: string; name?: string; note?: string }>>().notNull().default([]),
  deliveryNote: text("delivery_note").notNull().default(""),
  deadlineAt: timestamp("deadline_at", { withTimezone: true }),
  priceMinor: integer("price_minor").notNull(),
  currency: text("currency").notNull().default("USD"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  idempotencyKey: text("idempotency_key"),
  revisionCount: integer("revision_count").notNull().default(0),
  maxRevisions: integer("max_revisions").notNull().default(1),
  titleSnapshot: text("title_snapshot").notNull().default(""),
  packageTierSnapshot: text("package_tier_snapshot").notNull().default("basic"),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancellationReason: text("cancellation_reason"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  disputedAt: timestamp("disputed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  listingIdx: index("digital_orders_listing_idx").on(t.listingId),
  buyerIdx: index("digital_orders_buyer_idx").on(t.buyerId),
  sellerIdx: index("digital_orders_seller_idx").on(t.sellerId),
  statusIdx: index("digital_orders_status_idx").on(t.status),
  idempotencyUniq: uniqueIndex("digital_orders_idempotency_uniq").on(t.idempotencyKey),
}));

export const digitalOrderEventsTable = pgTable("digital_order_events", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => digitalOrdersTable.id, { onDelete: "cascade" }),
  actorId: integer("actor_id").references(() => usersTable.id),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  orderIdx: index("digital_order_events_order_idx").on(t.orderId),
}));

export const digitalOrderReviewsTable = pgTable("digital_order_reviews", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => digitalOrdersTable.id),
  listingId: integer("listing_id").notNull().references(() => digitalServiceListingsTable.id),
  freelancerId: integer("freelancer_id").notNull().references(() => digitalFreelancerProfilesTable.id),
  reviewerId: integer("reviewer_id").notNull().references(() => usersTable.id),
  rating: integer("rating").notNull(),
  comment: text("comment").notNull().default(""),
  sellerReply: text("seller_reply"),
  sellerRepliedAt: timestamp("seller_replied_at", { withTimezone: true }),
  /** published | hidden | reported */
  status: text("status").notNull().default("published"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  orderUniq: uniqueIndex("digital_order_reviews_order_uniq").on(t.orderId),
  listingIdx: index("digital_order_reviews_listing_idx").on(t.listingId),
  freelancerIdx: index("digital_order_reviews_freelancer_idx").on(t.freelancerId),
  reviewerIdx: index("digital_order_reviews_reviewer_idx").on(t.reviewerId),
}));

export const digitalDisputesTable = pgTable("digital_disputes", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => digitalOrdersTable.id),
  openedById: integer("opened_by_id").notNull().references(() => usersTable.id),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  /** open | under_review | resolved_buyer | resolved_seller | refunded | dismissed */
  status: text("status").notNull().default("open"),
  resolution: text("resolution"),
  resolvedBy: integer("resolved_by").references(() => usersTable.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  orderIdx: index("digital_disputes_order_idx").on(t.orderId),
  statusIdx: index("digital_disputes_status_idx").on(t.status),
  openedByIdx: index("digital_disputes_opened_by_idx").on(t.openedById),
}));
