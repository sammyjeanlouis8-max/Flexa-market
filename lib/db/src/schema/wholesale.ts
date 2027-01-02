import { pgTable, text, serial, timestamp, real, integer, boolean, index, uniqueIndex, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const wholesaleSellerSettingsTable = pgTable("wholesale_seller_settings", {
  sellerId: integer("seller_id").primaryKey().references(() => usersTable.id, { onDelete: "cascade" }),
  company: text("company").notNull(),
  chatAuto: boolean("chat_auto").notNull(),
  showStock: boolean("show_stock").notNull(),
  logoUrl: text("logo_url"),
  coverUrl: text("cover_url"),
  /** Depot pickup windows: { mon: "09:00-17:00", … } or "closed". */
  hours: jsonb("hours").$type<Record<string, string>>().notNull().default({}),
});

/**
 * Seller warehouses / depots — separate from residential user addresses.
 * A US-based seller can sell in Haiti only with a verified warehouse there.
 */
export const wholesaleWarehousesTable = pgTable("wholesale_warehouses", {
  id: serial("id").primaryKey(),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  name: text("name").notNull(),
  country: text("country").notNull(),
  region: text("region"),
  city: text("city").notNull().default(""),
  address: text("address").notNull().default(""),
  postalCode: text("postal_code"),
  placeId: text("place_id"),
  addressSource: text("address_source").notNull().default("manual"),
  email: text("email"),
  phone: text("phone"),
  coverImageUrl: text("cover_image_url"),
  description: text("description"),
  latitude: real("latitude"),
  longitude: real("longitude"),
  /** Public depot gallery (Wasabi HTTPS URLs). Max 12 on write. */
  photos: text("photos").array().notNull().default([]),
  logoUrl: text("logo_url"),
  /** commercial | private */
  warehouseType: text("warehouse_type").notNull().default("private"),
  /** public | private — default private; street only public when commercial+public */
  addressVisibility: text("address_visibility").notNull().default("private"),
  acceptsCustomers: boolean("accepts_customers").notNull().default(false),
  /** Supporting verification document HTTPS URLs (owner/admin only). */
  documents: text("documents").array().notNull().default([]),
  /**
   * pending | auto_review | manual_review | needs_information | verified | rejected | suspended
   * Legacy: under_review (treated as manual_review)
   */
  verificationStatus: text("verification_status").notNull().default("pending"),
  verificationMethod: text("verification_method"),
  verificationReason: text("verification_reason"),
  verificationEvidence: jsonb("verification_evidence").$type<Record<string, unknown>>().notNull().default({}),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifiedBy: integer("verified_by").references(() => usersTable.id),
  rejectionReason: text("rejection_reason"),
  /** Set when warehouse is submitted for public verification — starts 5-minute clock. */
  reviewSubmittedAt: timestamp("review_submitted_at", { withTimezone: true }),
  autoApproveAt: timestamp("auto_approve_at", { withTimezone: true }),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  rejectedBy: integer("rejected_by").references(() => usersTable.id),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  sellerIdx: index("wholesale_warehouses_seller_idx").on(t.sellerId),
  countryIdx: index("wholesale_warehouses_country_idx").on(t.country),
  statusIdx: index("wholesale_warehouses_status_idx").on(t.verificationStatus),
  autoApproveIdx: index("wholesale_warehouses_auto_approve_idx").on(t.autoApproveAt),
}));

/** Native Flexa Wholesale catalog — same Postgres as Market. */
export const wholesaleProductsTable = pgTable("wholesale_products", {
  id: serial("id").primaryKey(),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  /** Required for publish: must point at a verified warehouse owned by the seller. */
  warehouseId: integer("warehouse_id").references(() => wholesaleWarehousesTable.id),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  /** Base unit price (USD). Tier prices override by quantity. */
  unitPrice: real("unit_price").notNull(),
  currency: text("currency").notNull().default("USD"),
  images: text("images").array().notNull().default([]),
  videos: text("videos").array().notNull().default([]),
  category: text("category"),
  /** Official wholesale taxonomy slug for dynamic form validation. */
  categorySlug: text("category_slug"),
  /** Category-specific publish attributes (schema-validated JSON). */
  categoryAttributes: jsonb("category_attributes").$type<Record<string, unknown>>().notNull().default({}),
  formSchemaVersion: text("form_schema_version").notNull().default("1.0"),
  /** Marketplace country — copied from verified warehouse at publish. */
  country: text("country"),
  city: text("city"),
  warehouseName: text("warehouse_name"),
  warehouseCity: text("warehouse_city"),
  minOrderQty: integer("min_order_qty").notNull().default(1),
  /** Package kind: dozen | carton | box | bag | bundle | case | pallet | bulk | custom (never retail "unit"). */
  wholesaleUnitType: text("wholesale_unit_type").notNull().default("carton"),
  /** Individual sellable pieces inside one wholesale package. */
  itemsPerPackage: integer("items_per_package").notNull().default(1),
  /** Buyer qty stepper (packages), relative to MOQ. */
  quantityIncrement: integer("quantity_increment").notNull().default(1),
  stockQuantity: integer("stock_quantity").notNull().default(0),
  sku: text("sku"),
  status: text("status").notNull().default("active"),
  /** under_review | approved | rejected — legacy active rows default approved. */
  reviewStatus: text("review_status").notNull().default("approved"),
  reviewSubmittedAt: timestamp("review_submitted_at", { withTimezone: true }),
  autoApproveAt: timestamp("auto_approve_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  rejectedBy: integer("rejected_by").references(() => usersTable.id),
  contactOnly: boolean("contact_only").notNull().default(true),
  offersLocalDelivery: boolean("offers_local_delivery").notNull().default(false),
  offersWarehousePickup: boolean("offers_warehouse_pickup").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  sellerIdx: index("wholesale_products_seller_idx").on(t.sellerId),
  statusIdx: index("wholesale_products_status_idx").on(t.status),
  reviewStatusIdx: index("wholesale_products_review_status_idx").on(t.reviewStatus),
  countryIdx: index("wholesale_products_country_idx").on(t.country),
  warehouseIdx: index("wholesale_products_warehouse_idx").on(t.warehouseId),
  createdIdx: index("wholesale_products_created_idx").on(t.createdAt),
}));

export const wholesalePriceTiersTable = pgTable("wholesale_price_tiers", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => wholesaleProductsTable.id, { onDelete: "cascade" }),
  minQuantity: integer("min_quantity").notNull(),
  maxQuantity: integer("max_quantity"),
  unitPrice: real("unit_price").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  productIdx: index("wholesale_price_tiers_product_idx").on(t.productId),
}));

/** Per-warehouse stock (a product can exist in multiple depots). */
export const wholesaleInventoryTable = pgTable("wholesale_inventory", {
  id: serial("id").primaryKey(),
  warehouseId: integer("warehouse_id").notNull().references(() => wholesaleWarehousesTable.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => wholesaleProductsTable.id, { onDelete: "cascade" }),
  stockQuantity: integer("stock_quantity").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  warehouseIdx: index("wholesale_inventory_warehouse_idx").on(t.warehouseId),
  productIdx: index("wholesale_inventory_product_idx").on(t.productId),
  uniq: uniqueIndex("wholesale_inventory_warehouse_product_uidx").on(t.warehouseId, t.productId),
}));

export const wholesaleFavoritesTable = pgTable("wholesale_favorites", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => wholesaleProductsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index("wholesale_favorites_user_idx").on(t.userId),
  uniq: uniqueIndex("wholesale_favorites_user_product_uidx").on(t.userId, t.productId),
}));

/** Public product reactions — independent from private favorites. */
export const wholesaleProductLikesTable = pgTable("wholesale_product_likes", {
  productId: integer("product_id").notNull().references(() => wholesaleProductsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  productIdx: index("wholesale_product_likes_product_idx").on(t.productId),
  userIdx: index("wholesale_product_likes_user_idx").on(t.userId),
  uniq: uniqueIndex("wholesale_product_likes_product_user_uidx").on(t.productId, t.userId),
}));

/** Public product comments (not order reviews). */
export const wholesaleProductCommentsTable = pgTable("wholesale_product_comments", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").notNull().references(() => wholesaleProductsTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  productIdx: index("wholesale_product_comments_product_idx").on(t.productId),
  userIdx: index("wholesale_product_comments_user_idx").on(t.userId),
  productCreatedIdx: index("wholesale_product_comments_product_created_idx").on(t.productId, t.createdAt),
}));

export const wholesaleInquiriesTable = pgTable("wholesale_inquiries", {
  id: serial("id").primaryKey(),
  buyerId: integer("buyer_id").notNull().references(() => usersTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  productId: integer("product_id").references(() => wholesaleProductsTable.id, { onDelete: "set null" }),
  qty: integer("qty").notNull().default(1),
  message: text("message").notNull().default(""),
  /** open | quoted | closed */
  status: text("status").notNull().default("open"),
  conversationId: integer("conversation_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  buyerIdx: index("wholesale_inquiries_buyer_idx").on(t.buyerId),
  sellerIdx: index("wholesale_inquiries_seller_idx").on(t.sellerId),
  statusIdx: index("wholesale_inquiries_status_idx").on(t.status),
}));

export const insertWholesaleWarehouseSchema = createInsertSchema(wholesaleWarehousesTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  verifiedAt: true,
  verifiedBy: true,
});
export const insertWholesaleProductSchema = createInsertSchema(wholesaleProductsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

/**
 * Formal B2B quotations (multi-line, versioned, chat-linked).
 * Status: draft | pending | change_requested | accepted | rejected | expired | paid | cancelled
 * Once accepted, commercial fields are locked (locked_at); revisions create a new version row + new pending quote.
 */
export const wholesaleQuotationsTable = pgTable("wholesale_quotations", {
  id: serial("id").primaryKey(),
  publicRef: text("public_ref").notNull(),
  buyerId: integer("buyer_id").notNull().references(() => usersTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  conversationId: integer("conversation_id"),
  inquiryId: integer("inquiry_id").references(() => wholesaleInquiriesTable.id, { onDelete: "set null" }),
  /** draft | pending | change_requested | accepted | rejected | expired | paid | cancelled */
  status: text("status").notNull().default("draft"),
  currency: text("currency").notNull().default("USD"),
  /** none | percent | fixed */
  discountType: text("discount_type").notNull().default("none"),
  discountValue: real("discount_value").notNull().default(0),
  shippingCost: real("shipping_cost").notNull().default(0),
  taxPercent: real("tax_percent").notNull().default(0),
  taxAmount: real("tax_amount").notNull().default(0),
  subtotal: real("subtotal").notNull().default(0),
  discountAmount: real("discount_amount").notNull().default(0),
  total: real("total").notNull().default(0),
  /** Stored in minor units for payment idempotency (cents). */
  totalMinor: integer("total_minor").notNull().default(0),
  deliveryEstimateDays: integer("delivery_estimate_days"),
  deliveryLocation: text("delivery_location"),
  preferredDeliveryDate: text("preferred_delivery_date"),
  buyerRequirements: text("buyer_requirements").notNull().default(""),
  commercialTerms: text("commercial_terms").notNull().default(""),
  changeRequestNote: text("change_request_note"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  parentQuotationId: integer("parent_quotation_id"),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  buyerIdx: index("wholesale_quotations_buyer_idx").on(t.buyerId),
  sellerIdx: index("wholesale_quotations_seller_idx").on(t.sellerId),
  statusIdx: index("wholesale_quotations_status_idx").on(t.status),
  convIdx: index("wholesale_quotations_conversation_idx").on(t.conversationId),
  publicRefUniq: uniqueIndex("wholesale_quotations_public_ref_uidx").on(t.publicRef),
}));

export const wholesaleQuotationItemsTable = pgTable("wholesale_quotation_items", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull().references(() => wholesaleQuotationsTable.id, { onDelete: "cascade" }),
  productId: integer("product_id").references(() => wholesaleProductsTable.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  imageUrl: text("image_url"),
  quantity: integer("quantity").notNull().default(1),
  minOrderQty: integer("min_order_qty").notNull().default(1),
  unitPrice: real("unit_price").notNull(),
  lineSubtotal: real("line_subtotal").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  quotationIdx: index("wholesale_quotation_items_quotation_idx").on(t.quotationId),
  productIdx: index("wholesale_quotation_items_product_idx").on(t.productId),
}));

export const wholesaleQuotationVersionsTable = pgTable("wholesale_quotation_versions", {
  id: serial("id").primaryKey(),
  quotationId: integer("quotation_id").notNull().references(() => wholesaleQuotationsTable.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
  changeNote: text("change_note").notNull().default(""),
  createdBy: integer("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  quotationIdx: index("wholesale_quotation_versions_quotation_idx").on(t.quotationId),
  uniq: uniqueIndex("wholesale_quotation_versions_quote_ver_uidx").on(t.quotationId, t.version),
}));

export const wholesalePaymentRequestsTable = pgTable("wholesale_payment_requests", {
  id: serial("id").primaryKey(),
  publicRef: text("public_ref").notNull(),
  quotationId: integer("quotation_id").notNull().references(() => wholesaleQuotationsTable.id),
  orderId: integer("order_id"),
  buyerId: integer("buyer_id").notNull().references(() => usersTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  conversationId: integer("conversation_id"),
  amountMinor: integer("amount_minor").notNull(),
  /** Frozen on new checkouts; null for historical orders. */
  platformCommissionMinor: integer("platform_commission_minor"),
  currency: text("currency").notNull().default("USD"),
  /** pending | paid | failed | cancelled | expired */
  status: text("status").notNull().default("pending"),
  /** Comma-separated allowed methods at creation: stripe,fm_card */
  allowedMethods: text("allowed_methods").notNull().default("stripe"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  refundId: text("refund_id"),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
  refundReason: text("refund_reason"),
  paymentMethodUsed: text("payment_method_used"),
  idempotencyKey: text("idempotency_key"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  quotationIdx: index("wholesale_payment_requests_quotation_idx").on(t.quotationId),
  buyerIdx: index("wholesale_payment_requests_buyer_idx").on(t.buyerId),
  sellerIdx: index("wholesale_payment_requests_seller_idx").on(t.sellerId),
  statusIdx: index("wholesale_payment_requests_status_idx").on(t.status),
  publicRefUniq: uniqueIndex("wholesale_payment_requests_public_ref_uidx").on(t.publicRef),
  idempotencyUniq: uniqueIndex("wholesale_payment_requests_idempotency_uidx").on(t.idempotencyKey),
  stripePiUniq: uniqueIndex("wholesale_payment_requests_stripe_pi_uidx").on(t.stripePaymentIntentId),
}));

/**
 * Paid wholesale orders from accepted quotations.
 * Haiti delivery → Flexa Livrezon (`fulfillmentMode=livrezon` + deliveries row).
 * Other countries → seller carrier + trackingNumber. Pickup always allowed.
 * `trackingRef` kept for backward compatibility with earlier quote status patches.
 */
export const wholesaleOrdersTable = pgTable("wholesale_orders", {
  id: serial("id").primaryKey(),
  publicRef: text("public_ref").notNull(),
  quotationId: integer("quotation_id").notNull().references(() => wholesaleQuotationsTable.id),
  paymentRequestId: integer("payment_request_id").references(() => wholesalePaymentRequestsTable.id, { onDelete: "set null" }),
  buyerId: integer("buyer_id").notNull().references(() => usersTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  conversationId: integer("conversation_id"),
  /**
   * awaiting_payment | payment_confirmed | processing | ready_for_shipment
   * | shipped | out_for_delivery | delivered | cancelled | disputed | refunded
   */
  status: text("status").notNull().default("awaiting_payment"),
  totalMinor: integer("total_minor").notNull(),
  currency: text("currency").notNull().default("USD"),
  receiptJson: text("receipt_json"),
  invoiceJson: text("invoice_json"),
  shippingNote: text("shipping_note"),
  /** Legacy free-text tracking (prefer carrier + trackingNumber). */
  trackingRef: text("tracking_ref"),
  /** pickup | livrezon | carrier */
  fulfillmentMode: text("fulfillment_mode").notNull().default("pickup"),
  carrier: text("carrier"),
  trackingNumber: text("tracking_number"),
  shippingName: text("shipping_name"),
  shippingPhone: text("shipping_phone"),
  shippingCity: text("shipping_city"),
  shippingAddress: text("shipping_address"),
  shippingRegion: text("shipping_region"),
  shippingPostal: text("shipping_postal"),
  listingCountry: text("listing_country"),
  deliveryId: integer("delivery_id"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  buyerIdx: index("wholesale_orders_buyer_idx").on(t.buyerId),
  sellerIdx: index("wholesale_orders_seller_idx").on(t.sellerId),
  statusIdx: index("wholesale_orders_status_idx").on(t.status),
  quotationIdx: index("wholesale_orders_quotation_idx").on(t.quotationId),
  publicRefUniq: uniqueIndex("wholesale_orders_public_ref_uidx").on(t.publicRef),
}));

export const wholesaleOrderEventsTable = pgTable("wholesale_order_events", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => wholesaleOrdersTable.id, { onDelete: "cascade" }),
  actorId: integer("actor_id").references(() => usersTable.id),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  orderIdx: index("wholesale_order_events_order_idx").on(t.orderId),
}));

export const wholesaleDisputesTable = pgTable("wholesale_disputes", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => wholesaleOrdersTable.id, { onDelete: "cascade" }),
  raisedBy: integer("raised_by").notNull().references(() => usersTable.id),
  reason: text("reason").notNull(),
  /** open | under_review | resolved | rejected */
  status: text("status").notNull().default("open"),
  resolutionNote: text("resolution_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  orderIdx: index("wholesale_disputes_order_idx").on(t.orderId),
  statusIdx: index("wholesale_disputes_status_idx").on(t.status),
}));

export const wholesaleReviewsTable = pgTable("wholesale_reviews", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => wholesaleOrdersTable.id),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id),
  buyerId: integer("buyer_id").notNull().references(() => usersTable.id),
  productId: integer("product_id").references(() => wholesaleProductsTable.id, { onDelete: "set null" }),
  overallRating: integer("overall_rating").notNull(),
  comment: text("comment").notNull().default(""),
  ownerReply: text("owner_reply"),
  ownerRepliedAt: timestamp("owner_replied_at", { withTimezone: true }),
  /** published | hidden | reported */
  status: text("status").notNull().default("published"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  orderUniq: uniqueIndex("wholesale_reviews_order_uniq").on(t.orderId),
  sellerIdx: index("wholesale_reviews_seller_idx").on(t.sellerId),
  buyerIdx: index("wholesale_reviews_buyer_idx").on(t.buyerId),
  productIdx: index("wholesale_reviews_product_idx").on(t.productId),
  statusIdx: index("wholesale_reviews_status_idx").on(t.status),
}));

export const wholesaleReportsTable = pgTable("wholesale_reports", {
  id: serial("id").primaryKey(),
  reporterId: integer("reporter_id").notNull().references(() => usersTable.id),
  sellerId: integer("seller_id").references(() => usersTable.id),
  productId: integer("product_id").references(() => wholesaleProductsTable.id),
  reviewId: integer("review_id").references(() => wholesaleReviewsTable.id),
  orderId: integer("order_id").references(() => wholesaleOrdersTable.id),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  /** open | reviewing | resolved | dismissed */
  status: text("status").notNull().default("open"),
  resolvedBy: integer("resolved_by").references(() => usersTable.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  statusIdx: index("wholesale_reports_status_idx").on(t.status),
  reporterIdx: index("wholesale_reports_reporter_idx").on(t.reporterId),
}));

/** Accepted team membership is independent of notification isRead. */
export const wholesaleTeamMembersTable = pgTable("wholesale_team_members", {
  id: serial("id").primaryKey(),
  sellerId: integer("seller_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  memberUserId: integer("member_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("staff"),
  /** pending | active */
  status: text("status").notNull().default("pending"),
  inviteNotificationId: integer("invite_notification_id"),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  sellerIdx: index("wholesale_team_members_seller_idx").on(t.sellerId),
  memberIdx: index("wholesale_team_members_member_idx").on(t.memberUserId),
  uniq: uniqueIndex("wholesale_team_members_seller_member_uidx").on(t.sellerId, t.memberUserId),
}));

/** Durable buyer compare list (max 4 products enforced in API). */
export const wholesaleCompareTable = pgTable("wholesale_compare", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => wholesaleProductsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index("wholesale_compare_user_idx").on(t.userId),
  uniq: uniqueIndex("wholesale_compare_user_product_uidx").on(t.userId, t.productId),
}));

export type InsertWholesaleWarehouse = z.infer<typeof insertWholesaleWarehouseSchema>;
export type WholesaleWarehouse = typeof wholesaleWarehousesTable.$inferSelect;
export type InsertWholesaleProduct = z.infer<typeof insertWholesaleProductSchema>;
export type WholesaleProduct = typeof wholesaleProductsTable.$inferSelect;
export type WholesalePriceTier = typeof wholesalePriceTiersTable.$inferSelect;
export type WholesaleInventory = typeof wholesaleInventoryTable.$inferSelect;
export type WholesaleFavorite = typeof wholesaleFavoritesTable.$inferSelect;
export type WholesaleProductLike = typeof wholesaleProductLikesTable.$inferSelect;
export type WholesaleProductComment = typeof wholesaleProductCommentsTable.$inferSelect;
export type WholesaleInquiry = typeof wholesaleInquiriesTable.$inferSelect;
export type WholesaleQuotation = typeof wholesaleQuotationsTable.$inferSelect;
export type WholesaleQuotationItem = typeof wholesaleQuotationItemsTable.$inferSelect;
export type WholesalePaymentRequest = typeof wholesalePaymentRequestsTable.$inferSelect;
export type WholesaleOrder = typeof wholesaleOrdersTable.$inferSelect;
export type WholesaleReview = typeof wholesaleReviewsTable.$inferSelect;
export type WholesaleReport = typeof wholesaleReportsTable.$inferSelect;
export type WholesaleTeamMember = typeof wholesaleTeamMembersTable.$inferSelect;
export type WholesaleCompare = typeof wholesaleCompareTable.$inferSelect;
