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
 * Flexa Services — professional services marketplace (plumbing, electrical, etc.).
 * Monetary amounts use integer minor units. Private residential addresses are never public.
 */

/** Admin-managed primary service categories. */
export const servicesCategoriesTable = pgTable("services_categories", {
  id: serial("id").primaryKey(),
  /** primary | service */
  kind: text("kind").notNull(),
  slug: text("slug").notNull(),
  nameEn: text("name_en").notNull(),
  nameFr: text("name_fr"),
  nameHt: text("name_ht"),
  nameEs: text("name_es"),
  descriptionEn: text("description_en").notNull().default(""),
  imageUrl: text("image_url"),
  glyph: text("glyph"),
  color: text("color"),
  requiresLicense: boolean("requires_license").notNull().default(false),
  parentId: integer("parent_id"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  slugUniq: uniqueIndex("services_categories_slug_uniq").on(t.slug),
  kindIdx: index("services_categories_kind_idx").on(t.kind),
  parentIdx: index("services_categories_parent_idx").on(t.parentId),
}));

export const servicesBusinessesTable = pgTable("services_businesses", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id").notNull().references(() => usersTable.id),
  /** service_company | independent_professional | mobile_service_provider | repair_maintenance_shop | digital_agency | freelancer (legacy: independent|company|franchise|mobile) */
  businessType: text("business_type").notNull(),
  /** local (on-site / in-person) | digital (remote freelance) */
  serviceDomain: text("service_domain").notNull().default("local"),
  name: text("name").notNull(),
  slug: text("slug"),
  description: text("description").notNull().default(""),
  logoUrl: text("logo_url"),
  coverUrl: text("cover_url"),
  phone: text("phone"),
  email: text("email"),
  whatsapp: text("whatsapp"),
  country: text("country").notNull(),
  region: text("region"),
  city: text("city").notNull(),
  commune: text("commune"),
  streetAddress: text("street_address").notNull().default(""),
  postalCode: text("postal_code"),
  latitude: real("latitude"),
  longitude: real("longitude"),
  timezone: text("timezone").notNull().default("America/Port-au-Prince"),
  /** Confidential home / private address — never public without authorization. */
  privateResidentialAddress: text("private_residential_address"),
  /** Public storefront / workshop address shown to customers when authorized. */
  publicAddress: text("public_address"),
  showPublicAddress: boolean("show_public_address").notNull().default(true),
  /** at_business | at_customer | both */
  serviceLocationMode: text("service_location_mode").notNull().default("at_customer"),
  homeServiceAvailable: boolean("home_service_available").notNull().default(true),
  /** Default ~10 miles */
  serviceRadiusKm: real("service_radius_km").notNull().default(16.1),
  travelFeeMinor: integer("travel_fee_minor").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  /** License summary fields (detailed docs live in services_licenses). */
  licenseNumber: text("license_number"),
  licenseAuthority: text("license_authority"),
  licenseExpiresAt: timestamp("license_expires_at", { withTimezone: true }),
  licenseVerified: boolean("license_verified").notNull().default(false),
  /** Catalog-only listings are hidden from public discover. */
  catalogOnly: boolean("catalog_only").notNull().default(false),
  advertisingEnabled: boolean("advertising_enabled").notNull().default(false),
  /** Category-specific provider registration attributes (schema-validated JSON). */
  categoryAttributes: jsonb("category_attributes").$type<Record<string, unknown>>().notNull().default({}),
  formSchemaVersion: text("form_schema_version").notNull().default("1.0"),
  /**
   * draft | submitted | under_review | additional_info_required
   * | approved | rejected | suspended | closed
   */
  status: text("status").notNull().default("draft"),
  /** unverified | pending_review | verified | rejected | suspended */
  identityStatus: text("identity_status").notNull().default("unverified"),
  identityRejectionReason: text("identity_rejection_reason"),
  adminNotes: text("admin_notes"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  onboardingStep: integer("onboarding_step").notNull().default(1),
  featured: boolean("featured").notNull().default(false),
  featuredUntil: timestamp("featured_until", { withTimezone: true }),
  subscriptionPlan: text("subscription_plan").notNull().default("free"),
  subscriptionEnforced: boolean("subscription_enforced").notNull().default(false),
  vacationMode: boolean("vacation_mode").notNull().default(false),
  temporarilyClosed: boolean("temporarily_closed").notNull().default(false),
  bookingLeadMinutes: integer("booking_lead_minutes").notNull().default(60),
  avgRating: real("avg_rating").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  profileViews: integer("profile_views").notNull().default(0),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  /** Set when seller submit/publish is accepted — starts the 5-minute auto-review clock. */
  reviewSubmittedAt: timestamp("review_submitted_at", { withTimezone: true }),
  autoApproveAt: timestamp("auto_approve_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  rejectedBy: integer("rejected_by").references(() => usersTable.id),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspensionReason: text("suspension_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  ownerIdx: index("services_businesses_owner_idx").on(t.ownerId),
  countryIdx: index("services_businesses_country_idx").on(t.country),
  statusIdx: index("services_businesses_status_idx").on(t.status),
  cityIdx: index("services_businesses_city_idx").on(t.city),
  communeIdx: index("services_businesses_commune_idx").on(t.commune),
  typeIdx: index("services_businesses_type_idx").on(t.businessType),
  identityIdx: index("services_businesses_identity_idx").on(t.identityStatus),
  featuredIdx: index("services_businesses_featured_idx").on(t.featured),
  catalogIdx: index("services_businesses_catalog_idx").on(t.catalogOnly),
  autoApproveIdx: index("services_businesses_auto_approve_idx").on(t.autoApproveAt),
}));

export const servicesBusinessCategoriesTable = pgTable("services_business_categories", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").notNull().references(() => servicesCategoriesTable.id, { onDelete: "cascade" }),
}, (t) => ({
  uniq: uniqueIndex("services_biz_cat_uniq").on(t.businessId, t.categoryId),
}));

export const servicesIdentityVerificationsTable = pgTable("services_identity_verifications", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  legalName: text("legal_name").notNull(),
  countryOfResidence: text("country_of_residence").notNull(),
  documentIssuingCountry: text("document_issuing_country").notNull(),
  documentType: text("document_type").notNull(),
  documentFrontKey: text("document_front_key").notNull(),
  documentBackKey: text("document_back_key"),
  selfieKey: text("selfie_key").notNull(),
  businessDocKey: text("business_doc_key"),
  privacyNoticeAcceptedAt: timestamp("privacy_notice_accepted_at", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("pending_review"),
  rejectionReason: text("rejection_reason"),
  reviewedBy: integer("reviewed_by").references(() => usersTable.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reusedMarketKyc: boolean("reused_market_kyc").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_idv_business_idx").on(t.businessId),
  userIdx: index("services_idv_user_idx").on(t.userId),
  statusIdx: index("services_idv_status_idx").on(t.status),
}));

export const servicesStaffTable = pgTable("services_staff", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => usersTable.id),
  fullName: text("full_name").notNull(),
  photoUrl: text("photo_url"),
  biography: text("biography").notNull().default(""),
  yearsExperience: integer("years_experience").notNull().default(0),
  specializations: text("specializations").array().notNull().default([]),
  certifications: text("certifications").array().notNull().default([]),
  /** owner | staff | independent */
  role: text("role").notNull().default("owner"),
  /** pending | active | inactive | declined */
  inviteStatus: text("invite_status").notNull().default("active"),
  inviteToken: text("invite_token"),
  inviteEmail: text("invite_email"),
  isActive: boolean("is_active").notNull().default(true),
  avgRating: real("avg_rating").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_staff_business_idx").on(t.businessId),
  userIdx: index("services_staff_user_idx").on(t.userId),
  activeIdx: index("services_staff_active_idx").on(t.isActive),
}));

export const servicesOfferingsTable = pgTable("services_offerings", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").references(() => servicesCategoriesTable.id),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
  /** fixed | hourly | quote | starting */
  priceType: text("price_type").notNull().default("fixed"),
  priceMinor: integer("price_minor").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  prepMinutes: integer("prep_minutes").notNull().default(0),
  cleanupMinutes: integer("cleanup_minutes").notNull().default(0),
  /** at_business | at_customer | both | remote (Fiverr-style digital delivery) */
  serviceLocation: text("service_location").notNull().default("at_customer"),
  travelFeeMinor: integer("travel_fee_minor").notNull().default(0),
  depositRequired: boolean("deposit_required").notNull().default(false),
  depositMinor: integer("deposit_minor").notNull().default(0),
  /** percent of price or fixed — deposit_type: percent | fixed */
  depositType: text("deposit_type").notNull().default("fixed"),
  preparationInstructions: text("preparation_instructions").notNull().default(""),
  cancellationPolicy: text("cancellation_policy").notNull().default(""),
  /** active | inactive | archived */
  status: text("status").notNull().default("active"),
  /** under_review | approved | rejected — legacy rows default approved. */
  reviewStatus: text("review_status").notNull().default("approved"),
  reviewSubmittedAt: timestamp("review_submitted_at", { withTimezone: true }),
  autoApproveAt: timestamp("auto_approve_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  rejectedBy: integer("rejected_by").references(() => usersTable.id),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Official category slug for schema lookup (mirrors categoryId when set). */
  categorySlug: text("category_slug"),
  /** Category-specific publish/edit attributes (schema-validated JSON). */
  categoryAttributes: jsonb("category_attributes").$type<Record<string, unknown>>().notNull().default({}),
  formSchemaVersion: text("form_schema_version").notNull().default("1.0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_offerings_business_idx").on(t.businessId),
  categoryIdx: index("services_offerings_category_idx").on(t.categoryId),
  statusIdx: index("services_offerings_status_idx").on(t.status),
  reviewStatusIdx: index("services_offerings_review_status_idx").on(t.reviewStatus),
  categorySlugIdx: index("services_offerings_category_slug_idx").on(t.categorySlug),
}));

export const servicesOfferingAssignmentsTable = pgTable("services_offering_assignments", {
  id: serial("id").primaryKey(),
  offeringId: integer("offering_id").notNull().references(() => servicesOfferingsTable.id, { onDelete: "cascade" }),
  staffId: integer("staff_id").notNull().references(() => servicesStaffTable.id, { onDelete: "cascade" }),
}, (t) => ({
  uniq: uniqueIndex("services_offering_assign_uniq").on(t.offeringId, t.staffId),
}));

export const servicesWorkingHoursTable = pgTable("services_working_hours", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  /** null = business-level hours; set = staff-specific */
  staffId: integer("staff_id").references(() => servicesStaffTable.id, { onDelete: "cascade" }),
  /** 0=Sunday … 6=Saturday */
  weekday: integer("weekday").notNull(),
  isClosed: boolean("is_closed").notNull().default(false),
  openTime: text("open_time"),
  closeTime: text("close_time"),
  breakStart: text("break_start"),
  breakEnd: text("break_end"),
}, (t) => ({
  bizWeekIdx: index("services_hours_biz_weekday_idx").on(t.businessId, t.weekday),
  staffWeekIdx: index("services_hours_staff_weekday_idx").on(t.staffId, t.weekday),
}));

export const servicesAvailabilityExceptionsTable = pgTable("services_availability_exceptions", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  staffId: integer("staff_id").references(() => servicesStaffTable.id, { onDelete: "cascade" }),
  /** holiday | day_off | block | break | custom_hours */
  exceptionType: text("exception_type").notNull(),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  note: text("note").notNull().default(""),
  createdBy: integer("created_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  bizIdx: index("services_avail_exc_biz_idx").on(t.businessId),
  staffIdx: index("services_avail_exc_staff_idx").on(t.staffId),
  rangeIdx: index("services_avail_exc_range_idx").on(t.startAt, t.endAt),
}));

export const servicesBookingsTable = pgTable("services_bookings", {
  id: serial("id").primaryKey(),
  /** Public human-readable reference (unique). */
  bookingRef: text("booking_ref"),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id),
  customerId: integer("customer_id").notNull().references(() => usersTable.id),
  staffId: integer("staff_id").references(() => servicesStaffTable.id),
  offeringId: integer("offering_id").notNull().references(() => servicesOfferingsTable.id),
  quoteId: integer("quote_id"),
  /**
   * Canonical: requested → confirmed → on_the_way → arrived → in_progress → completed
   * Also: cancelled | disputed | rescheduled | no_show | expired
   * Legacy aliases still accepted by transition helper:
   * pending_confirmation→requested, checked_in→arrived, cancelled_by_*→cancelled
   */
  status: text("status").notNull().default("requested"),
  /** unpaid | deposit_paid | paid | refunded | partial_refund | pay_at_location | failed */
  paymentStatus: text("payment_status").notNull().default("unpaid"),
  /** at_business | at_customer */
  serviceLocation: text("service_location").notNull().default("at_customer"),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  expectedEndAt: timestamp("expected_end_at", { withTimezone: true }),
  timezone: text("timezone").notNull().default("America/Port-au-Prince"),
  /** Snapshotted offering details (immutable after booking). */
  serviceNameSnapshot: text("service_name_snapshot").notNull(),
  durationMinutesSnapshot: integer("duration_minutes_snapshot").notNull(),
  priceMinorSnapshot: integer("price_minor_snapshot").notNull(),
  travelFeeMinorSnapshot: integer("travel_fee_minor_snapshot").notNull().default(0),
  depositMinorSnapshot: integer("deposit_minor_snapshot").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  totalMinor: integer("total_minor").notNull(),
  /** Frozen on new checkouts; null for historical orders. */
  platformCommissionMinor: integer("platform_commission_minor"),
  customerName: text("customer_name"),
  customerPhone: text("customer_phone"),
  customerNotes: text("customer_notes").notNull().default(""),
  customerAddress: text("customer_address"),
  customerAddressInstructions: text("customer_address_instructions"),
  customerLatitude: real("customer_latitude"),
  customerLongitude: real("customer_longitude"),
  estimatedTravelMinutes: integer("estimated_travel_minutes"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  idempotencyKey: text("idempotency_key"),
  reservationExpiresAt: timestamp("reservation_expires_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancellationReason: text("cancellation_reason"),
  cancellationFeeMinor: integer("cancellation_fee_minor").notNull().default(0),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  arrivedAt: timestamp("arrived_at", { withTimezone: true }),
  onTheWayAt: timestamp("on_the_way_at", { withTimezone: true }),
  actualStartAt: timestamp("actual_start_at", { withTimezone: true }),
  disputeOpenedAt: timestamp("dispute_opened_at", { withTimezone: true }),
  customerKycRequired: boolean("customer_kyc_required").notNull().default(false),
  customerVerifiedAtBooking: timestamp("customer_verified_at_booking", { withTimezone: true }),
  professionalVerifiedAtBooking: timestamp("professional_verified_at_booking", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_bookings_business_idx").on(t.businessId),
  customerIdx: index("services_bookings_customer_idx").on(t.customerId),
  staffIdx: index("services_bookings_staff_idx").on(t.staffId),
  statusIdx: index("services_bookings_status_idx").on(t.status),
  startsIdx: index("services_bookings_starts_idx").on(t.startsAt),
  paymentIdx: index("services_bookings_payment_idx").on(t.paymentStatus),
  idempotencyUniq: uniqueIndex("services_bookings_idempotency_uniq").on(t.idempotencyKey),
  bookingRefUniq: uniqueIndex("services_bookings_booking_ref_uniq").on(t.bookingRef),
}));

export const servicesBookingHistoryTable = pgTable("services_booking_history", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id").notNull().references(() => servicesBookingsTable.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  actorId: integer("actor_id").references(() => usersTable.id),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  bookingIdx: index("services_booking_history_booking_idx").on(t.bookingId),
}));

export const servicesBookingReservationsTable = pgTable("services_booking_reservations", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  staffId: integer("staff_id").references(() => servicesStaffTable.id, { onDelete: "cascade" }),
  offeringId: integer("offering_id").notNull().references(() => servicesOfferingsTable.id, { onDelete: "cascade" }),
  customerId: integer("customer_id").notNull().references(() => usersTable.id),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  idempotencyKey: text("idempotency_key"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  rangeIdx: index("services_booking_res_range_idx").on(t.startsAt, t.endsAt),
  expiresIdx: index("services_booking_res_expires_idx").on(t.expiresAt),
  idempotencyUniq: uniqueIndex("services_booking_res_idempotency_uniq").on(t.idempotencyKey),
}));

/** Quote workflow — request → quote → accept/reject → optional booking. */
export const servicesQuotesTable = pgTable("services_quotes", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id),
  customerId: integer("customer_id").notNull().references(() => usersTable.id),
  offeringId: integer("offering_id").references(() => servicesOfferingsTable.id),
  staffId: integer("staff_id").references(() => servicesStaffTable.id),
  bookingId: integer("booking_id").references(() => servicesBookingsTable.id, { onDelete: "set null" }),
  /**
   * requested | quoted | accepted | rejected
   * | cancelled_by_customer | cancelled_by_business | expired | converted_to_booking
   */
  status: text("status").notNull().default("requested"),
  title: text("title").notNull().default(""),
  description: text("description").notNull().default(""),
  customerNotes: text("customer_notes").notNull().default(""),
  businessNotes: text("business_notes").notNull().default(""),
  /** at_business | at_customer | both */
  serviceLocation: text("service_location").notNull().default("at_customer"),
  customerAddress: text("customer_address"),
  customerLatitude: real("customer_latitude"),
  customerLongitude: real("customer_longitude"),
  proposedPriceMinor: integer("proposed_price_minor"),
  currency: text("currency").notNull().default("USD"),
  estimatedDurationMinutes: integer("estimated_duration_minutes"),
  /** fixed | hourly | quote | starting */
  priceType: text("price_type").notNull().default("quote"),
  depositMinor: integer("deposit_minor").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  idempotencyKey: text("idempotency_key"),
  /** Official category slug for customer request schema validation. */
  categorySlug: text("category_slug"),
  /** Category-specific customer request attributes (schema-validated JSON). */
  requestAttributes: jsonb("request_attributes").$type<Record<string, unknown>>().notNull().default({}),
  formSchemaVersion: text("form_schema_version").notNull().default("1.0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_quotes_business_idx").on(t.businessId),
  customerIdx: index("services_quotes_customer_idx").on(t.customerId),
  statusIdx: index("services_quotes_status_idx").on(t.status),
  idempotencyUniq: uniqueIndex("services_quotes_idempotency_uniq").on(t.idempotencyKey),
}));

export const servicesLicensesTable = pgTable("services_licenses", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  categoryId: integer("category_id").references(() => servicesCategoriesTable.id, { onDelete: "set null" }),
  licenseType: text("license_type").notNull().default("general"),
  licenseNumber: text("license_number").notNull(),
  issuingAuthority: text("issuing_authority").notNull().default(""),
  issuingCountry: text("issuing_country").notNull().default(""),
  documentKey: text("document_key"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  /** pending_review | verified | rejected | expired */
  status: text("status").notNull().default("pending_review"),
  rejectionReason: text("rejection_reason"),
  reviewedBy: integer("reviewed_by").references(() => usersTable.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_licenses_business_idx").on(t.businessId),
  statusIdx: index("services_licenses_status_idx").on(t.status),
}));

export const servicesPortfolioItemsTable = pgTable("services_portfolio_items", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  staffId: integer("staff_id").references(() => servicesStaffTable.id, { onDelete: "set null" }),
  categoryId: integer("category_id").references(() => servicesCategoriesTable.id),
  title: text("title").notNull().default(""),
  description: text("description").notNull().default(""),
  /** photo | before_after | video */
  mediaType: text("media_type").notNull().default("photo"),
  mediaUrl: text("media_url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  beforeUrl: text("before_url"),
  afterUrl: text("after_url"),
  priceReferenceMinor: integer("price_reference_minor"),
  currency: text("currency").notNull().default("USD"),
  likeCount: integer("like_count").notNull().default(0),
  /** published | hidden | reported | removed */
  status: text("status").notNull().default("published"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_portfolio_business_idx").on(t.businessId),
  staffIdx: index("services_portfolio_staff_idx").on(t.staffId),
  statusIdx: index("services_portfolio_status_idx").on(t.status),
}));

export const servicesFavoritesTable = pgTable("services_favorites", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  businessId: integer("business_id").references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  staffId: integer("staff_id").references(() => servicesStaffTable.id, { onDelete: "cascade" }),
  portfolioItemId: integer("portfolio_item_id").references(() => servicesPortfolioItemsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userBizUniq: uniqueIndex("services_fav_user_biz_uniq").on(t.userId, t.businessId),
  userStaffUniq: uniqueIndex("services_fav_user_staff_uniq").on(t.userId, t.staffId),
  userPortfolioUniq: uniqueIndex("services_fav_user_portfolio_uniq").on(t.userId, t.portfolioItemId),
  userIdx: index("services_fav_user_idx").on(t.userId),
}));

export const servicesReviewsTable = pgTable("services_reviews", {
  id: serial("id").primaryKey(),
  bookingId: integer("booking_id").notNull().references(() => servicesBookingsTable.id),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id),
  staffId: integer("staff_id").references(() => servicesStaffTable.id),
  customerId: integer("customer_id").notNull().references(() => usersTable.id),
  overallRating: integer("overall_rating").notNull(),
  serviceQuality: integer("service_quality"),
  professionalism: integer("professionalism"),
  punctuality: integer("punctuality"),
  cleanliness: integer("cleanliness"),
  comment: text("comment").notNull().default(""),
  photos: text("photos").array().notNull().default([]),
  ownerReply: text("owner_reply"),
  ownerRepliedAt: timestamp("owner_replied_at", { withTimezone: true }),
  /** published | hidden | reported */
  status: text("status").notNull().default("published"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  bookingUniq: uniqueIndex("services_reviews_booking_uniq").on(t.bookingId),
  businessIdx: index("services_reviews_business_idx").on(t.businessId),
  customerIdx: index("services_reviews_customer_idx").on(t.customerId),
  statusIdx: index("services_reviews_status_idx").on(t.status),
}));

export const servicesReportsTable = pgTable("services_reports", {
  id: serial("id").primaryKey(),
  reporterId: integer("reporter_id").notNull().references(() => usersTable.id),
  businessId: integer("business_id").references(() => servicesBusinessesTable.id),
  staffId: integer("staff_id").references(() => servicesStaffTable.id),
  reviewId: integer("review_id").references(() => servicesReviewsTable.id),
  portfolioItemId: integer("portfolio_item_id").references(() => servicesPortfolioItemsTable.id),
  bookingId: integer("booking_id").references(() => servicesBookingsTable.id),
  reason: text("reason").notNull(),
  details: text("details").notNull().default(""),
  /** open | reviewing | resolved | dismissed */
  status: text("status").notNull().default("open"),
  resolvedBy: integer("resolved_by").references(() => usersTable.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  statusIdx: index("services_reports_status_idx").on(t.status),
  reporterIdx: index("services_reports_reporter_idx").on(t.reporterId),
}));

export const servicesPromotionsTable = pgTable("services_promotions", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  /** featured | boost | discount | subscription */
  promoType: text("promo_type").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  discountPercent: integer("discount_percent"),
  discountMinor: integer("discount_minor"),
  currency: text("currency").notNull().default("USD"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  /** draft | active | expired | disabled — paid features stay disabled until SA enables */
  status: text("status").notNull().default("disabled"),
  isSponsored: boolean("is_sponsored").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  businessIdx: index("services_promotions_business_idx").on(t.businessId),
  statusIdx: index("services_promotions_status_idx").on(t.status),
}));

export const servicesCountryAvailabilityTable = pgTable("services_country_availability", {
  id: serial("id").primaryKey(),
  countryCode: text("country_code").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  /** under_review | approved | suspended */
  status: text("status").notNull().default("under_review"),
  notes: text("notes").notNull().default(""),
  updatedBy: integer("updated_by").references(() => usersTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  countryUniq: uniqueIndex("services_country_avail_uniq").on(t.countryCode),
}));

export const servicesSettingsTable = pgTable("services_settings", {
  id: serial("id").primaryKey(),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => ({
  bizKeyUniq: uniqueIndex("services_settings_biz_key_uniq").on(t.businessId, t.key),
}));

export const servicesAuditLogsTable = pgTable("services_audit_logs", {
  id: serial("id").primaryKey(),
  actorId: integer("actor_id").references(() => usersTable.id),
  businessId: integer("business_id").references(() => servicesBusinessesTable.id),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: integer("entity_id"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  actorIdx: index("services_audit_actor_idx").on(t.actorId),
  businessIdx: index("services_audit_business_idx").on(t.businessId),
  actionIdx: index("services_audit_action_idx").on(t.action),
}));

export const servicesNotificationsTable = pgTable("services_notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  businessId: integer("business_id").references(() => servicesBusinessesTable.id, { onDelete: "set null" }),
  bookingId: integer("booking_id").references(() => servicesBookingsTable.id, { onDelete: "set null" }),
  quoteId: integer("quote_id").references(() => servicesQuotesTable.id, { onDelete: "set null" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  href: text("href"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index("services_notif_user_idx").on(t.userId),
  unreadIdx: index("services_notif_unread_idx").on(t.userId, t.isRead),
}));

export const servicesRecentlyViewedTable = pgTable("services_recently_viewed", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  businessId: integer("business_id").notNull().references(() => servicesBusinessesTable.id, { onDelete: "cascade" }),
  viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userBizUniq: uniqueIndex("services_recent_user_biz_uniq").on(t.userId, t.businessId),
  userIdx: index("services_recent_user_idx").on(t.userId),
}));
