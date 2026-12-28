import {
  boolean,
  index,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/**
 * Centralized seller identity + optional international business documents.
 * Shared by Flexa Wholesale and Flexa Autoparts (and future modules).
 * Private storage keys only — never expose in public product/store JSON.
 */

/** One identity profile per user (reuses Market KYC when approved). */
export const sellerIdentityProfilesTable = pgTable(
  "seller_identity_profiles",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    /** individual | registered_business */
    entityType: text("entity_type").notNull().default("individual"),
    legalFullName: text("legal_full_name").notNull(),
    dateOfBirth: text("date_of_birth").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    countryOfResidence: text("country_of_residence").notNull(),
    /** ISO 3166-1 alpha-2 when known */
    countryCode: text("country_code").notNull(),
    tradeName: text("trade_name").notNull(),
    businessAddress: text("business_address").notNull(),
    latitude: real("latitude"),
    longitude: real("longitude"),
    /** national_id | passport | driving_license */
    idDocumentType: text("id_document_type").notNull(),
    /** Private Wasabi keys */
    idDocumentKey: text("id_document_key"),
    selfieKey: text("selfie_key"),
    reusedMarketKyc: boolean("reused_market_kyc").notNull().default(false),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    commercialActivityConfirmedAt: timestamp("commercial_activity_confirmed_at", {
      withTimezone: true,
    }),
    /** unverified | pending_review | verified | rejected */
    identityStatus: text("identity_status").notNull().default("unverified"),
    identityRejectionReason: text("identity_rejection_reason"),
    identityReviewedBy: integer("identity_reviewed_by").references(() => usersTable.id),
    identityReviewedAt: timestamp("identity_reviewed_at", { withTimezone: true }),
    /** unverified | pending_review | verified | skipped | not_applicable */
    businessStatus: text("business_status").notNull().default("not_applicable"),
    businessSkippedAt: timestamp("business_skipped_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    userUnique: uniqueIndex("seller_identity_profiles_user_uidx").on(t.userId),
    identityStatusIdx: index("seller_identity_profiles_identity_status_idx").on(t.identityStatus),
    countryIdx: index("seller_identity_profiles_country_idx").on(t.countryCode),
  }),
);

/**
 * Super-Admin configurable international business document catalog.
 * Seeded from verified official document names; never invents labels at runtime.
 */
export const internationalBusinessDocumentTypesTable = pgTable(
  "international_business_document_types",
  {
    id: serial("id").primaryKey(),
    /** ISO 3166-1 alpha-2 */
    countryCode: text("country_code").notNull(),
    countryName: text("country_name").notNull(),
    /** Stable key e.g. patente | registro_mercantil | kbis | cnpj */
    documentKey: text("document_key").notNull(),
    /** Official local-language name */
    officialName: text("official_name").notNull(),
    nameEn: text("name_en").notNull(),
    nameFr: text("name_fr").notNull().default(""),
    nameHt: text("name_ht").notNull().default(""),
    nameEs: text("name_es").notNull().default(""),
    explanationEn: text("explanation_en").notNull().default(""),
    explanationFr: text("explanation_fr").notNull().default(""),
    explanationHt: text("explanation_ht").notNull().default(""),
    explanationEs: text("explanation_es").notNull().default(""),
    /** image/jpeg,image/png,application/pdf */
    acceptedMimeTypes: text("accepted_mime_types").notNull().default("image/jpeg,image/png,application/pdf"),
    /** Always optional for Flexa sellers unless Super Admin marks legallyRequired */
    optional: boolean("optional").notNull().default(true),
    legallyRequired: boolean("legally_required").notNull().default(false),
    enabled: boolean("enabled").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    countryDocUnique: uniqueIndex("intl_biz_doc_types_country_key_uidx").on(t.countryCode, t.documentKey),
    countryIdx: index("intl_biz_doc_types_country_idx").on(t.countryCode),
  }),
);

/** Optional business document uploads per seller (private keys). */
export const sellerBusinessDocumentsTable = pgTable(
  "seller_business_documents",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    profileId: integer("profile_id")
      .notNull()
      .references(() => sellerIdentityProfilesTable.id, { onDelete: "cascade" }),
    /** wholesale | autoparts | market */
    module: text("module").notNull().default("wholesale"),
    countryCode: text("country_code").notNull(),
    documentKey: text("document_key").notNull(),
    documentLabel: text("document_label").notNull().default(""),
    storageKey: text("storage_key").notNull(),
    /** pending | verified | rejected | skipped */
    status: text("status").notNull().default("pending"),
    rejectionReason: text("rejection_reason"),
    verifiedBy: integer("verified_by").references(() => usersTable.id),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => ({
    userIdx: index("seller_business_documents_user_idx").on(t.userId),
    profileIdx: index("seller_business_documents_profile_idx").on(t.profileId),
    moduleIdx: index("seller_business_documents_module_idx").on(t.module),
  }),
);
