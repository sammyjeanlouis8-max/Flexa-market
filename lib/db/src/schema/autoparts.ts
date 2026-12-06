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
 * Flexa Auto Parts + Smart Scan.
 * Private store documents stay as Wasabi keys — never public URLs.
 * Catalog products are canonical; merchant listings reference them optionally.
 */

export const autopartsCategoriesTable = pgTable("autoparts_categories", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull(),
  nameEn: text("name_en").notNull(),
  nameFr: text("name_fr"),
  nameHt: text("name_ht"),
  nameEs: text("name_es"),
  imageUrl: text("image_url"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  slugUniq: uniqueIndex("autoparts_categories_slug_uniq").on(t.slug),
  activeIdx: index("autoparts_categories_active_idx").on(t.isActive),
}));

export const autopartsStoresTable = pgTable("autoparts_stores", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id").notNull().references(() => usersTable.id),
  name: text("name").notNull(),
  slug: text("slug"),
  description: text("description").notNull().default(""),
  businessType: text("business_type").notNull().default("parts_shop"),
  legalName: text("legal_name"),
  taxId: text("tax_id"),
  phone: text("phone"),
  email: text("email"),
  whatsapp: text("whatsapp"),
  country: text("country").notNull(),
  region: text("region"),
  city: text("city").notNull(),
  streetAddress: text("street_address").notNull().default(""),
  postalCode: text("postal_code"),
  latitude: real("latitude"),
  longitude: real("longitude"),
  logoUrl: text("logo_url"),
  coverUrl: text("cover_url"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  /** Private Wasabi object keys for registration docs — never public. */
  docsPrivateKeys: jsonb("docs_private_keys").$type<string[]>().notNull().default([]),
  hours: jsonb("hours").$type<Record<string, unknown>>().notNull().default({}),
  offersDelivery: boolean("offers_delivery").notNull().default(false),
  offersPickup: boolean("offers_pickup").notNull().default(true),
  paymentMethods: jsonb("payment_methods").$type<string[]>().notNull().default([]),
  /** Specialty slugs selected during seller onboarding. */
  specialties: jsonb("specialties").$type<string[]>().notNull().default([]),
  /** Vehicle brands the seller supports. */
  vehicleBrands: jsonb("vehicle_brands").$type<string[]>().notNull().default([]),
  /** Vehicle type slugs (passenger, SUV, truck, …). */
  vehicleTypes: jsonb("vehicle_types").$type<string[]>().notNull().default([]),
  /** Parts condition / sourcing: new, used, refurbished, oem, aftermarket. */
  partsConditions: jsonb("parts_conditions").$type<string[]>().notNull().default([]),
  /** Wizard step last saved (1–5). */
  onboardingStep: integer("onboarding_step").notNull().default(1),
  privacyConsentAt: timestamp("privacy_consent_at", { withTimezone: true }),
  /**
   * draft | submitted | under_review | additional_info_required
   * | approved | rejected | suspended
   */
  status: text("status").notNull().default("draft"),
  verified: boolean("verified").notNull().default(false),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  adminNotes: text("admin_notes"),
  rejectionReason: text("rejection_reason"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  /** free_trial | active | grace | lapsed — trial starts on first product publish. */
  subscriptionPlan: text("subscription_plan").notNull().default("free_trial"),
  subscriptionTrialStartedAt: timestamp("subscription_trial_started_at", { withTimezone: true }),
  subscriptionGraceEndsAt: timestamp("subscription_grace_ends_at", { withTimezone: true }),
  avgRating: real("avg_rating").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  profileViews: integer("profile_views").notNull().default(0),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspensionReason: text("suspension_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  ownerIdx: index("autoparts_stores_owner_idx").on(t.ownerId),
  countryIdx: index("autoparts_stores_country_idx").on(t.country),
  statusIdx: index("autoparts_stores_status_idx").on(t.status),
  cityIdx: index("autoparts_stores_city_idx").on(t.city),
  slugIdx: index("autoparts_stores_slug_idx").on(t.slug),
}));

export const autopartsStoreDocumentsTable = pgTable("autoparts_store_documents", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull().references(() => autopartsStoresTable.id, { onDelete: "cascade" }),
  /** business_license | tax_id | id_front | id_back | selfie | other */
  docType: text("doc_type").notNull(),
  /** Private Wasabi object key — never exposed publicly. */
  privateKey: text("private_key").notNull(),
  fileName: text("file_name"),
  mimeType: text("mime_type"),
  uploadedBy: integer("uploaded_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  storeIdx: index("autoparts_store_docs_store_idx").on(t.storeId),
  typeIdx: index("autoparts_store_docs_type_idx").on(t.docType),
}));

export const autopartsCatalogProductsTable = pgTable("autoparts_catalog_products", {
  id: serial("id").primaryKey(),
  canonicalName: text("canonical_name").notNull(),
  brand: text("brand"),
  description: text("description").notNull().default(""),
  categoryId: integer("category_id").references(() => autopartsCategoriesTable.id, { onDelete: "set null" }),
  specs: jsonb("specs").$type<Record<string, unknown>>().notNull().default({}),
  imageUrl: text("image_url"),
  /** unverified | pending | verified | rejected */
  verificationStatus: text("verification_status").notNull().default("unverified"),
  /** merchant | barcode_provider | ai_visual | admin | import */
  provenance: text("provenance").notNull().default("merchant"),
  createdBy: integer("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  categoryIdx: index("autoparts_catalog_products_category_idx").on(t.categoryId),
  brandIdx: index("autoparts_catalog_products_brand_idx").on(t.brand),
  verificationIdx: index("autoparts_catalog_products_verification_idx").on(t.verificationStatus),
  nameIdx: index("autoparts_catalog_products_name_idx").on(t.canonicalName),
}));

export const autopartsCatalogIdentifiersTable = pgTable("autoparts_catalog_identifiers", {
  id: serial("id").primaryKey(),
  catalogProductId: integer("catalog_product_id").notNull().references(() => autopartsCatalogProductsTable.id, { onDelete: "cascade" }),
  /** barcode | gtin | upc | ean | oem | mpn | flexa_qr */
  idType: text("id_type").notNull(),
  /** Normalized unique value per type. */
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  productIdx: index("autoparts_catalog_ids_product_idx").on(t.catalogProductId),
  typeValueUniq: uniqueIndex("autoparts_catalog_ids_type_value_uniq").on(t.idType, t.value),
}));

export const autopartsListingsTable = pgTable("autoparts_listings", {
  id: serial("id").primaryKey(),
  storeId: integer("store_id").notNull().references(() => autopartsStoresTable.id, { onDelete: "cascade" }),
  catalogProductId: integer("catalog_product_id").references(() => autopartsCatalogProductsTable.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  brand: text("brand"),
  oem: text("oem"),
  categoryId: integer("category_id").references(() => autopartsCategoriesTable.id, { onDelete: "set null" }),
  priceMinor: integer("price_minor").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  quantity: integer("quantity").notNull().default(0),
  /** new | used | refurbished | remanufactured */
  condition: text("condition").notNull().default("new"),
  warranty: text("warranty"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  /** draft | published | unpublished */
  status: text("status").notNull().default("draft"),
  offersDelivery: boolean("offers_delivery").notNull().default(false),
  offersPickup: boolean("offers_pickup").notNull().default(true),
  country: text("country"),
  city: text("city"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  storeIdx: index("autoparts_listings_store_idx").on(t.storeId),
  catalogIdx: index("autoparts_listings_catalog_idx").on(t.catalogProductId),
  statusIdx: index("autoparts_listings_status_idx").on(t.status),
  countryIdx: index("autoparts_listings_country_idx").on(t.country),
  oemIdx: index("autoparts_listings_oem_idx").on(t.oem),
}));

export const autopartsFitmentTable = pgTable("autoparts_fitment", {
  id: serial("id").primaryKey(),
  catalogProductId: integer("catalog_product_id").notNull().references(() => autopartsCatalogProductsTable.id, { onDelete: "cascade" }),
  make: text("make").notNull(),
  model: text("model").notNull(),
  yearFrom: integer("year_from"),
  yearTo: integer("year_to"),
  engine: text("engine"),
  trim: text("trim"),
  transmission: text("transmission"),
  drivetrain: text("drivetrain"),
  /** verified | possible | unknown */
  status: text("status").notNull().default("unknown"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  productIdx: index("autoparts_fitment_product_idx").on(t.catalogProductId),
  makeModelIdx: index("autoparts_fitment_make_model_idx").on(t.make, t.model),
  statusIdx: index("autoparts_fitment_status_idx").on(t.status),
}));

export const autopartsGarageVehiclesTable = pgTable("autoparts_garage_vehicles", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  make: text("make").notNull(),
  model: text("model").notNull(),
  year: integer("year"),
  engine: text("engine"),
  trim: text("trim"),
  transmission: text("transmission"),
  drivetrain: text("drivetrain"),
  nickname: text("nickname"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  userIdx: index("autoparts_garage_user_idx").on(t.userId),
  makeModelIdx: index("autoparts_garage_make_model_idx").on(t.make, t.model),
}));

export const autopartsPartRequestsTable = pgTable("autoparts_part_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  garageVehicleId: integer("garage_vehicle_id").references(() => autopartsGarageVehiclesTable.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  oem: text("oem"),
  brand: text("brand"),
  categoryId: integer("category_id").references(() => autopartsCategoriesTable.id, { onDelete: "set null" }),
  make: text("make"),
  model: text("model"),
  year: integer("year"),
  country: text("country"),
  city: text("city"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  /** open | matched | closed | cancelled */
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  userIdx: index("autoparts_part_requests_user_idx").on(t.userId),
  statusIdx: index("autoparts_part_requests_status_idx").on(t.status),
  countryIdx: index("autoparts_part_requests_country_idx").on(t.country),
}));

export const autopartsPartOffersTable = pgTable("autoparts_part_offers", {
  id: serial("id").primaryKey(),
  requestId: integer("request_id").notNull().references(() => autopartsPartRequestsTable.id, { onDelete: "cascade" }),
  storeId: integer("store_id").notNull().references(() => autopartsStoresTable.id, { onDelete: "cascade" }),
  merchantId: integer("merchant_id").notNull().references(() => usersTable.id),
  listingId: integer("listing_id").references(() => autopartsListingsTable.id, { onDelete: "set null" }),
  message: text("message").notNull().default(""),
  priceMinor: integer("price_minor"),
  currency: text("currency").notNull().default("USD"),
  /** pending | accepted | declined | withdrawn */
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  requestIdx: index("autoparts_part_offers_request_idx").on(t.requestId),
  storeIdx: index("autoparts_part_offers_store_idx").on(t.storeId),
  statusIdx: index("autoparts_part_offers_status_idx").on(t.status),
}));

export const smartScanEventsTable = pgTable("smart_scan_events", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  /** photo | barcode | qr | manual */
  mode: text("mode").notNull(),
  rawPayload: text("raw_payload"),
  result: jsonb("result").$type<Record<string, unknown>>().notNull().default({}),
  /** exact | fuzzy | external | ai_unverified | none | qr_product | qr_store */
  matchType: text("match_type"),
  country: text("country"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index("smart_scan_events_user_idx").on(t.userId),
  modeIdx: index("smart_scan_events_mode_idx").on(t.mode),
  createdIdx: index("smart_scan_events_created_idx").on(t.createdAt),
}));

export const smartScanExternalCacheTable = pgTable("smart_scan_external_cache", {
  id: serial("id").primaryKey(),
  provider: text("provider").notNull(),
  queryKey: text("query_key").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  providerKeyUniq: uniqueIndex("smart_scan_ext_cache_provider_key_uniq").on(t.provider, t.queryKey),
  expiresIdx: index("smart_scan_ext_cache_expires_idx").on(t.expiresAt),
}));

export const autopartsAdminAuditLogsTable = pgTable("autoparts_admin_audit_logs", {
  id: serial("id").primaryKey(),
  actorId: integer("actor_id").references(() => usersTable.id),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: integer("entity_id"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  actorIdx: index("autoparts_admin_audit_actor_idx").on(t.actorId),
  actionIdx: index("autoparts_admin_audit_action_idx").on(t.action),
  entityIdx: index("autoparts_admin_audit_entity_idx").on(t.entityType, t.entityId),
}));
