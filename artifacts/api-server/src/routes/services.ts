/**
 * Flexa Services API — professional services marketplace (plumbing, electrical, etc.).
 * Prices are always recomputed from DB. Private residential addresses never go public.
 */
import { Router } from "express";
import { logAdminAction } from "../lib/auditLogger";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  conversationsTable,
  messagesTable,
  servicesCategoriesTable,
  servicesBusinessesTable,
  servicesBusinessCategoriesTable,
  servicesIdentityVerificationsTable,
  servicesStaffTable,
  servicesOfferingsTable,
  servicesOfferingAssignmentsTable,
  servicesWorkingHoursTable,
  servicesAvailabilityExceptionsTable,
  servicesBookingsTable,
  servicesBookingHistoryTable,
  servicesBookingReservationsTable,
  servicesPortfolioItemsTable,
  servicesFavoritesTable,
  servicesReviewsTable,
  servicesReportsTable,
  servicesCountryAvailabilityTable,
  servicesAuditLogsTable,
  servicesNotificationsTable,
  servicesRecentlyViewedTable,
  servicesQuotesTable,
  servicesLicensesTable,
} from "@workspace/db";
import { hasRole, optionalAuth, requireAuth, requireNotRestricted, requireSuperAdmin } from "../middlewares/auth";
import { requireSellerModule } from "../middlewares/sellerModules";
import { publicDisplayName } from "../lib/publicDisplayName";
import {
  canonicalizeMarketplaceCountry,
  marketplaceCountrySqlCondition,
} from "../lib/marketplaceCountryEligibility";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import { normalizeServicesDomain, servicesRequiresCity } from "../lib/servicesDomain";
import { isValidBusinessPhone, normalizeDialablePhone } from "../lib/restaurantPhone";
import {
  SERVICES_PUBLIC_LAUNCH,
  SERVICES_BUSINESS_TYPES,
  SERVICES_BLOCKING_BOOKING_STATUSES,
  SERVICES_PRIVACY_NOTICE,
  SERVICES_DEFAULT_RADIUS_KM,
  SERVICES_DEFAULT_RADIUS_MI,
  canAccessServicesModule,
  canAccessServicesStaff,
  canTransitionServicesBooking,
  canTransitionServicesQuote,
  canCreateServicesCatalog,
  isServicesBusinessPubliclyVisible,
  isServicesPublicFixtureHidden,
  SERVICES_DEMO_SAMPLE_NAMES,
  normalizeServicesBookingStatus,
} from "../lib/servicesAccess";
import {
  generateDaySlots,
  haversineKm,
  isBusinessOpenNow,
  localYmd,
  type ServicesHourRow,
} from "../lib/servicesSchedule";
import {
  SERVICES_PRIMARY_CATEGORIES,
  servicesCategoryBySlug,
  isDigitalServicesCategory,
} from "../lib/servicesCategoriesCatalog";
import {
  getServicesFormSchema,
  isOfficialServicesCategorySlug,
  validateCategoryFormPayload,
  SERVICES_FORM_SCHEMA_VERSION,
  SERVICES_FORM_ALL_SLUGS,
} from "../lib/servicesFormSchemas";
import {
  fromMinorUnits,
  allowedCurrenciesForCountry,
  validateSellerCurrency,
} from "../lib/servicesMoney";
import {
  normalizeOfferingDelivery,
  normalizeOfferingPricing,
  offeringPriceLabel,
  primaryCtaForPriceType,
  mapFormPricingModelToPriceType,
} from "../lib/servicesOfferingCta";
import {
  createServicesPaymentIntent,
  refundServicesBooking,
  servicesBusinessCancelRequiresRefund,
} from "../lib/servicesStripe";
import {
  assertOwnedServicesIdvKey,
  servicesDocUpload,
  serveServicesIdentityDocument,
  uploadServicesIdentityDoc,
} from "../lib/servicesDocAccess";
import { ANDROID_DIGITAL_PURCHASE_UNAVAILABLE, isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";
import {
  canCustomerConfirmInPerson,
  canProfessionalAccept,
  generateBookingRef,
  isInPersonServiceLocation,
  issueServicesBookingPins,
  notifyCustomerPins,
  redactPersistedServicesPinNotifications,
  containsClearServicesPinDigits,
} from "../lib/servicesSafety";
import {
  customerIdentityRequiredPayload,
  evaluateCustomerHomeServiceAccess,
  isHomeServiceLocation,
} from "../lib/customerHomeServiceAccess";
import {
  SERVICES_CARD_MESSAGE_TYPE,
  SERVICES_INBOX_LABEL,
  buildServicesCardPayload,
  serializeServicesCard,
  servicesCardClientMessageId,
  servicesCardPreview,
} from "../lib/servicesChatCard";
import { emitNewMessage, emitConvUpdate } from "../lib/socketServer";
import {
  approveModuleReviewFields,
  isPubliclyVisibleModulePublication,
  moduleReviewApiFields,
  rejectModuleReviewFields,
  startModuleReviewClock,
} from "../lib/modulePublicationReview";

const router = Router();

/* ─── Access middleware ──────────────────────────────────────────────────── */

function isStaff(user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined) {
  return canAccessServicesStaff(user);
}

function isServicesModeratorViewer(
  user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined,
) {
  return isStaff(user) || hasRole(user, "moderator");
}

function moduleItemReviewClockFields(submittedAt?: Date) {
  const clock = startModuleReviewClock(submittedAt);
  return {
    reviewStatus: clock.reviewStatus,
    reviewSubmittedAt: clock.reviewSubmittedAt,
    autoApproveAt: clock.autoApproveAt,
    rejectionReason: clock.rejectionReason,
    rejectedAt: clock.rejectedAt,
    rejectedBy: clock.rejectedBy,
  };
}

function canViewUnpublishedServicesBusiness(
  row: typeof servicesBusinessesTable.$inferSelect,
  userId: number | undefined,
  user: Parameters<typeof isStaff>[0],
) {
  const isOwner = userId != null && Number(userId) === Number(row.ownerId);
  if (isOwner || isServicesModeratorViewer(user)) return true;
  if (row.catalogOnly) return false;
  return isPubliclyVisibleModulePublication({ status: row.status });
}

import { allowsLocalCountry, serviceGallery } from "../lib/serviceMedia";

function canViewServicesOfferingItem(
  svc: typeof servicesOfferingsTable.$inferSelect,
  userId: number | undefined,
  user: Parameters<typeof isStaff>[0],
  businessOwnerId: number,
) {
  if (svc.status === "deleted" || svc.status === "archived") return false;
  const isOwner = userId != null && Number(userId) === Number(businessOwnerId);
  if (isOwner || isServicesModeratorViewer(user)) return true;
  if (svc.status !== "active") return false;
  return isPubliclyVisibleModulePublication({ reviewStatus: svc.reviewStatus });
}

/** While public launch is false, require authenticated Super Admin (or public launch). */
async function requireServicesAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  if (SERVICES_PUBLIC_LAUNCH) {
    await optionalAuth(req,res,next);
    return;
  }
  await requireAuth(req, res, async () => {
    if (canAccessServicesModule(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Flexa Services preview is Super Admin only" });
  });
}

async function requireServicesAuthAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (canAccessServicesModule(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Flexa Services preview is Super Admin only" });
  });
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */

async function notify(userId: number, input: {
  businessId?: number | null;
  bookingId?: number | null;
  type: string;
  title: string;
  body?: string;
  href?: string;
}) {
  await db.insert(servicesNotificationsTable).values({
    userId,
    businessId: input.businessId ?? null,
    bookingId: input.bookingId ?? null,
    type: input.type,
    title: input.title,
    body: input.body ?? "",
    href: input.href ?? null,
  });
}

async function appendBookingHistory(input: {
  bookingId: number;
  fromStatus: string | null;
  toStatus: string;
  actorId: number;
  note?: string;
}) {
  try {
    await db.insert(servicesBookingHistoryTable).values({
      bookingId: input.bookingId,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      actorId: input.actorId,
      note: input.note ?? "",
    });
  } catch (err) {
    console.warn("services booking history insert skipped", err);
  }
}

async function writeAudit(input: {
  actorId?: number | null;
  businessId?: number | null;
  action: string;
  entityType?: string;
  entityId?: number;
  meta?: Record<string, unknown>;
}) {
  try {
    await db.insert(servicesAuditLogsTable).values({
      actorId: input.actorId ?? null,
      businessId: input.businessId ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      meta: input.meta ?? {},
    });
  } catch (err) {
    console.warn("services audit log skipped", err);
  }
}

function normalizeBusinessType(raw: string | null | undefined): string {
  const v = String(raw || "").toLowerCase().replace(/[\s-]+/g, "_");
  // Reject Beauty module types — do not silently map into Services.
  if (
    v === "barbershop" ||
    v === "independent_barber" ||
    v === "mobile_barber" ||
    v === "services_studio" ||
    v === "beauty_studio" ||
    v === "independent_beauty" ||
    v === "mobile_beauty"
  ) {
    return "__forbidden_beauty__";
  }
  const aliases: Record<string, string> = {
    // New canonical ids pass through.
    service_company: "service_company",
    independent_professional: "independent_professional",
    mobile_service_provider: "mobile_service_provider",
    repair_maintenance_shop: "repair_maintenance_shop",
    digital_agency: "digital_agency",
    freelancer: "freelancer",
    // Legacy Services ids → new catalog.
    independent: "independent_professional",
    solo: "independent_professional",
    individual: "independent_professional",
    company: "service_company",
    business: "service_company",
    corp: "service_company",
    corporation: "service_company",
    llc: "service_company",
    franchise: "service_company",
    mobile: "mobile_service_provider",
  };
  return aliases[v] || v;
}

const ALLOWED_BUSINESS_TYPES = new Set<string>(SERVICES_BUSINESS_TYPES);

function slugify(input: string): string {
  return String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "business";
}

function shapePublicBusiness(
  row: typeof servicesBusinessesTable.$inferSelect,
  extras?: {
    openNow?: boolean;
    distanceKm?: number | null;
    hours?: Array<typeof servicesWorkingHoursTable.$inferSelect>;
    offerings?: Array<ReturnType<typeof shapePublicOffering>>;
    staff?: Array<ReturnType<typeof shapePublicStaff>>;
    categories?: Array<{ id: number; slug: string; nameEn: string; kind: string }>;
    reviewsSummary?: { avgRating: number; ratingCount: number };
  },
) {
  const allowPublicAddress = row.showPublicAddress;
  return {
    id: row.id,
    ownerId: row.ownerId,
    businessType: row.businessType,
    serviceDomain: (row as { serviceDomain?: string }).serviceDomain || "local",
    name: row.name,
    slug: row.slug,
    description: row.description,
    logoUrl: row.logoUrl,
    coverUrl: row.coverUrl,
    phone: row.phone,
    email: row.email,
    whatsapp: row.whatsapp,
    country: row.country,
    region: row.region,
    city: row.city,
    commune: row.commune,
    streetAddress: allowPublicAddress ? row.streetAddress : null,
    postalCode: allowPublicAddress ? row.postalCode : null,
    publicAddress: allowPublicAddress ? (row.publicAddress || row.streetAddress || null) : null,
    showPublicAddress: allowPublicAddress,
    latitude: allowPublicAddress ? row.latitude : row.latitude,
    longitude: allowPublicAddress ? row.longitude : row.longitude,
    timezone: row.timezone,
    serviceLocationMode: row.serviceLocationMode,
    homeServiceAvailable: row.homeServiceAvailable,
    serviceRadiusKm: row.serviceRadiusKm,
    catalogOnly: row.catalogOnly,
    advertisingEnabled: row.advertisingEnabled,
    licenseVerified: row.licenseVerified,
    travelFeeMinor: row.travelFeeMinor,
    travelFee: fromMinorUnits(row.travelFeeMinor, row.currency),
    currency: row.currency,
    status: row.status,
    identityStatus: row.identityStatus,
    identityVerifiedBadge: row.identityStatus === "verified",
    featured: row.featured,
    vacationMode: row.vacationMode,
    temporarilyClosed: row.temporarilyClosed,
    bookingLeadMinutes: row.bookingLeadMinutes,
    avgRating: row.avgRating,
    ratingCount: row.ratingCount,
    profileViews: row.profileViews,
    subscriptionPlan: row.subscriptionPlan,
    openNow: extras?.openNow ?? false,
    distanceKm: extras?.distanceKm ?? null,
    hours: (extras?.hours ?? []).map((h) => ({
      weekday: h.weekday,
      isClosed: h.isClosed,
      openTime: h.openTime,
      closeTime: h.closeTime,
      breakStart: h.breakStart,
      breakEnd: h.breakEnd,
      staffId: h.staffId,
      professionalId: h.staffId,
    })),
    // Canonical + client aliases (web/mobile still use services/professionals).
    offerings: extras?.offerings,
    services: extras?.offerings,
    staff: extras?.staff,
    professionals: extras?.staff,
    categories: extras?.categories,
    reviewsSummary: extras?.reviewsSummary ?? {
      avgRating: row.avgRating,
      ratingCount: row.ratingCount,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...moduleReviewApiFields({
      status: row.status,
      reviewSubmittedAt: row.reviewSubmittedAt,
      autoApproveAt: row.autoApproveAt,
      rejectionReason: row.rejectionReason,
      rejectedAt: row.rejectedAt,
      rejectedBy: row.rejectedBy,
    }),
  };
}

function shapeOwnerBusiness(row: typeof servicesBusinessesTable.$inferSelect) {
  return {
    ...shapePublicBusiness(row),
    privateResidentialAddress: row.privateResidentialAddress,
    licenseNumber: row.licenseNumber,
    licenseAuthority: row.licenseAuthority,
    licenseExpiresAt: row.licenseExpiresAt?.toISOString() ?? null,
    adminNotes: row.adminNotes,
    onboardingStep: row.onboardingStep,
    categoryAttributes: (row as any).categoryAttributes ?? {},
    formSchemaVersion: (row as any).formSchemaVersion ?? SERVICES_FORM_SCHEMA_VERSION,
    termsAcceptedAt: row.termsAcceptedAt?.toISOString() ?? null,
    identityRejectionReason: row.identityRejectionReason,
    suspensionReason: row.suspensionReason,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

function formatOfferingMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}


function resolveOfficialCategorySlug(raw: unknown): string | null {
  const slug = String(raw || "").trim();
  if (!slug) return null;
  return isOfficialServicesCategorySlug(slug) ? slug : null;
}

function validateOfficialCategorySlugs(slugs: string[]): { ok: true; slugs: string[] } | { ok: false; error: string; unknown: string[] } {
  const cleaned = [...new Set(slugs.map((s) => String(s || "").trim()).filter(Boolean))].slice(0, 12);
  if (!cleaned.length) {
    return { ok: false, error: "At least one official category is required", unknown: [] };
  }
  const unknown = cleaned.filter((s) => !isOfficialServicesCategorySlug(s));
  if (unknown.length) {
    return { ok: false, error: "Unknown or unofficial category names are not allowed", unknown };
  }
  return { ok: true, slugs: cleaned };
}

function shapePublicOffering(row: typeof servicesOfferingsTable.$inferSelect) {
  const price = fromMinorUnits(row.priceMinor, row.currency);
  const cta = primaryCtaForPriceType(row.priceType);
  const priceLabel = offeringPriceLabel({
    priceType: row.priceType,
    price,
    currency: row.currency,
    formatMoney: formatOfferingMoney,
  });

  return {
    id: row.id,
    businessId: row.businessId,
    categoryId: row.categoryId,
    name: row.name,
    description: row.description,
    imageUrl: row.imageUrl,
    gallery: row.gallery,
    priceType: row.priceType,
    priceMinor: row.priceMinor,
    price,
    currency: row.currency,
    /** book = choose fixed/hourly/starting service; quote = request a quote */
    cta,
    priceLabel,
    durationMinutes: row.durationMinutes,
    prepMinutes: row.prepMinutes,
    cleanupMinutes: row.cleanupMinutes,
    serviceLocation: row.serviceLocation,
    travelFeeMinor: row.travelFeeMinor,
    travelFee: fromMinorUnits(row.travelFeeMinor, row.currency),
    depositRequired: row.depositRequired,
    depositMinor: row.depositMinor,
    depositType: row.depositType,
    preparationInstructions: row.preparationInstructions,
    cancellationPolicy: row.cancellationPolicy,
    status: row.status,
    sortOrder: row.sortOrder,
    categorySlug: (row as any).categorySlug ?? null,
    categoryAttributes: (row as any).categoryAttributes ?? {},
    formSchemaVersion: (row as any).formSchemaVersion ?? SERVICES_FORM_SCHEMA_VERSION,
    ...moduleReviewApiFields({
      reviewStatus: row.reviewStatus,
      status: row.status,
      reviewSubmittedAt: row.reviewSubmittedAt,
      autoApproveAt: row.autoApproveAt,
      rejectionReason: row.rejectionReason,
      rejectedAt: row.rejectedAt,
      rejectedBy: row.rejectedBy,
    }),
  };
}

function shapePublicStaff(row: typeof servicesStaffTable.$inferSelect) {
  return {
    id: row.id,
    businessId: row.businessId,
    fullName: row.fullName,
    photoUrl: row.photoUrl,
    biography: row.biography,
    yearsExperience: row.yearsExperience,
    specializations: row.specializations ?? [],
    certifications: row.certifications ?? [],
    role: row.role,
    isActive: row.isActive,
    avgRating: row.avgRating,
    ratingCount: row.ratingCount,
  };
}

function shapeBooking(
  row: typeof servicesBookingsTable.$inferSelect,
  opts?: { includePrivateAddress?: boolean },
) {
  return {
    id: row.id,
    bookingRef: row.bookingRef ?? null,
    businessId: row.businessId,
    customerId: row.customerId,
    staffId: row.staffId,
    professionalId: row.staffId,
    offeringId: row.offeringId,
    serviceId: row.offeringId,
    status: row.status,
    paymentStatus: row.paymentStatus,
    serviceLocation: row.serviceLocation,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    expectedEndAt: row.expectedEndAt?.toISOString() ?? null,
    timezone: row.timezone,
    serviceNameSnapshot: row.serviceNameSnapshot,
    durationMinutesSnapshot: row.durationMinutesSnapshot,
    priceMinorSnapshot: row.priceMinorSnapshot,
    travelFeeMinorSnapshot: row.travelFeeMinorSnapshot,
    depositMinorSnapshot: row.depositMinorSnapshot,
    currency: row.currency,
    totalMinor: row.totalMinor,
    total: fromMinorUnits(row.totalMinor, row.currency),
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    customerNotes: row.customerNotes,
    customerAddress: opts?.includePrivateAddress ? row.customerAddress : null,
    customerAddressInstructions: opts?.includePrivateAddress ? row.customerAddressInstructions : null,
    customerLatitude: opts?.includePrivateAddress ? row.customerLatitude : null,
    customerLongitude: opts?.includePrivateAddress ? row.customerLongitude : null,
    estimatedTravelMinutes: row.estimatedTravelMinutes,
    reservationExpiresAt: row.reservationExpiresAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancellationReason: row.cancellationReason,
    completedAt: row.completedAt?.toISOString() ?? null,
    arrivedAt: row.arrivedAt?.toISOString() ?? null,
    onTheWayAt: row.onTheWayAt?.toISOString() ?? null,
    actualStartAt: row.actualStartAt?.toISOString() ?? null,
    disputeOpenedAt: row.disputeOpenedAt?.toISOString() ?? null,
    customerKycRequired: row.customerKycRequired,
    customerVerifiedAtBooking: row.customerVerifiedAtBooking?.toISOString() ?? null,
    professionalVerifiedAtBooking: row.professionalVerifiedAtBooking?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function loadOwnerBusiness(ownerId: number, businessId: number) {
  const [row] = await db.select().from(servicesBusinessesTable).where(and(
    eq(servicesBusinessesTable.id, businessId),
    eq(servicesBusinessesTable.ownerId, Number(ownerId)),
  )).limit(1);
  return row ?? null;
}

/** Owner-only helper used by my-businesses mutating routes. */
async function requireOwnedBusiness(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  businessId: number,
): Promise<typeof servicesBusinessesTable.$inferSelect | null> {
  if (!req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return null;
  }
  if (!canCreateServicesCatalog(req.user)) {
    res.status(403).json({ error: "Not allowed to manage services businesses" });
    return null;
  }
  const row = await loadOwnerBusiness(req.userId, businessId);
  if (!row && !isStaff(req.user)) {
    res.status(404).json({ error: "Not found" });
    return null;
  }
  if (row) return row;
  const [asStaff] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!asStaff) {
    res.status(404).json({ error: "Not found" });
    return null;
  }
  return asStaff;
}

/** Owner or active staff with matching userId (or super admin). */
async function canAccessServicesCenter(
  userId: number,
  businessId: number,
  user?: { isSuperAdmin?: boolean; role?: string | null } | null,
): Promise<{ ok: boolean; business: typeof servicesBusinessesTable.$inferSelect | null; asStaff: boolean }> {
  const [business] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!business) return { ok: false, business: null, asStaff: false };
  if (isStaff(user) || Number(business.ownerId) === Number(userId)) {
    return { ok: true, business, asStaff: business.ownerId !== userId && isStaff(user) };
  }
  const [pro] = await db.select().from(servicesStaffTable).where(and(
    eq(servicesStaffTable.businessId, businessId),
    eq(servicesStaffTable.userId, userId),
    eq(servicesStaffTable.isActive, true),
    eq(servicesStaffTable.inviteStatus, "active"),
  )).limit(1);
  if (pro) return { ok: true, business, asStaff: true };
  return { ok: false, business, asStaff: false };
}

function computeDepositMinor(service: typeof servicesOfferingsTable.$inferSelect): number {
  if (!service.depositRequired) return 0;
  if (service.depositType === "percent") {
    const pct = Math.min(100, Math.max(0, service.depositMinor));
    return Math.round((service.priceMinor * pct) / 100);
  }
  return Math.min(service.priceMinor, Math.max(0, service.depositMinor));
}

async function loadHoursForSlot(
  businessId: number,
  staffId: number | null,
): Promise<ServicesHourRow[]> {
  if (staffId != null) {
    const proHours = await db.select().from(servicesWorkingHoursTable).where(and(
      eq(servicesWorkingHoursTable.businessId, businessId),
      eq(servicesWorkingHoursTable.staffId, staffId),
    ));
    if (proHours.length) {
      return proHours.map((h) => ({
        weekday: h.weekday,
        isClosed: h.isClosed,
        openTime: h.openTime,
        closeTime: h.closeTime,
        breakStart: h.breakStart,
        breakEnd: h.breakEnd,
      }));
    }
  }
  const bizHours = await db.select().from(servicesWorkingHoursTable).where(and(
    eq(servicesWorkingHoursTable.businessId, businessId),
    isNull(servicesWorkingHoursTable.staffId),
  ));
  return bizHours.map((h) => ({
    weekday: h.weekday,
    isClosed: h.isClosed,
    openTime: h.openTime,
    closeTime: h.closeTime,
    breakStart: h.breakStart,
    breakEnd: h.breakEnd,
  }));
}

async function loadBlockingIntervals(
  businessId: number,
  staffId: number | null,
  dayStart: Date,
  dayEnd: Date,
): Promise<Array<{ startsAt: Date; endsAt: Date }>> {
  const blocking = [...SERVICES_BLOCKING_BOOKING_STATUSES];
  const apptConds = [
    eq(servicesBookingsTable.businessId, businessId),
    inArray(servicesBookingsTable.status, blocking),
    gte(servicesBookingsTable.endsAt, dayStart),
    lte(servicesBookingsTable.startsAt, dayEnd),
  ];
  if (staffId != null) {
    apptConds.push(eq(servicesBookingsTable.staffId, staffId));
  }
  const bookings = await db.select({
    startsAt: servicesBookingsTable.startsAt,
    endsAt: servicesBookingsTable.endsAt,
  }).from(servicesBookingsTable).where(and(...apptConds));

  const now = new Date();
  const resConds = [
    eq(servicesBookingReservationsTable.businessId, businessId),
    gte(servicesBookingReservationsTable.expiresAt, now),
    gte(servicesBookingReservationsTable.endsAt, dayStart),
    lte(servicesBookingReservationsTable.startsAt, dayEnd),
  ];
  if (staffId != null) {
    resConds.push(eq(servicesBookingReservationsTable.staffId, staffId));
  }
  const reservations = await db.select({
    startsAt: servicesBookingReservationsTable.startsAt,
    endsAt: servicesBookingReservationsTable.endsAt,
  }).from(servicesBookingReservationsTable).where(and(...resConds));

  return [
    ...bookings.map((a) => ({ startsAt: a.startsAt, endsAt: a.endsAt })),
    ...reservations.map((r) => ({ startsAt: r.startsAt, endsAt: r.endsAt })),
  ];
}

async function loadExceptions(
  businessId: number,
  staffId: number | null,
  dayStart: Date,
  dayEnd: Date,
) {
  const rows = await db.select().from(servicesAvailabilityExceptionsTable).where(and(
    eq(servicesAvailabilityExceptionsTable.businessId, businessId),
    gte(servicesAvailabilityExceptionsTable.endAt, dayStart),
    lte(servicesAvailabilityExceptionsTable.startAt, dayEnd),
    staffId != null
      ? or(
        isNull(servicesAvailabilityExceptionsTable.staffId),
        eq(servicesAvailabilityExceptionsTable.staffId, staffId),
      )
      : sql`true`,
  ));
  return rows.map((r) => ({
    exceptionType: r.exceptionType,
    startAt: r.startAt,
    endAt: r.endAt,
  }));
}

/* ─── Demo / sample purge (Accueil / Top rated must stay clean) ──────────── */

let servicesDemoSamplesPurged = false;

/** Soft-remove known sample businesses once per process (idempotent). */
async function purgeServicesDemoSamplesOnce(): Promise<void> {
  if (servicesDemoSamplesPurged) return;
  servicesDemoSamplesPurged = true;
  try {
    for (const sampleName of SERVICES_DEMO_SAMPLE_NAMES) {
      await db
        .update(servicesBusinessesTable)
        .set({
          status: "suspended",
          catalogOnly: true,
          featured: false,
          updatedAt: new Date(),
        })
        .where(sql`lower(trim(${servicesBusinessesTable.name})) = ${sampleName.toLowerCase()}`);
    }
  } catch {
    // Discovery still filters by name even if soft-suspend fails.
    servicesDemoSamplesPurged = false;
  }
}

/* ─── Category seed ──────────────────────────────────────────────────────── */

async function ensureDefaultCategories() {
  // Only seed missing entries. Preserve administrator edits and inactive categories.
  for (const cat of SERVICES_PRIMARY_CATEGORIES) {
    const [row] = await db.select({ id: servicesCategoriesTable.id })
      .from(servicesCategoriesTable)
      .where(eq(servicesCategoriesTable.slug, cat.slug))
      .limit(1);
    if (!row) {
      await db.insert(servicesCategoriesTable).values({
        kind: cat.kind,
        slug: cat.slug,
        nameEn: cat.nameEn,
        nameFr: cat.nameFr,
        nameHt: cat.nameHt,
        nameEs: cat.nameEs,
        descriptionEn: cat.descriptionEn,
        imageUrl: cat.imageUrl,
        glyph: cat.glyph,
        color: cat.color,
        requiresLicense: cat.requiresLicense,
        sortOrder: cat.sortOrder,
        isActive: true,
      }).onConflictDoNothing();
    }
  }
}

/* ─── PUBLIC / META ──────────────────────────────────────────────────────── */

router.get("/services/launch", async (_req, res) => {
  res.json({
    native: true,
    publicLaunch: SERVICES_PUBLIC_LAUNCH,
    access: SERVICES_PUBLIC_LAUNCH ? "public" : "super_admin_preview",
    privacyNotice: SERVICES_PRIVACY_NOTICE,
    defaultRadiusKm: SERVICES_DEFAULT_RADIUS_KM,
    defaultRadiusMi: SERVICES_DEFAULT_RADIUS_MI,
    domains: ["local", "digital"],
    businessTypes: [...SERVICES_BUSINESS_TYPES],
    deliveryMethods: ["at_business", "at_customer", "remote", "multiple"],
    illustrativePhotosNotice:
      "Category photographs are illustrative and do not depict registered providers.",
    digitalPaymentPolicy:
      "Digital freelance transactions on iOS/Android require per-type store policy review before native checkout.",
    platformFees: { commission: 0, registrationFee: 0, monthlySubscription: 0 },
    /** Subscription policy for provider onboarding banners (not hardcoded in clients). */
    subscription: {
      freeTrialDays: 30,
      freeTrialStartsOn: "first_eligible_listing_publish",
      paymentGraceDays: 7,
      remindersEnabled: true,
      listingRestrictedAfterGraceIfUnpaid: true,
      authorizedLaunchPromotionActive: true,
      authorizedLaunchPromotionNote:
        "Authorized launch promotion: eligible providers may publish during the free trial without subscription fees.",
      storeBillingRequiredForDigitalIap: true,
    },
  });
});

router.get("/services/form-schemas", requireServicesAccess, async (req, res): Promise<void> => {
  const purpose = String(req.query.purpose || "").trim() as "provider" | "publish" | "request";
  const slug = String(req.query.categorySlug || req.query.slug || "").trim();
  if (purpose && !["provider", "publish", "request"].includes(purpose)) {
    res.status(400).json({ error: "purpose must be provider|publish|request" });
    return;
  }
  if (slug) {
    if (!isOfficialServicesCategorySlug(slug)) {
      res.status(400).json({ error: "Unknown category", code: "UNKNOWN_CATEGORY" });
      return;
    }
    if (!purpose) {
      res.json({
        version: SERVICES_FORM_SCHEMA_VERSION,
        categorySlug: slug,
        schemas: {
          provider: getServicesFormSchema(slug, "provider"),
          publish: getServicesFormSchema(slug, "publish"),
          request: getServicesFormSchema(slug, "request"),
        },
      });
      return;
    }
    const schema = getServicesFormSchema(slug, purpose);
    if (!schema) {
      res.status(404).json({ error: "Schema not found" });
      return;
    }
    res.json({ version: SERVICES_FORM_SCHEMA_VERSION, schema });
    return;
  }
  res.json({
    version: SERVICES_FORM_SCHEMA_VERSION,
    categorySlugs: [...SERVICES_FORM_ALL_SLUGS],
    purposes: ["provider", "publish", "request"],
  });
});

router.get("/services/categories", requireServicesAccess, async (_req, res): Promise<void> => {
  await ensureDefaultCategories();
  const rows = await db.select().from(servicesCategoriesTable)
    .where(eq(servicesCategoriesTable.isActive, true))
    .orderBy(asc(servicesCategoriesTable.sortOrder), asc(servicesCategoriesTable.id));
  res.json({ categories: rows });
});

router.get("/services/countries", requireServicesAccess, async (_req, res): Promise<void> => {
  const rows = await db.select().from(servicesCountryAvailabilityTable)
    .orderBy(asc(servicesCountryAvailabilityTable.countryCode));
  res.json({
    countries: rows.map((c) => ({
      countryCode: c.countryCode,
      enabled: c.enabled,
      status: c.status,
      publiclyActive: c.enabled && c.status === "approved",
      notes: c.notes,
    })),
  });
});

/* ─── DISCOVER ───────────────────────────────────────────────────────────── */

router.get("/services/businesses", requireServicesAccess, async (req, res): Promise<void> => {
  try {
    const q = String(req.query.q || "").trim();
    const city = String(req.query.city || "").trim();
    const region = String(req.query.region || "").trim();
    const commune = String(req.query.commune || "").trim();
    const postalCode = String(req.query.postalCode || "").trim();
    const businessTypeRaw = String(req.query.businessType || "").trim();
    const businessType = businessTypeRaw ? normalizeBusinessType(businessTypeRaw) : "";
    const categorySlug = String(req.query.categorySlug || "").trim();
    const domainRaw = String(req.query.domain || "").trim().toLowerCase();
    const domain =
      domainRaw === "digital" || domainRaw === "local" || domainRaw === "both" ? domainRaw : "";
    const openNowOnly = req.query.openNow === "1" || req.query.openNow === "true";
    const homeService = req.query.homeService === "1" || req.query.homeService === "true";
    const featuredOnly = req.query.featured === "1" || req.query.featured === "true";
    const availableToday = req.query.availableToday === "1" || req.query.availableToday === "true";
    const minRating = req.query.minRating != null ? Number(req.query.minRating) : null;
    const maxPriceMinor = req.query.maxPriceMinor != null ? Number(req.query.maxPriceMinor) : null;
    const lat = req.query.lat != null ? Number(req.query.lat) : null;
    const lng = req.query.lng != null ? Number(req.query.lng) : null;
    const nearby = req.query.nearby === "1" || req.query.nearby === "true";
    const radiusMiRaw = req.query.radiusMi != null ? Number(req.query.radiusMi) : null;
    let radiusKmRaw = req.query.radiusKm != null ? Number(req.query.radiusKm) : null;
    if (radiusKmRaw == null && radiusMiRaw != null && Number.isFinite(radiusMiRaw)) {
      radiusKmRaw = radiusMiRaw * 1.60934;
    }
    if (radiusKmRaw == null && domain !== "digital" && (nearby || (lat != null && lng != null))) {
      radiusKmRaw = SERVICES_DEFAULT_RADIUS_KM;
    }
    // Digital / remote freelance discovery must not be geo-radius restricted.
    let radiusKm = domain === "digital"
      ? null
      : (radiusKmRaw != null && Number.isFinite(radiusKmRaw)
        ? Math.min(200, Math.max(0.5, radiusKmRaw))
        : null);
    const sortBy = String(req.query.sortBy || (
      domain === "digital" ? "rating" : ((nearby || (lat != null && lng != null)) ? "distance" : "rating")
    ));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const queryCountry = String(req.query.country || "").trim();
    const profileCountry = String(req.user?.country || "").trim();
    const staff = isStaff(req.user);
    const staffBrowse = staff || hasRole(req.user, "moderator");
    const forceAllCountries = staffBrowse && ["1", "true", "yes"].includes(
      String(req.query.allCountries || "").trim().toLowerCase(),
    );
    // Authenticated buyers: profile country wins (query cannot spoof).
    // Staff: query country / allCountries for ops preview across markets.
    const country = forceAllCountries
      ? ""
      : staffBrowse && queryCountry
        ? queryCountry
        : (profileCountry || queryCountry);
    // Digital (Fiverr) is worldwide — no country gate. Local (Thumbtack) needs area.
    const isDigitalDomain = domain === "digital";
    // Guests without a country: empty success so the UI can prompt for location
    // instead of treating discovery as a hard failure (local only).
    if (!isDigitalDomain && !country && !staffBrowse) {
      res.json({
        businesses: [],
        total: 0,
        code: "COUNTRY_REQUIRED",
        message: "Select a country or city to browse nearby service businesses.",
        platformFees: { commission: 0 },
      });
      return;
    }
    if (!isDigitalDomain && queryCountry && profileCountry && !staffBrowse
      && queryCountry.toLowerCase() !== profileCountry.toLowerCase()) {
      res.status(403).json({ error: "Cannot browse service businesses outside your selected country" });
      return;
    }

    await purgeServicesDemoSamplesOnce();

    const conds = [
      sql`trim(${servicesBusinessesTable.name}) !~* '^QA-ISO-[0-9]+([[:space:]]|$)'`,
      // Explicit demo samples (e.g. Delmas Plumbing Pro) never appear on Accueil / Top rated.
      sql`lower(trim(${servicesBusinessesTable.name})) NOT IN (${sql.join(
        SERVICES_DEMO_SAMPLE_NAMES.map((n) => sql`${n.toLowerCase()}`),
        sql`, `,
      )})`,
      sql`lower(${servicesBusinessesTable.status}) = 'approved'`,
      sql`EXISTS (SELECT 1 FROM services_offerings so WHERE so.business_id = ${servicesBusinessesTable.id}
        AND so.status='active' AND so.review_status='approved'
        ${isDigitalDomain ? sql`AND so.service_location='remote'` : sql`AND so.service_location <> 'remote'`}
        ${categorySlug ? sql`AND (so.category_slug=${categorySlug} OR (so.category_slug IS NULL AND so.category_id IN (SELECT id FROM services_categories WHERE slug=${categorySlug})))` : sql``})`,
      eq(servicesBusinessesTable.catalogOnly, false),
    ];
    // matchesServiceGeography: digital skips country/area; local requires match.
    if (!isDigitalDomain && country) {
      const canonical = canonicalizeMarketplaceCountry(country) || country;
      conds.push(marketplaceCountrySqlCondition(servicesBusinessesTable.country, canonical));
    }
    if (!isDigitalDomain && city) conds.push(ilike(servicesBusinessesTable.city, city));
    if (!isDigitalDomain && region) conds.push(ilike(servicesBusinessesTable.region, region));
    if (!isDigitalDomain && commune) conds.push(ilike(servicesBusinessesTable.commune, commune));
    if (!isDigitalDomain && postalCode) conds.push(ilike(servicesBusinessesTable.postalCode, postalCode));
    if (businessType && businessType !== "all") {
      conds.push(sql`lower(replace(${servicesBusinessesTable.businessType}, '-', '_')) = ${businessType}`);
    }
    // BOTH providers appear in digital (worldwide) and local (geo-filtered) discovery.
    if (domain === "digital") {
      conds.push(sql`lower(coalesce(${servicesBusinessesTable.serviceDomain}, 'local')) IN ('digital', 'both')`);
    } else if (domain === "local") {
      conds.push(sql`lower(coalesce(${servicesBusinessesTable.serviceDomain}, 'local')) IN ('local', 'both')`);
    } else if (domain === "both") {
      conds.push(sql`lower(coalesce(${servicesBusinessesTable.serviceDomain}, 'local')) = 'both'`);
    }
    if (homeService) conds.push(eq(servicesBusinessesTable.homeServiceAvailable, true));
    if (featuredOnly) {
      conds.push(eq(servicesBusinessesTable.featured, true));
      conds.push(or(
        isNull(servicesBusinessesTable.featuredUntil),
        gte(servicesBusinessesTable.featuredUntil, new Date()),
      )!);
    }
    if (minRating != null && Number.isFinite(minRating)) {
      conds.push(gte(servicesBusinessesTable.avgRating, minRating));
    }
    if (q) {
      conds.push(or(
        ilike(servicesBusinessesTable.name, `%${q}%`),
        ilike(servicesBusinessesTable.description, `%${q}%`),
        ilike(servicesBusinessesTable.city, `%${q}%`),
        sql`EXISTS (SELECT 1 FROM services_offerings so WHERE so.business_id=${servicesBusinessesTable.id}
          AND so.status='active' AND so.review_status='approved' AND so.name ILIKE ${"%"+q+"%"})`,
      )!);
    }
    if (categorySlug) {
      const catDef = servicesCategoryBySlug(categorySlug);
      const typeFallbacks = (catDef?.businessTypes || [])
        .map((t) => t.toLowerCase().replace(/-/g, "_"));
      const linkMatch = sql`EXISTS (
        SELECT 1 FROM services_business_categories bbc
        JOIN services_categories bc ON bc.id = bbc.category_id
        WHERE bbc.business_id = ${servicesBusinessesTable.id}
          AND bc.slug = ${categorySlug}
          AND bc.is_active = TRUE
      )`;
      if (catDef?.mobileDelivery) {
        conds.push(or(
          linkMatch,
          eq(servicesBusinessesTable.homeServiceAvailable, true),
          sql`lower(replace(${servicesBusinessesTable.businessType}, '-', '_')) IN ('mobile')`,
          sql`lower(${servicesBusinessesTable.serviceLocationMode}) IN ('at_customer', 'both')`,
        )!);
      } else if (typeFallbacks.length) {
        const inList = typeFallbacks.map((t) => `'${t.replace(/'/g, "")}'`).join(", ");
        conds.push(or(
          linkMatch,
          sql`lower(replace(${servicesBusinessesTable.businessType}, '-', '_')) IN (${sql.raw(inList)})`,
        )!);
      } else {
        conds.push(linkMatch);
      }
    }
    if (maxPriceMinor != null && Number.isFinite(maxPriceMinor)) {
      conds.push(sql`EXISTS (
        SELECT 1 FROM services_offerings so
        WHERE so.business_id = ${servicesBusinessesTable.id}
          AND so.status = 'active'
          AND so.review_status = 'approved'
          AND so.price_minor <= ${maxPriceMinor}
      )`);
    }

    const rows = await db.select().from(servicesBusinessesTable)
      .where(and(...conds))
      .orderBy(desc(servicesBusinessesTable.featured), desc(servicesBusinessesTable.avgRating))
      .limit(Math.min(200, limit + offset + 40));

    const previews=rows.length?await db.select().from(servicesOfferingsTable).where(and(
      inArray(servicesOfferingsTable.businessId,rows.map(r=>r.id)),
      eq(servicesOfferingsTable.status,"active"),eq(servicesOfferingsTable.reviewStatus,"approved"),
      isDigitalDomain?eq(servicesOfferingsTable.serviceLocation,"remote"):sql`${servicesOfferingsTable.serviceLocation} <> 'remote'`,
      categorySlug?or(eq(servicesOfferingsTable.categorySlug,categorySlug),and(isNull(servicesOfferingsTable.categorySlug),sql`${servicesOfferingsTable.categoryId} IN (SELECT id FROM services_categories WHERE slug=${categorySlug})`)):undefined,
      maxPriceMinor!=null&&Number.isFinite(maxPriceMinor)?lte(servicesOfferingsTable.priceMinor,maxPriceMinor):undefined,
    )).orderBy(asc(servicesOfferingsTable.sortOrder),asc(servicesOfferingsTable.id)):[];
    const out = [];
    for (const row of rows) {
      try {
        if (isServicesPublicFixtureHidden(row.name)) continue;
        const hours = await db.select().from(servicesWorkingHoursTable).where(and(
          eq(servicesWorkingHoursTable.businessId, row.id),
          isNull(servicesWorkingHoursTable.staffId),
        ));
        const hourRows: ServicesHourRow[] = hours.map((h) => ({
          weekday: h.weekday,
          isClosed: h.isClosed,
          openTime: h.openTime,
          closeTime: h.closeTime,
          breakStart: h.breakStart,
          breakEnd: h.breakEnd,
        }));
        const openNow = isBusinessOpenNow(
          hourRows,
          row.timezone,
          new Date(),
          row.vacationMode,
          row.temporarilyClosed,
        );
        if (openNowOnly && !openNow) continue;
        if (availableToday && !openNow) {
          // Soft filter: require at least one open weekday matching today.
          const todayWeekday = new Date().getDay();
          const todayHours = hourRows.find((h) => h.weekday === todayWeekday);
          if (!todayHours || todayHours.isClosed) continue;
        }

        let distanceKm: number | null = null;
        if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)
          && row.latitude != null && row.longitude != null) {
          distanceKm = Math.round(haversineKm(lat, lng, row.latitude, row.longitude) * 10) / 10;
        }
        if (domain !== "digital" && radiusKm != null && lat != null && lng != null && distanceKm != null && distanceKm > radiusKm) {
          continue;
        }

        const matches=previews.filter(s=>s.businessId===row.id);
        const preview=(q&&matches.find(s=>s.name.toLowerCase().includes(q.toLowerCase())))||matches[0];
        if(preview)out.push(shapePublicBusiness(row, { openNow, distanceKm, hours,offerings:[shapePublicOffering(preview)] }));
      } catch (rowErr) {
        req.log?.warn?.({ err: rowErr, businessId: row.id }, "GET /services/businesses skipped row");
      }
    }

    if (sortBy === "distance" && lat != null && lng != null) {
      out.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
    } else if (sortBy === "name") {
      out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    } else if (sortBy === "price") {
      // Keep rating/featured order from query; no per-row min price loaded here.
    } else if (sortBy === "newest") {
      out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    }

    res.json({
      businesses: out.slice(offset, offset + limit),
      total: out.length,
      platformFees: { commission: 0 },
    });
  } catch (err) {
    req.log?.error?.({ err }, "GET /services/businesses failed");
    res.status(500).json({ error: "Unable to load service businesses. Please try again." });
  }
});

router.get("/services/businesses/:id", requireServicesAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Business not found" }); return; }
  const isOwner = Number(req.userId) === Number(row.ownerId);
  const staffBrowse = isServicesModeratorViewer(req.user);
  if (!canViewUnpublishedServicesBusiness(row, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (!isServicesBusinessPubliclyVisible(row) && !isOwner && !isStaff(req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (!isOwner && !isStaff(req.user) && row.serviceDomain !== "digital") {
    const profileCountry = String(req.user?.country || "").trim();
    const queryCountry = String(req.query.country || "").trim();
    const effective = profileCountry || queryCountry;
    if (!effective) {
      res.status(400).json({
        code: "COUNTRY_REQUIRED",
        error: req.userId
          ? "Your account country is required to view this business."
          : "Select a marketplace country.",
      });
      return;
    }
    if (profileCountry && queryCountry && profileCountry.toLowerCase() !== queryCountry.toLowerCase()) {
      res.status(403).json({ error: "Cannot browse services outside your selected country" });
      return;
    }
    if (row.country && !allowsLocalCountry(row.country,effective)) {
      res.status(404).json({ error: "Business not found" });
      return;
    }
  }

  const [hours, offerings, staffMembers, catLinks] = await Promise.all([
    db.select().from(servicesWorkingHoursTable).where(and(
      eq(servicesWorkingHoursTable.businessId, id),
      isNull(servicesWorkingHoursTable.staffId),
    )),
    db.select().from(servicesOfferingsTable).where(and(
      eq(servicesOfferingsTable.businessId, id),
      eq(servicesOfferingsTable.status, "active"),
      ...(!isOwner && !staffBrowse ? [eq(servicesOfferingsTable.reviewStatus, "approved")] : []),
    )).orderBy(asc(servicesOfferingsTable.sortOrder)),
    db.select().from(servicesStaffTable).where(and(
      eq(servicesStaffTable.businessId, id),
      eq(servicesStaffTable.isActive, true),
    )),
    db.select().from(servicesBusinessCategoriesTable)
      .where(eq(servicesBusinessCategoriesTable.businessId, id)),
  ]);

  let categories: Array<{ id: number; slug: string; nameEn: string; kind: string }> = [];
  if (catLinks.length) {
    const cats = await db.select().from(servicesCategoriesTable)
      .where(inArray(servicesCategoriesTable.id, catLinks.map((c) => c.categoryId)));
    categories = cats.map((c) => ({ id: c.id, slug: c.slug, nameEn: c.nameEn, kind: c.kind }));
  }

  const hourRows: ServicesHourRow[] = hours.map((h) => ({
    weekday: h.weekday,
    isClosed: h.isClosed,
    openTime: h.openTime,
    closeTime: h.closeTime,
    breakStart: h.breakStart,
    breakEnd: h.breakEnd,
  }));
  const openNow = isBusinessOpenNow(
    hourRows, row.timezone, new Date(), row.vacationMode, row.temporarilyClosed,
  );

  // Increment views (best-effort).
  void db.update(servicesBusinessesTable).set({
    profileViews: sql`${servicesBusinessesTable.profileViews} + 1`,
  }).where(eq(servicesBusinessesTable.id, id)).catch(() => undefined);

  res.json({
    business: { isOwner, ...shapePublicBusiness(row, {
      openNow,
      hours,
      offerings: offerings.map(shapePublicOffering),
      staff: staffMembers.map(shapePublicStaff),
      categories,
      reviewsSummary: { avgRating: row.avgRating, ratingCount: row.ratingCount },
    }) },
  });
});

router.get("/services/businesses/:id/portfolio", requireServicesAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [biz] = await db.select().from(servicesBusinessesTable).where(eq(servicesBusinessesTable.id, id)).limit(1);
  if (!biz || !canViewUnpublishedServicesBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  const items = await db.select().from(servicesPortfolioItemsTable).where(and(
    eq(servicesPortfolioItemsTable.businessId, id),
    eq(servicesPortfolioItemsTable.status, "published"),
  )).orderBy(desc(servicesPortfolioItemsTable.createdAt)).limit(100);
  res.json({ items });
});

router.get("/services/businesses/:id/reviews", requireServicesAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [biz] = await db.select().from(servicesBusinessesTable).where(eq(servicesBusinessesTable.id, id)).limit(1);
  if (!biz || !canViewUnpublishedServicesBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const reviews = await db.select().from(servicesReviewsTable).where(and(
    eq(servicesReviewsTable.businessId, id),
    eq(servicesReviewsTable.status, "published"),
  )).orderBy(desc(servicesReviewsTable.createdAt)).limit(limit).offset(offset);
  res.json({
    reviews: reviews.map((r) => ({
      id: r.id,
      overallRating: r.overallRating,
      serviceQuality: r.serviceQuality,
      professionalism: r.professionalism,
      punctuality: r.punctuality,
      cleanliness: r.cleanliness,
      comment: r.comment,
      photos: r.photos ?? [],
      ownerReply: r.ownerReply,
      ownerRepliedAt: r.ownerRepliedAt?.toISOString() ?? null,
      staffId: r.staffId,
      createdAt: r.createdAt.toISOString(),
    })),
    avgRating: biz.avgRating,
    ratingCount: biz.ratingCount,
  });
});

router.get("/services/staff/:id", requireServicesAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [pro] = await db.select().from(servicesStaffTable)
    .where(eq(servicesStaffTable.id, id)).limit(1);
  if (!pro || !pro.isActive) { res.status(404).json({ error: "Staff not found" }); return; }
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, pro.businessId)).limit(1);
  if (!biz || !canViewUnpublishedServicesBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Staff not found" }); return;
  }
  const isOwner = Number(req.userId) === Number(biz.ownerId);
  const staffBrowse = isServicesModeratorViewer(req.user);
  const assignments = await db.select().from(servicesOfferingAssignmentsTable)
    .where(eq(servicesOfferingAssignmentsTable.staffId, id));
  let offerings: Array<ReturnType<typeof shapePublicOffering>> = [];
  if (assignments.length) {
    const svc = await db.select().from(servicesOfferingsTable).where(and(
      inArray(servicesOfferingsTable.id, assignments.map((a) => a.offeringId)),
      eq(servicesOfferingsTable.status, "active"),
      ...(!isOwner && !staffBrowse ? [eq(servicesOfferingsTable.reviewStatus, "approved")] : []),
    ));
    offerings = svc.map(shapePublicOffering);
  }
  const staff = shapePublicStaff(pro);
  res.json({
    staff,
    professional: staff,
    business: shapePublicBusiness(biz),
    offerings,
    services: offerings,
  });
});

router.get("/services/professionals/:id", requireServicesAccess, async (req, res): Promise<void> => {
  // Alias of /services/staff/:id for legacy web/mobile clients.
  const id = Number(req.params.id);
  const [pro] = await db.select().from(servicesStaffTable)
    .where(eq(servicesStaffTable.id, id)).limit(1);
  if (!pro || !pro.isActive) { res.status(404).json({ error: "Professional not found" }); return; }
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, pro.businessId)).limit(1);
  if (!biz || !canViewUnpublishedServicesBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Professional not found" }); return;
  }
  const isOwner = Number(req.userId) === Number(biz.ownerId);
  const staffBrowse = isServicesModeratorViewer(req.user);
  const assignments = await db.select().from(servicesOfferingAssignmentsTable)
    .where(eq(servicesOfferingAssignmentsTable.staffId, id));
  let offerings: Array<ReturnType<typeof shapePublicOffering>> = [];
  if (assignments.length) {
    const svc = await db.select().from(servicesOfferingsTable).where(and(
      inArray(servicesOfferingsTable.id, assignments.map((a) => a.offeringId)),
      eq(servicesOfferingsTable.status, "active"),
      ...(!isOwner && !staffBrowse ? [eq(servicesOfferingsTable.reviewStatus, "approved")] : []),
    ));
    offerings = svc.map(shapePublicOffering);
  }
  const staff = shapePublicStaff(pro);
  res.json({
    staff,
    professional: staff,
    business: shapePublicBusiness(biz),
    offerings,
    services: offerings,
  });
});

router.get("/services/offerings/:id", requireServicesAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [svc] = await db.select().from(servicesOfferingsTable)
    .where(eq(servicesOfferingsTable.id, id)).limit(1);
  if (!svc) { res.status(404).json({ error: "Offering not found" }); return; }
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, svc.businessId)).limit(1);
  if (!biz || !canViewUnpublishedServicesBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Offering not found" }); return;
  }
  if (!canViewServicesOfferingItem(svc, req.userId, req.user, biz.ownerId)) {
    res.status(404).json({ error: "Offering not found" }); return;
  }
  const assignments = await db.select().from(servicesOfferingAssignmentsTable)
    .where(eq(servicesOfferingAssignmentsTable.offeringId, id));
  let staffMembers: Array<ReturnType<typeof shapePublicStaff>> = [];
  if (assignments.length) {
    const pros = await db.select().from(servicesStaffTable).where(and(
      inArray(servicesStaffTable.id, assignments.map((a) => a.staffId)),
      eq(servicesStaffTable.isActive, true),
    ));
    staffMembers = pros.map(shapePublicStaff);
  }
  const isOwner = Number(req.userId) === Number(biz.ownerId);
  if (!isOwner && !isStaff(req.user) && svc.serviceLocation !== "remote" &&
      !allowsLocalCountry(biz.country, req.user?.country || req.query.country)) {
    res.status(404).json({ error: "Service not found" }); return;
  }
  const offering = { ...shapePublicOffering(svc), isOwner };
  res.json({
    offering,
    service: offering,
    business: shapePublicBusiness(biz),
    staff: staffMembers,
    professionals: staffMembers,
  });
});

router.get("/services/services/:id", requireServicesAccess, async (req, res): Promise<void> => {
  // Alias of /services/offerings/:id for legacy web/mobile clients.
  const id = Number(req.params.id);
  const [svc] = await db.select().from(servicesOfferingsTable)
    .where(eq(servicesOfferingsTable.id, id)).limit(1);
  if (!svc) { res.status(404).json({ error: "Service not found" }); return; }
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, svc.businessId)).limit(1);
  if (!biz || !canViewUnpublishedServicesBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Service not found" }); return;
  }
  if (!canViewServicesOfferingItem(svc, req.userId, req.user, biz.ownerId)) {
    res.status(404).json({ error: "Service not found" }); return;
  }
  const assignments = await db.select().from(servicesOfferingAssignmentsTable)
    .where(eq(servicesOfferingAssignmentsTable.offeringId, id));
  let staffMembers: Array<ReturnType<typeof shapePublicStaff>> = [];
  if (assignments.length) {
    const pros = await db.select().from(servicesStaffTable).where(and(
      inArray(servicesStaffTable.id, assignments.map((a) => a.staffId)),
      eq(servicesStaffTable.isActive, true),
    ));
    staffMembers = pros.map(shapePublicStaff);
  }
  const isOwner = Number(req.userId) === Number(biz.ownerId);
  if (!isOwner && !isStaff(req.user) && svc.serviceLocation !== "remote" &&
      !allowsLocalCountry(biz.country, req.user?.country || req.query.country)) {
    res.status(404).json({ error: "Service not found" }); return;
  }
  const offering = { ...shapePublicOffering(svc), isOwner };
  res.json({
    offering,
    service: offering,
    business: shapePublicBusiness(biz),
    staff: staffMembers,
    professionals: staffMembers,
  });
});

router.get("/services/availability", requireServicesAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.query.businessId);
  const offeringId = Number(req.query.offeringId ?? req.query.serviceId);
  const staffRaw = req.query.staffId ?? req.query.professionalId;
  const staffId = staffRaw != null && staffRaw !== ""
    ? Number(staffRaw)
    : null;
  const date = String(req.query.date || "").trim();
  const serviceLocation = String(req.query.serviceLocation || "").trim() || undefined;

  if (!Number.isFinite(businessId) || !Number.isFinite(offeringId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "businessId, offeringId, and date (YYYY-MM-DD) are required" });
    return;
  }

  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!biz || !isPubliclyVisibleModulePublication({ status: biz.status }) || biz.catalogOnly) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (biz.vacationMode || biz.temporarilyClosed) {
    res.json({ slots: [], date, timezone: biz.timezone, reason: "closed" });
    return;
  }

  const [service] = await db.select().from(servicesOfferingsTable).where(and(
    eq(servicesOfferingsTable.id, offeringId),
    eq(servicesOfferingsTable.businessId, businessId),
    eq(servicesOfferingsTable.status, "active"),
    eq(servicesOfferingsTable.reviewStatus, "approved"),
  )).limit(1);
  if (!service) { res.status(404).json({ error: "Service not found" }); return; }

  if (serviceLocation) {
    const mode = service.serviceLocation;
    if (mode !== "both" && mode !== serviceLocation) {
      res.status(400).json({ error: "Service is not offered at that location" }); return;
    }
  }

  const travelMinutes = (serviceLocation === "at_customer" || service.serviceLocation === "at_customer")
    ? Math.max(0, Number(req.query.travelMinutes) || 15)
    : 0;

  const dayStart = new Date(`${date}T00:00:00.000Z`);
  const dayEnd = new Date(`${date}T23:59:59.999Z`);

  const candidatePros: Array<number | null> = [];
  if (staffId != null && Number.isFinite(staffId)) {
    candidatePros.push(staffId);
  } else {
    const assignments = await db.select().from(servicesOfferingAssignmentsTable)
      .where(eq(servicesOfferingAssignmentsTable.offeringId, offeringId));
    if (assignments.length) {
      const pros = await db.select().from(servicesStaffTable).where(and(
        inArray(servicesStaffTable.id, assignments.map((a) => a.staffId)),
        eq(servicesStaffTable.isActive, true),
      ));
      for (const p of pros) candidatePros.push(p.id);
    } else {
      candidatePros.push(null);
    }
  }

  const byPro: Array<{ staffId: number | null; slots: string[] }> = [];
  for (const proId of candidatePros) {
    const hours = await loadHoursForSlot(businessId, proId);
    const existing = await loadBlockingIntervals(businessId, proId, dayStart, dayEnd);
    const exceptions = await loadExceptions(businessId, proId, dayStart, dayEnd);
    const slots = generateDaySlots({
      dayYmd: date,
      timeZone: biz.timezone,
      hours,
      durationMinutes: service.durationMinutes,
      prepMinutes: service.prepMinutes,
      cleanupMinutes: service.cleanupMinutes,
      travelMinutes,
      leadMinutes: biz.bookingLeadMinutes,
      existing,
      exceptions,
    });
    byPro.push({ staffId: proId, slots });
  }

  const allSlots = [...new Set(byPro.flatMap((p) => p.slots))].sort();
  const byProfessional = byPro.map((p) => ({
    staffId: p.staffId,
    professionalId: p.staffId,
    slots: p.slots,
  }));
  res.json({
    date,
    timezone: biz.timezone,
    slots: allSlots,
    byStaff: byProfessional,
    byProfessional,
    service: shapePublicOffering(service),
  });
});

const SERVICES_SOFT_HOLD_TTL_MS = 10 * 60_000;

/**
 * Temporary soft-hold on a slot (quote→booking / checkout hold path).
 * Uses services_booking_reservations with expiry; availability + booking create already honor unexpired rows.
 */
router.post("/services/reservations", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const businessId = Number(body.businessId);
  const offeringId = Number(body.offeringId ?? body.serviceId);
  const staffRaw = body.staffId ?? body.professionalId;
  const staffId = staffRaw != null && staffRaw !== "" ? Number(staffRaw) : null;
  const startsAt = new Date(String(body.startsAt || ""));
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : null;

  if (!Number.isFinite(businessId) || !Number.isFinite(offeringId) || Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "businessId, offeringId, and startsAt are required" });
    return;
  }

  if (idempotencyKey) {
    const [existing] = await db.select().from(servicesBookingReservationsTable)
      .where(eq(servicesBookingReservationsTable.idempotencyKey, idempotencyKey)).limit(1);
    if (existing && existing.expiresAt > new Date()) {
      res.json({
        reservation: {
          id: existing.id,
          businessId: existing.businessId,
          offeringId: existing.offeringId,
          staffId: existing.staffId,
          startsAt: existing.startsAt.toISOString(),
          endsAt: existing.endsAt.toISOString(),
          expiresAt: existing.expiresAt.toISOString(),
        },
        deduped: true,
      });
      return;
    }
  }

  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!biz || !isPubliclyVisibleModulePublication({ status: biz.status }) || biz.catalogOnly) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (biz.vacationMode || biz.temporarilyClosed) {
    res.status(409).json({ error: "Business is not accepting bookings right now" }); return;
  }

  const [service] = await db.select().from(servicesOfferingsTable).where(and(
    eq(servicesOfferingsTable.id, offeringId),
    eq(servicesOfferingsTable.businessId, businessId),
    eq(servicesOfferingsTable.status, "active"),
    eq(servicesOfferingsTable.reviewStatus, "approved"),
  )).limit(1);
  if (!service) { res.status(404).json({ error: "Service not found" }); return; }

  if (staffId != null) {
    const [pro] = await db.select().from(servicesStaffTable).where(and(
      eq(servicesStaffTable.id, staffId),
      eq(servicesStaffTable.businessId, businessId),
      eq(servicesStaffTable.isActive, true),
    )).limit(1);
    if (!pro) { res.status(404).json({ error: "Staff not found" }); return; }
  }

  const travelMinutes = Number(body.travelMinutes) > 0 ? Math.floor(Number(body.travelMinutes)) : 0;
  const totalBlock = service.durationMinutes + service.prepMinutes + service.cleanupMinutes + travelMinutes;
  const endsAt = new Date(startsAt.getTime() + totalBlock * 60_000);
  const expiresAt = new Date(Date.now() + SERVICES_SOFT_HOLD_TTL_MS);
  const now = new Date();

  // Conflict against confirmed/requested bookings and other unexpired soft-holds.
  if (staffId != null) {
    const blocking = [...SERVICES_BLOCKING_BOOKING_STATUSES];
    const bookingConflicts = await db.select({ id: servicesBookingsTable.id })
      .from(servicesBookingsTable).where(and(
        eq(servicesBookingsTable.businessId, businessId),
        eq(servicesBookingsTable.staffId, staffId),
        inArray(servicesBookingsTable.status, blocking),
        sql`${servicesBookingsTable.startsAt} < ${endsAt}`,
        sql`${servicesBookingsTable.endsAt} > ${startsAt}`,
      )).limit(1);
    if (bookingConflicts.length) {
      res.status(409).json({ error: "That time slot is no longer available", code: "SLOT_TAKEN" });
      return;
    }
    const resConflicts = await db.select({ id: servicesBookingReservationsTable.id })
      .from(servicesBookingReservationsTable).where(and(
        eq(servicesBookingReservationsTable.businessId, businessId),
        eq(servicesBookingReservationsTable.staffId, staffId),
        gte(servicesBookingReservationsTable.expiresAt, now),
        sql`${servicesBookingReservationsTable.startsAt} < ${endsAt}`,
        sql`${servicesBookingReservationsTable.endsAt} > ${startsAt}`,
      )).limit(1);
    if (resConflicts.length) {
      res.status(409).json({ error: "That time slot is temporarily held", code: "SLOT_HELD" });
      return;
    }
  }

  try {
    const [created] = await db.insert(servicesBookingReservationsTable).values({
      businessId,
      staffId,
      offeringId,
      customerId: req.userId!,
      startsAt,
      endsAt,
      expiresAt,
      idempotencyKey,
    }).returning();

    res.status(201).json({
      reservation: {
        id: created.id,
        businessId: created.businessId,
        offeringId: created.offeringId,
        staffId: created.staffId,
        startsAt: created.startsAt.toISOString(),
        endsAt: created.endsAt.toISOString(),
        expiresAt: created.expiresAt.toISOString(),
      },
      ttlSeconds: Math.round(SERVICES_SOFT_HOLD_TTL_MS / 1000),
    });
  } catch (err: any) {
    if (idempotencyKey && String(err?.message || err).toLowerCase().includes("unique")) {
      const [existing] = await db.select().from(servicesBookingReservationsTable)
        .where(eq(servicesBookingReservationsTable.idempotencyKey, idempotencyKey)).limit(1);
      if (existing) {
        res.json({
          reservation: {
            id: existing.id,
            businessId: existing.businessId,
            offeringId: existing.offeringId,
            staffId: existing.staffId,
            startsAt: existing.startsAt.toISOString(),
            endsAt: existing.endsAt.toISOString(),
            expiresAt: existing.expiresAt.toISOString(),
          },
          deduped: true,
        });
        return;
      }
    }
    throw err;
  }
});

router.delete("/services/reservations/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [row] = await db.select().from(servicesBookingReservationsTable)
    .where(eq(servicesBookingReservationsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  if (row.customerId !== req.userId && !isStaff(req.user)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  await db.delete(servicesBookingReservationsTable)
    .where(eq(servicesBookingReservationsTable.id, id));
  res.json({ ok: true });
});

/** Customer services inbox — redacts clear PIN digits after first delivery. */
router.get("/services/my-notifications", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(servicesNotificationsTable)
    .where(eq(servicesNotificationsTable.userId, req.userId!))
    .orderBy(desc(servicesNotificationsTable.createdAt))
    .limit(100);

  const payload = rows.map((r) => ({
    id: r.id,
    businessId: r.businessId,
    bookingId: r.bookingId,
    quoteId: r.quoteId,
    type: r.type,
    title: r.title,
    body: r.body,
    href: r.href,
    isRead: r.isRead,
    createdAt: r.createdAt.toISOString(),
  }));

  // First delivery of clear PINs to the customer, then scrub persisted digits.
  const redactIds = new Set<number>();
  for (const row of rows) {
    if (row.type === "booking_pins" && containsClearServicesPinDigits(row.body) && row.bookingId != null) {
      redactIds.add(row.bookingId);
    }
  }
  for (const bookingId of redactIds) {
    await redactPersistedServicesPinNotifications(bookingId);
  }

  res.json({ notifications: payload });
});

/* ─── ONBOARDING ─────────────────────────────────────────────────────────── */

router.post("/services/businesses", requireServicesAuthAccess, requireNotRestricted, requireSellerModule, async (req, res): Promise<void> => {
  if (!canCreateServicesCatalog(req.user)) {
    res.status(403).json({ error: "Not allowed to create services businesses" }); return;
  }
  const body = req.body ?? {};
  const name = String(body.name || "").trim().slice(0, 120);
  const country = canonicalizeMarketplaceCountry(body.country) || "";
  const serviceDomain = normalizeServicesDomain(body.serviceDomain || body.domain || "local");
  const city = String(body.city || "").trim();
  const businessType = normalizeBusinessType(String(body.businessType || "independent_professional"));
  if (name.length < 2 || !country) {
    res.status(400).json({ error: "Name and country are required" }); return;
  }
  if (servicesRequiresCity(serviceDomain) && !city) {
    res.status(400).json({
      error: "City is required for local and hybrid (local + digital) providers",
      code: "CITY_REQUIRED_FOR_LOCAL",
      serviceDomain,
    });
    return;
  }
  if (businessType === "__forbidden_beauty__") {
    res.status(400).json({
      error: "Beauty business types belong to Séduire Beauty, not Flexa Services",
      code: "BEAUTY_TYPE_FORBIDDEN",
    });
    return;
  }
  if (!ALLOWED_BUSINESS_TYPES.has(businessType)) {
    res.status(400).json({
      error: "Invalid business type",
      allowed: [...ALLOWED_BUSINESS_TYPES],
    });
    return;
  }
  const categorySlugCheck = Array.isArray(body.categorySlugs)
    ? validateOfficialCategorySlugs(body.categorySlugs.map(String))
    : { ok: false as const, error: "At least one official category is required", unknown: [] as string[] };
  if (!categorySlugCheck.ok) {
    res.status(400).json({
      error: categorySlugCheck.error,
      code: "INVALID_CATEGORY",
      unknown: "unknown" in categorySlugCheck ? categorySlugCheck.unknown : [],
    });
    return;
  }
  // Reject free-text / invented category names — only official catalog slugs.
  const primaryProviderSlug = categorySlugCheck.slugs[0];
  const providerAttrsRaw =
    (body.categoryAttributes && typeof body.categoryAttributes === "object" && !Array.isArray(body.categoryAttributes))
      ? body.categoryAttributes as Record<string, unknown>
      : (body.providerAttributes && typeof body.providerAttributes === "object" && !Array.isArray(body.providerAttributes))
        ? body.providerAttributes as Record<string, unknown>
        : {};
  let providerCategoryAttributes: Record<string, unknown> = {};
  let providerFormSchemaVersion = SERVICES_FORM_SCHEMA_VERSION;
  if (Object.keys(providerAttrsRaw).length > 0 || body.requireCategoryForm === true) {
    const validated = validateCategoryFormPayload({
      categorySlug: primaryProviderSlug,
      purpose: "provider",
      attributes: providerAttrsRaw,
      allowedCurrencies: allowedCurrenciesForCountry(country),
    });
    if (!validated.ok) {
      res.status(400).json({
        error: "Invalid provider category form",
        code: "CATEGORY_FORM_INVALID",
        details: validated.errors,
      });
      return;
    }
    providerCategoryAttributes = validated.attributes;
    providerFormSchemaVersion = validated.schemaVersion;
  }
  const phone = body.phone != null ? String(body.phone).trim().slice(0, 40) : "";
  if (phone && !isValidBusinessPhone(phone)) {
    res.status(400).json({ error: "Invalid business phone number" }); return;
  }
  const whatsappRaw = body.whatsapp != null ? String(body.whatsapp).trim() : "";
  if (whatsappRaw && !isValidBusinessPhone(whatsappRaw)) {
    res.status(400).json({ error: "Invalid WhatsApp number" }); return;
  }

  const baseSlug = slugify(name);
  let slug = baseSlug;
  for (let i = 0; i < 5; i++) {
    const [clash] = await db.select({ id: servicesBusinessesTable.id })
      .from(servicesBusinessesTable).where(eq(servicesBusinessesTable.slug, slug)).limit(1);
    if (!clash) break;
    slug = `${baseSlug}-${Math.floor(Math.random() * 9000 + 1000)}`;
  }

  // DIGITAL: no physical address / GPS required. LOCAL/BOTH: keep location fields.
  const streetAddress =
    serviceDomain === "digital"
      ? String(body.streetAddress || "").trim()
      : String(body.streetAddress || "").trim();
  const lat =
    serviceDomain === "digital"
      ? body.latitude != null && body.latitude !== ""
        ? Number(body.latitude)
        : null
      : body.latitude != null
        ? Number(body.latitude)
        : null;
  const lng =
    serviceDomain === "digital"
      ? body.longitude != null && body.longitude !== ""
        ? Number(body.longitude)
        : null
      : body.longitude != null
        ? Number(body.longitude)
        : null;

  const [created] = await db.insert(servicesBusinessesTable).values({
    ownerId: req.userId!,
    businessType,
    serviceDomain,
    name,
    slug,
    description: String(body.description || "").trim().slice(0, 4000),
    logoUrl: body.logoUrl ? String(body.logoUrl) : null,
    coverUrl: body.coverUrl ? String(body.coverUrl) : null,
    phone: phone ? normalizeDialablePhone(phone).slice(0, 40) : null,
    email: body.email ? String(body.email).trim().slice(0, 160) : null,
    whatsapp: whatsappRaw ? normalizeDialablePhone(whatsappRaw).slice(0, 40) : null,
    country,
    region: body.region ? String(body.region).trim() : null,
    city: city || (serviceDomain === "digital" ? "" : city),
    commune: body.commune ? String(body.commune).trim() : null,
    streetAddress,
    postalCode: body.postalCode ? String(body.postalCode) : null,
    latitude: lat != null && Number.isFinite(lat) ? lat : null,
    longitude: lng != null && Number.isFinite(lng) ? lng : null,
    timezone: String(body.timezone || "America/Port-au-Prince"),
    privateResidentialAddress: body.privateResidentialAddress
      ? String(body.privateResidentialAddress).slice(0, 500)
      : null,
    publicAddress: body.publicAddress ? String(body.publicAddress).slice(0, 500) : null,
    showPublicAddress: body.showPublicAddress !== false,
    serviceLocationMode: String(body.serviceLocationMode || "at_customer"),
    homeServiceAvailable: body.homeServiceAvailable !== false,
    serviceRadiusKm: body.serviceRadiusKm != null ? Number(body.serviceRadiusKm) : SERVICES_DEFAULT_RADIUS_KM,
    travelFeeMinor: body.travelFeeMinor != null ? Math.max(0, Math.floor(Number(body.travelFeeMinor))) : 0,
    currency: String(body.currency || "USD").toUpperCase().slice(0, 3),
    licenseNumber: body.licenseNumber ? String(body.licenseNumber).trim().slice(0, 120) : null,
    licenseAuthority: body.licenseAuthority ? String(body.licenseAuthority).trim().slice(0, 200) : null,
    catalogOnly: !!body.catalogOnly,
    advertisingEnabled: !!body.advertisingEnabled,
    status: "draft",
    onboardingStep: Number(body.onboardingStep) || 1,
    termsAcceptedAt: body.termsAccepted === true ? new Date() : null,
    categoryAttributes: providerCategoryAttributes,
    formSchemaVersion: providerFormSchemaVersion,
  }).returning();

  const defaultHours = Array.from({ length: 7 }, (_, weekday) => ({
    businessId: created.id,
    staffId: null as number | null,
    weekday,
    isClosed: weekday === 0,
    openTime: "09:00",
    closeTime: "18:00",
    breakStart: null as string | null,
    breakEnd: null as string | null,
  }));
  await db.insert(servicesWorkingHoursTable).values(defaultHours);

  // Owner as default staff
  await db.insert(servicesStaffTable).values({
    businessId: created.id,
    userId: req.userId!,
    fullName: String(body.ownerName || req.user?.name || name).slice(0, 120),
    role: "owner",
    inviteStatus: "active",
    isActive: true,
  });

  // Reuse any prior verified identity across Flexa modules (e.g. restaurant).
  const priorServicesIdentity = await userHasVerifiedIdentity(req.userId!);
  let businessRow = created;
  if (priorServicesIdentity.ok) {
    const [updated] = await db.update(servicesBusinessesTable).set({
      identityStatus: "verified",
      identityRejectionReason: null,
      updatedAt: new Date(),
    }).where(eq(servicesBusinessesTable.id, created.id)).returning();
    if (updated) businessRow = updated;
  }

  // Link one or more primary marketplace categories (max 12).
  let categoryIds = Array.isArray(body.categoryIds)
    ? body.categoryIds.map(Number).filter(Number.isFinite).slice(0, 12)
    : [];
  if (!categoryIds.length && Array.isArray(body.categorySlugs)) {
    await ensureDefaultCategories();
    const slugs = categorySlugCheck.ok ? categorySlugCheck.slugs : [];
    if (slugs.length) {
      const rows = await db.select({ id: servicesCategoriesTable.id, slug: servicesCategoriesTable.slug })
        .from(servicesCategoriesTable)
        .where(inArray(servicesCategoriesTable.slug, slugs));
      if (rows.length !== slugs.length) {
        res.status(400).json({ error: "One or more categories could not be resolved", code: "CATEGORY_RESOLVE_FAILED" });
        return;
      }
      categoryIds = rows.map((r) => r.id);
    }
  }
  if (categoryIds.length) {
    await db.insert(servicesBusinessCategoriesTable).values(
      categoryIds.map((categoryId: number) => ({ businessId: created.id, categoryId })),
    );
  }

  await writeAudit({
    actorId: req.userId!,
    businessId: created.id,
    action: "business_created",
    entityType: "business",
    entityId: created.id,
  });

  res.status(201).json({
    business: shapeOwnerBusiness(businessRow),
    priorIdentityReused: priorServicesIdentity.ok,
    priorIdentitySource: priorServicesIdentity.source,
  });
});

router.get("/services/my-businesses", requireServicesAuthAccess, async (req, res): Promise<void> => {
  // Existing drafts (e.g. Nova Code) reuse restaurant / any prior Flexa identity
  // so owners can continue without a second IDV pass.
  const prior = await userHasVerifiedIdentity(req.userId!);
  if (prior.ok) {
    await db
      .update(servicesBusinessesTable)
      .set({
        identityStatus: "verified",
        identityRejectionReason: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(servicesBusinessesTable.ownerId, req.userId!),
          sql`lower(coalesce(${servicesBusinessesTable.identityStatus}, '')) <> 'verified'`,
        ),
      );
  }

  const rows = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.ownerId, req.userId!))
    .orderBy(desc(servicesBusinessesTable.updatedAt));
  res.json({
    businesses: rows.map(shapeOwnerBusiness),
    priorIdentity: { ok: prior.ok, source: prior.source },
  });
});

router.get("/services/my-businesses/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const access = await canAccessServicesCenter(req.userId!, id, req.user);
  if (!access.ok || !access.business) { res.status(404).json({ error: "Not found" }); return; }
  const biz = access.business;
  const [categories, hours, offerings, staffMembers, portfolio] = await Promise.all([
    db.select({ id: servicesCategoriesTable.id, slug: servicesCategoriesTable.slug,
      nameEn: servicesCategoriesTable.nameEn, kind: servicesCategoriesTable.kind })
      .from(servicesBusinessCategoriesTable)
      .innerJoin(servicesCategoriesTable, eq(servicesCategoriesTable.id, servicesBusinessCategoriesTable.categoryId))
      .where(and(eq(servicesBusinessCategoriesTable.businessId, id), eq(servicesCategoriesTable.isActive, true)))
      .orderBy(asc(servicesCategoriesTable.nameEn)),
    db.select().from(servicesWorkingHoursTable).where(eq(servicesWorkingHoursTable.businessId, id)),
    db.select().from(servicesOfferingsTable).where(eq(servicesOfferingsTable.businessId, id))
      .orderBy(asc(servicesOfferingsTable.sortOrder)),
    db.select().from(servicesStaffTable).where(eq(servicesStaffTable.businessId, id)),
    db.select().from(servicesPortfolioItemsTable).where(eq(servicesPortfolioItemsTable.businessId, id))
      .orderBy(desc(servicesPortfolioItemsTable.createdAt)),
  ]);
  const shapedOfferings = offerings.filter(s=>!["deleted","archived"].includes(s.status)).map(shapePublicOffering);
  const shapedStaff = staffMembers.map(shapePublicStaff);
  res.json({
    business: { ...shapeOwnerBusiness(biz), categories, isOwner:Number(req.userId)===Number(biz.ownerId) },
    hours,
    offerings: shapedOfferings,
    services: shapedOfferings,
    staff: shapedStaff,
    professionals: shapedStaff,
    portfolio,
  });
});

router.patch("/services/my-businesses/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const existing = await loadOwnerBusiness(req.userId!, id);
  if (!existing && !isStaff(req.user)) { res.status(404).json({ error: "Not found" }); return; }
  const row = existing ?? (await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, id)).limit(1))[0];
  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof servicesBusinessesTable.$inferInsert> = { updatedAt: new Date() };

  for (const key of [
    "name", "description", "logoUrl", "coverUrl", "region", "city", "commune", "streetAddress",
    "postalCode", "timezone", "privateResidentialAddress", "publicAddress", "email",
    "serviceLocationMode", "currency", "licenseNumber", "licenseAuthority",
  ] as const) {
    if (body[key] != null) (patch as any)[key] = String(body[key]);
  }
  if (Object.prototype.hasOwnProperty.call(body, "phone")) {
    const phone = body.phone == null ? "" : String(body.phone).trim();
    if (phone && !isValidBusinessPhone(phone)) {
      res.status(400).json({ error: "Invalid business phone number" }); return;
    }
    patch.phone = phone ? normalizeDialablePhone(phone).slice(0, 40) : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "whatsapp")) {
    const wa = body.whatsapp == null ? "" : String(body.whatsapp).trim();
    if (wa && !isValidBusinessPhone(wa)) {
      res.status(400).json({ error: "Invalid WhatsApp number" }); return;
    }
    patch.whatsapp = wa ? normalizeDialablePhone(wa).slice(0, 40) : null;
  }
  if (typeof body.showPublicAddress === "boolean") patch.showPublicAddress = body.showPublicAddress;
  if (typeof body.homeServiceAvailable === "boolean") patch.homeServiceAvailable = body.homeServiceAvailable;
  if (typeof body.vacationMode === "boolean") patch.vacationMode = body.vacationMode;
  if (typeof body.temporarilyClosed === "boolean") patch.temporarilyClosed = body.temporarilyClosed;
  if (body.serviceRadiusKm != null) patch.serviceRadiusKm = Number(body.serviceRadiusKm);
  if (body.catalogOnly != null) patch.catalogOnly = !!body.catalogOnly;
  if (body.advertisingEnabled != null) patch.advertisingEnabled = !!body.advertisingEnabled;
  if (body.licenseVerified != null && isStaff(req.user)) patch.licenseVerified = !!body.licenseVerified;
  if (body.travelFeeMinor != null) patch.travelFeeMinor = Math.max(0, Math.floor(Number(body.travelFeeMinor)));
  if (body.bookingLeadMinutes != null) patch.bookingLeadMinutes = Math.max(0, Math.floor(Number(body.bookingLeadMinutes)));
  if (body.latitude != null) patch.latitude = Number(body.latitude);
  if (body.longitude != null) patch.longitude = Number(body.longitude);
  if (body.onboardingStep != null) patch.onboardingStep = Math.max(1, Math.floor(Number(body.onboardingStep)));
  if (body.businessType != null) {
    const bt = normalizeBusinessType(String(body.businessType));
    if (bt === "__forbidden_beauty__") {
      res.status(400).json({
        error: "Beauty business types belong to Séduire Beauty, not Flexa Services",
        code: "BEAUTY_TYPE_FORBIDDEN",
      });
      return;
    }
    if (!ALLOWED_BUSINESS_TYPES.has(bt)) {
      res.status(400).json({ error: "Invalid business type" }); return;
    }
    patch.businessType = bt;
  }
  if (body.termsAccepted === true && !row.termsAcceptedAt) {
    patch.termsAcceptedAt = new Date();
  }

  if (body.submit === true) {
    const domain = normalizeServicesDomain(
      (patch as { serviceDomain?: string }).serviceDomain
        ?? (row as { serviceDomain?: string | null }).serviceDomain
        ?? "local",
    );
    const needsCity = servicesRequiresCity(domain);
    if (
      !row.name
      || String(row.name).trim().length < 2
      || !row.country
      || (needsCity && !row.city)
    ) {
      res.status(400).json({ error: "Incomplete business profile" }); return;
    }
    // Restaurant / prior Flexa identity unlocks submit without a second IDV.
    if (String(row.identityStatus || "") !== "verified") {
      const prior = await userHasVerifiedIdentity(req.userId!);
      if (prior.ok) {
        patch.identityStatus = "verified";
        patch.identityRejectionReason = null;
      }
    }
    const effectivePhone = Object.prototype.hasOwnProperty.call(patch, "phone")
      ? (patch.phone as string | null)
      : row.phone;
    if (!isValidBusinessPhone(effectivePhone)) {
      res.status(400).json({ error: "A valid business phone is required before submission" }); return;
    }
    Object.assign(patch, startModuleReviewClock());
  }

  const [updated] = await db.update(servicesBusinessesTable).set(patch)
    .where(eq(servicesBusinessesTable.id, id)).returning();

  let patchCategoryIds: number[] | null = null;
  if (Array.isArray(body.categoryIds)) {
    patchCategoryIds = body.categoryIds.map(Number).filter(Number.isFinite).slice(0, 12);
  } else if (Array.isArray(body.categorySlugs)) {
    await ensureDefaultCategories();
    const slugs = body.categorySlugs.map(String).filter(Boolean).slice(0, 12);
    if (slugs.length) {
      const rows = await db.select({ id: servicesCategoriesTable.id })
        .from(servicesCategoriesTable)
        .where(inArray(servicesCategoriesTable.slug, slugs));
      patchCategoryIds = rows.map((r) => r.id);
    } else {
      patchCategoryIds = [];
    }
  }
  if (patchCategoryIds) {
    await db.delete(servicesBusinessCategoriesTable)
      .where(eq(servicesBusinessCategoriesTable.businessId, id));
    const ids = patchCategoryIds;
    if (ids.length) {
      await db.insert(servicesBusinessCategoriesTable).values(
        ids.map((categoryId: number) => ({ businessId: id, categoryId })),
      );
    }
  }

  await writeAudit({
    actorId: req.userId!,
    businessId: id,
    action: body.submit === true ? "business_submitted" : "business_updated",
    entityType: "business",
    entityId: id,
  });

  res.json({ business: shapeOwnerBusiness(updated) });
});

router.put("/services/my-businesses/:id/hours", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business && !isStaff(req.user)) { res.status(404).json({ error: "Not found" }); return; }
  if (!business) {
    const [row] = await db.select().from(servicesBusinessesTable)
      .where(eq(servicesBusinessesTable.id, id)).limit(1);
    if (!row) { res.status(404).json({ error: "Not found" }); return; }
  }

  const hours = Array.isArray(req.body?.hours) ? req.body.hours : [];
  const staffId = req.body?.staffId != null ? Number(req.body.staffId) : null;

  if (staffId != null) {
    await db.delete(servicesWorkingHoursTable).where(and(
      eq(servicesWorkingHoursTable.businessId, id),
      eq(servicesWorkingHoursTable.staffId, staffId),
    ));
  } else {
    await db.delete(servicesWorkingHoursTable).where(and(
      eq(servicesWorkingHoursTable.businessId, id),
      isNull(servicesWorkingHoursTable.staffId),
    ));
  }

  const rows = hours.slice(0, 7).map((h: any) => ({
    businessId: id,
    staffId,
    weekday: Number(h.weekday),
    isClosed: !!h.isClosed,
    openTime: h.openTime ? String(h.openTime) : null,
    closeTime: h.closeTime ? String(h.closeTime) : null,
    breakStart: h.breakStart ? String(h.breakStart) : null,
    breakEnd: h.breakEnd ? String(h.breakEnd) : null,
  })).filter((h: { weekday: number }) => h.weekday >= 0 && h.weekday <= 6);

  if (rows.length) await db.insert(servicesWorkingHoursTable).values(rows);
  const saved = await db.select().from(servicesWorkingHoursTable)
    .where(eq(servicesWorkingHoursTable.businessId, id));
  res.json({ hours: saved });
});

function isValidPublicImageUrl(raw: unknown): boolean {
  const u = String(raw || "").trim();
  if (!u) return false;
  if (!/^https?:\/\//i.test(u)) return false;
  if (/^(data:|blob:|file:)/i.test(u)) return false;
  return true;
}

router.post("/services/my-businesses/:id/offerings", requireServicesAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const name = String(body.name || "").trim().slice(0, 160);
  const offeringCategorySlug = resolveOfficialCategorySlug(body.categorySlug)
    || resolveOfficialCategorySlug(body.primaryCategorySlug);
  if (body.categorySlug != null && body.categorySlug !== "" && !offeringCategorySlug) {
    res.status(400).json({ error: "Unknown category", code: "UNKNOWN_CATEGORY" }); return;
  }
  let offeringAttributes: Record<string, unknown> = {};
  let offeringSchemaVersion = SERVICES_FORM_SCHEMA_VERSION;
  const attrsRaw = (body.categoryAttributes && typeof body.categoryAttributes === "object" && !Array.isArray(body.categoryAttributes))
    ? body.categoryAttributes as Record<string, unknown>
    : {};
  if (offeringCategorySlug && (Object.keys(attrsRaw).length > 0 || body.requireCategoryForm === true)) {
    const allowed = allowedCurrenciesForCountry(business.country);
    const validated = validateCategoryFormPayload({
      categorySlug: offeringCategorySlug,
      purpose: "publish",
      attributes: attrsRaw,
      allowedCurrencies: allowed,
    });
    if (!validated.ok) {
      res.status(400).json({ error: "Invalid service category form", code: "CATEGORY_FORM_INVALID", details: validated.errors });
      return;
    }
    offeringAttributes = validated.attributes;
    offeringSchemaVersion = validated.schemaVersion;
  }
  const mappedPriceType = body.pricingModel
    ? mapFormPricingModelToPriceType(String(body.pricingModel))
    : String(body.priceType || (offeringAttributes.pricingModel as string) || "fixed");
  let currencyCode = String(body.currency || offeringAttributes.currency || business.currency || "USD").toUpperCase().slice(0, 3);
  try {
    currencyCode = validateSellerCurrency(currencyCode, business.country, { fallbackToLocal: false });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Invalid currency", code: err?.code || "INVALID_CURRENCY" }); return;
  }
  const priceMinorFromAttrs = offeringAttributes.priceMinor != null
    ? Number(offeringAttributes.priceMinor)
    : offeringAttributes.packageBasicMinor != null
      ? Number(offeringAttributes.packageBasicMinor)
      : body.priceMinor != null ? Number(body.priceMinor) : 0;
  const pricing = normalizeOfferingPricing({
    priceType: mappedPriceType,
    priceMinor: priceMinorFromAttrs,
  });
  if (!pricing.ok) {
    res.status(400).json({ error: pricing.error }); return;
  }
  const delivery = normalizeOfferingDelivery(body.serviceLocation || "at_customer");
  if (!delivery.ok) {
    res.status(400).json({ error: delivery.error }); return;
  }
  const priceType = pricing.priceType;
  const priceMinor = pricing.priceMinor;
  if (!name) {
    res.status(400).json({ error: "name is required" }); return;
  }
  const status = String(body.status || "active");
  const imageUrl = body.imageUrl ? String(body.imageUrl).trim() : "";
  const gallery = serviceGallery(body.gallery ?? [], imageUrl);
  if (!gallery || !["active", "inactive", "draft"].includes(status) || (imageUrl && !isValidPublicImageUrl(imageUrl))) {
    res.status(400).json({error: "Invalid status or media"}); return;
  }
  if (status === "active" && !isValidPublicImageUrl(imageUrl)) {
    res.status(400).json({ error: "A valid service image is required before publishing" });
    return;
  }
  let resolvedCategoryId = body.categoryId != null ? Number(body.categoryId) : null;
  if (offeringCategorySlug) {
    await ensureDefaultCategories();
    const [catRow] = await db.select({ id: servicesCategoriesTable.id })
      .from(servicesCategoriesTable)
      .where(and(eq(servicesCategoriesTable.slug, offeringCategorySlug), eq(servicesCategoriesTable.isActive, true)))
      .limit(1);
    if (!catRow || (resolvedCategoryId != null && resolvedCategoryId !== catRow.id)) {
      res.status(400).json({ error: "Invalid or inactive category", code: "UNKNOWN_CATEGORY" }); return;
    }
    resolvedCategoryId = catRow.id;
  }
  const [created] = await db.insert(servicesOfferingsTable).values({
    businessId: id,
    categoryId: resolvedCategoryId != null && Number.isFinite(resolvedCategoryId) ? resolvedCategoryId : null,
    name: String(offeringAttributes.title || name).slice(0, 160),
    description: String(body.description || offeringAttributes.description || "").slice(0, 4000),
    imageUrl: imageUrl || null,
    gallery,
    priceType,
    priceMinor,
    currency: currencyCode,
    durationMinutes: Math.max(5, Math.floor(Number(body.durationMinutes) || 60)),
    prepMinutes: Math.max(0, Math.floor(Number(body.prepMinutes) || 0)),
    cleanupMinutes: Math.max(0, Math.floor(Number(body.cleanupMinutes) || 0)),
    serviceLocation: delivery.serviceLocation,
    travelFeeMinor: Math.max(0, Math.floor(Number(body.travelFeeMinor) || 0)),
    depositRequired: !!body.depositRequired,
    depositMinor: Math.max(0, Math.floor(Number(body.depositMinor) || 0)),
    depositType: String(body.depositType || "fixed"),
    preparationInstructions: String(body.preparationInstructions || ""),
    cancellationPolicy: String(body.cancellationPolicy || ""),
    status,
    sortOrder: Math.floor(Number(body.sortOrder) || 0),
    categorySlug: offeringCategorySlug,
    categoryAttributes: offeringAttributes,
    formSchemaVersion: offeringSchemaVersion,
    ...(status === "active" ? moduleItemReviewClockFields() : {}),
  }).returning();

  const assignIds = Array.isArray(body.staffIds)
    ? body.staffIds
    : Array.isArray(body.professionalIds)
      ? body.professionalIds
      : [];
  if (assignIds.length) {
    const proIds = assignIds.map(Number).filter(Number.isFinite);
    if (proIds.length) {
      await db.insert(servicesOfferingAssignmentsTable).values(
        proIds.map((staffId: number) => ({ offeringId: created.id, staffId })),
      );
    }
  }

  const shaped = shapePublicOffering(created);
  res.status(201).json({ offering: shaped, service: shaped });
});

router.patch("/services/my-businesses/:id/offerings/:offeringId", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const offeringId = Number(req.params.offeringId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const [svc] = await db.select().from(servicesOfferingsTable).where(and(
    eq(servicesOfferingsTable.id, offeringId),
    eq(servicesOfferingsTable.businessId, id),
  )).limit(1);
  if (!svc) { res.status(404).json({ error: "Service not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof servicesOfferingsTable.$inferInsert> = { updatedAt: new Date() };
  if (body.name != null) patch.name = String(body.name).slice(0, 160);
  if (body.description != null) patch.description = String(body.description).slice(0, 4000);
  if (body.imageUrl !== undefined) {
    const nextImage = body.imageUrl ? String(body.imageUrl).trim() : "";
    if (nextImage && !isValidPublicImageUrl(nextImage)) {
      res.status(400).json({ error: "Invalid service image URL" });
      return;
    }
    patch.imageUrl = nextImage || null;
  }
  if (body.priceType != null || body.priceMinor != null) {
    const pricing = normalizeOfferingPricing({
      priceType: body.priceType != null ? String(body.priceType) : svc.priceType,
      priceMinor: body.priceMinor != null ? Number(body.priceMinor) : svc.priceMinor,
    });
    if (!pricing.ok) {
      res.status(400).json({ error: pricing.error }); return;
    }
    patch.priceType = pricing.priceType;
    patch.priceMinor = pricing.priceMinor;
  }
  if (body.currency != null) patch.currency = String(body.currency).toUpperCase().slice(0, 3);
  if (body.durationMinutes != null) patch.durationMinutes = Math.max(5, Math.floor(Number(body.durationMinutes)));
  if (body.prepMinutes != null) patch.prepMinutes = Math.max(0, Math.floor(Number(body.prepMinutes)));
  if (body.cleanupMinutes != null) patch.cleanupMinutes = Math.max(0, Math.floor(Number(body.cleanupMinutes)));
  if (body.serviceLocation != null) {
    const delivery = normalizeOfferingDelivery(body.serviceLocation);
    if (!delivery.ok) {
      res.status(400).json({ error: delivery.error }); return;
    }
    patch.serviceLocation = delivery.serviceLocation;
  }
  if (body.travelFeeMinor != null) patch.travelFeeMinor = Math.max(0, Math.floor(Number(body.travelFeeMinor)));
  if (typeof body.depositRequired === "boolean") patch.depositRequired = body.depositRequired;
  if (body.depositMinor != null) patch.depositMinor = Math.max(0, Math.floor(Number(body.depositMinor)));
  if (body.depositType != null) patch.depositType = String(body.depositType);
  if (body.preparationInstructions != null) patch.preparationInstructions = String(body.preparationInstructions);
  if (body.cancellationPolicy != null) patch.cancellationPolicy = String(body.cancellationPolicy);
  if (body.status != null) patch.status = String(body.status);
  if (body.sortOrder != null) patch.sortOrder = Math.floor(Number(body.sortOrder));
  if (body.categoryId !== undefined && Number(body.categoryId)!==Number(svc.categoryId)) {
    res.status(400).json({error:"Category changes require a matching category form"}); return;
  }

  if (svc.status === "deleted" || svc.status === "archived") { res.status(404).json({error: "Service not found"}); return; }
  if (patch.status !== undefined && !["active","inactive","draft","deleted"].includes(patch.status)) {
    res.status(400).json({error:"Invalid service status"}); return;
  }
  if (body.gallery !== undefined) {
    const gallery = serviceGallery(body.gallery, patch.imageUrl === undefined ? svc.imageUrl : patch.imageUrl);
    if (!gallery) { res.status(400).json({error:"Invalid gallery"}); return; }
    patch.gallery = gallery;
  }
  if (body.categoryAttributes !== undefined && svc.categorySlug) {
    const result = validateCategoryFormPayload({
      categorySlug: svc.categorySlug, purpose:"publish", attributes:body.categoryAttributes,
      allowedCurrencies:allowedCurrenciesForCountry(business.country),
    });
    if (!result.ok) { res.status(400).json({error:"Invalid category fields", details:result.errors}); return; }
    patch.categoryAttributes = result.attributes;
    patch.formSchemaVersion = result.schemaVersion;
  }
  const nextStatus = patch.status ?? svc.status;
  const nextImage = patch.imageUrl !== undefined ? patch.imageUrl : svc.imageUrl;
  if (nextStatus === "active" && !isValidPublicImageUrl(nextImage)) {
    res.status(400).json({ error: "A valid service image is required before activating" });
    return;
  }
  if (nextStatus === "active" && (svc.status !== "active" || Object.keys(patch).some(k => !["updatedAt","status"].includes(k)))) {
    Object.assign(patch, moduleItemReviewClockFields());
  }

  const [updated] = await db.update(servicesOfferingsTable).set(patch)
    .where(and(eq(servicesOfferingsTable.id, offeringId), eq(servicesOfferingsTable.businessId,id),
      eq(servicesOfferingsTable.status,svc.status))).returning();
  if (!updated) { res.status(409).json({error:"Service status changed"}); return; }

  const assignIds = Array.isArray(body.staffIds)
    ? body.staffIds
    : Array.isArray(body.professionalIds)
      ? body.professionalIds
      : null;
  if (assignIds) {
    await db.delete(servicesOfferingAssignmentsTable)
      .where(eq(servicesOfferingAssignmentsTable.offeringId, offeringId));
    const proIds = assignIds.map(Number).filter(Number.isFinite);
    if (proIds.length) {
      await db.insert(servicesOfferingAssignmentsTable).values(
        proIds.map((staffId: number) => ({ offeringId, staffId })),
      );
    }
  }

  await writeAudit({actorId:req.userId,businessId:id,entityType:"services_offerings",entityId:offeringId,action:"service.update",meta:{before:svc.status,after:updated.status}});
  const shaped = shapePublicOffering(updated);
  res.json({ offering: shaped, service: shaped });
});

router.post("/services/my-businesses/:id/staff", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const fullName = String(body.fullName || "").trim().slice(0, 120);
  if (!fullName) { res.status(400).json({ error: "fullName is required" }); return; }

  const [created] = await db.insert(servicesStaffTable).values({
    businessId: id,
    userId: body.userId != null ? Number(body.userId) : null,
    fullName,
    photoUrl: body.photoUrl ? String(body.photoUrl) : null,
    biography: String(body.biography || "").slice(0, 4000),
    yearsExperience: Math.max(0, Math.floor(Number(body.yearsExperience) || 0)),
    specializations: Array.isArray(body.specializations)
      ? body.specializations.map(String).slice(0, 20)
      : [],
    certifications: Array.isArray(body.certifications)
      ? body.certifications.map(String).slice(0, 20)
      : [],
    role: String(body.role || "staff"),
    inviteStatus: body.userId ? "pending" : "active",
    inviteEmail: body.inviteEmail ? String(body.inviteEmail).slice(0, 160) : null,
    isActive: body.isActive !== false,
  }).returning();

  const shaped = shapePublicStaff(created);
  res.status(201).json({ staff: shaped, professional: shaped });
});

router.patch("/services/my-businesses/:id/staff/:staffId", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const proId = Number(req.params.staffId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const [pro] = await db.select().from(servicesStaffTable).where(and(
    eq(servicesStaffTable.id, proId),
    eq(servicesStaffTable.businessId, id),
  )).limit(1);
  if (!pro) { res.status(404).json({ error: "Staff not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof servicesStaffTable.$inferInsert> = { updatedAt: new Date() };
  if (body.fullName != null) patch.fullName = String(body.fullName).slice(0, 120);
  if (body.photoUrl !== undefined) patch.photoUrl = body.photoUrl ? String(body.photoUrl) : null;
  if (body.biography != null) patch.biography = String(body.biography).slice(0, 4000);
  if (body.yearsExperience != null) patch.yearsExperience = Math.max(0, Math.floor(Number(body.yearsExperience)));
  if (Array.isArray(body.specializations)) patch.specializations = body.specializations.map(String).slice(0, 20);
  if (Array.isArray(body.certifications)) patch.certifications = body.certifications.map(String).slice(0, 20);
  if (body.role != null) patch.role = String(body.role);
  if (typeof body.isActive === "boolean") patch.isActive = body.isActive;
  if (body.inviteStatus != null) patch.inviteStatus = String(body.inviteStatus);
  if (body.userId !== undefined) patch.userId = body.userId != null ? Number(body.userId) : null;

  const [updated] = await db.update(servicesStaffTable).set(patch)
    .where(eq(servicesStaffTable.id, proId)).returning();
  const shaped = shapePublicStaff(updated);
  res.json({ staff: shaped, professional: shaped });
});

/** Client aliases for offering/staff CRUD (web/mobile still call /services and /professionals). */
router.post("/services/my-businesses/:id/services", requireServicesAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  req.url = req.url.replace(/\/services(\?|$)/, "/offerings$1");
  // Delegate by manually invoking offerings create logic through a shared call is complex;
  // instead rewrite body and reuse by calling the offerings handler path via app — use inline proxy:
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const name = String(body.name || "").trim().slice(0, 160);
  const rawPriceMinor = body.priceMinor != null
    ? Number(body.priceMinor)
    : body.price != null
      ? Math.round(Number(body.price) * 100)
      : 0;
  const pricing = normalizeOfferingPricing({
    priceType: String(body.priceType || "fixed"),
    priceMinor: rawPriceMinor,
  });
  if (!pricing.ok) {
    res.status(400).json({ error: pricing.error }); return;
  }
  const delivery = normalizeOfferingDelivery(body.serviceLocation || "at_customer");
  if (!delivery.ok) {
    res.status(400).json({ error: delivery.error }); return;
  }
  if (!name) {
    res.status(400).json({ error: "name is required" }); return;
  }
  const status = String(body.status || "active");
  const imageUrl = body.imageUrl ? String(body.imageUrl).trim() : "";
  const gallery = serviceGallery(body.gallery ?? [], imageUrl);
  if (!gallery || !["active", "inactive", "draft"].includes(status) || (imageUrl && !isValidPublicImageUrl(imageUrl))) {
    res.status(400).json({error: "Invalid status or media"}); return;
  }
  if (status === "active" && !isValidPublicImageUrl(imageUrl)) {
    res.status(400).json({ error: "A valid service image is required before publishing" });
    return;
  }
  const [created] = await db.insert(servicesOfferingsTable).values({
    businessId: id,
    categoryId: body.categoryId != null ? Number(body.categoryId) : null,
    name,
    description: String(body.description || "").slice(0, 4000),
    imageUrl: imageUrl || null,
    gallery,
    priceType: pricing.priceType,
    priceMinor: pricing.priceMinor,
    currency: String(body.currency || business.currency || "USD").toUpperCase().slice(0, 3),
    durationMinutes: Math.max(5, Math.floor(Number(body.durationMinutes) || 60)),
    prepMinutes: Math.max(0, Math.floor(Number(body.prepMinutes) || 0)),
    cleanupMinutes: Math.max(0, Math.floor(Number(body.cleanupMinutes) || 0)),
    serviceLocation: delivery.serviceLocation,
    travelFeeMinor: Math.max(0, Math.floor(Number(body.travelFeeMinor) || 0)),
    depositRequired: !!body.depositRequired,
    depositMinor: Math.max(0, Math.floor(Number(body.depositMinor) || 0)),
    depositType: String(body.depositType || "fixed"),
    preparationInstructions: String(body.preparationInstructions || ""),
    cancellationPolicy: String(body.cancellationPolicy || ""),
    status,
    sortOrder: Math.floor(Number(body.sortOrder) || 0),
    ...(status === "active" ? moduleItemReviewClockFields() : {}),
  }).returning();
  const assignIds = Array.isArray(body.staffIds)
    ? body.staffIds
    : Array.isArray(body.professionalIds)
      ? body.professionalIds
      : [];
  if (assignIds.length) {
    const proIds = assignIds.map(Number).filter(Number.isFinite);
    if (proIds.length) {
      await db.insert(servicesOfferingAssignmentsTable).values(
        proIds.map((staffId: number) => ({ offeringId: created.id, staffId })),
      );
    }
  }
  const shaped = shapePublicOffering(created);
  res.status(201).json({ offering: shaped, service: shaped });
});

router.patch("/services/my-businesses/:id/services/:serviceId", requireServicesAuthAccess, async (req, res): Promise<void> => {
  req.params.offeringId = req.params.serviceId;
  const id = Number(req.params.id);
  const offeringId = Number(req.params.serviceId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const [svc] = await db.select().from(servicesOfferingsTable).where(and(
    eq(servicesOfferingsTable.id, offeringId),
    eq(servicesOfferingsTable.businessId, id),
  )).limit(1);
  if (!svc) { res.status(404).json({ error: "Service not found" }); return; }
  const body = req.body ?? {};
  const patch: Partial<typeof servicesOfferingsTable.$inferInsert> = { updatedAt: new Date() };
  if (body.name != null) patch.name = String(body.name).slice(0, 160);
  if (body.description != null) patch.description = String(body.description).slice(0, 4000);
  if (body.imageUrl !== undefined) {
    const nextImage = body.imageUrl ? String(body.imageUrl).trim() : "";
    if (nextImage && !isValidPublicImageUrl(nextImage)) {
      res.status(400).json({ error: "Invalid service image URL" });
      return;
    }
    patch.imageUrl = nextImage || null;
  }
  if (body.priceType != null || body.priceMinor != null || body.price != null) {
    const rawMinor = body.priceMinor != null
      ? Number(body.priceMinor)
      : body.price != null
        ? Math.round(Number(body.price) * 100)
        : svc.priceMinor;
    const pricing = normalizeOfferingPricing({
      priceType: body.priceType != null ? String(body.priceType) : svc.priceType,
      priceMinor: rawMinor,
    });
    if (!pricing.ok) {
      res.status(400).json({ error: pricing.error }); return;
    }
    patch.priceType = pricing.priceType;
    patch.priceMinor = pricing.priceMinor;
  }
  if (body.currency != null) patch.currency = String(body.currency).toUpperCase().slice(0, 3);
  if (body.durationMinutes != null) patch.durationMinutes = Math.max(5, Math.floor(Number(body.durationMinutes)));
  if (body.serviceLocation != null) {
    const delivery = normalizeOfferingDelivery(body.serviceLocation);
    if (!delivery.ok) {
      res.status(400).json({ error: delivery.error }); return;
    }
    patch.serviceLocation = delivery.serviceLocation;
  }
  if (body.status != null) patch.status = String(body.status);
  if (svc.status === "deleted" || svc.status === "archived") { res.status(404).json({error: "Service not found"}); return; }
  if (patch.status !== undefined && !["active","inactive","draft","deleted"].includes(patch.status)) {
    res.status(400).json({error:"Invalid service status"}); return;
  }
  if (body.gallery !== undefined) {
    const gallery = serviceGallery(body.gallery, patch.imageUrl === undefined ? svc.imageUrl : patch.imageUrl);
    if (!gallery) { res.status(400).json({error:"Invalid gallery"}); return; }
    patch.gallery = gallery;
  }
  if (body.categoryAttributes !== undefined && svc.categorySlug) {
    const result = validateCategoryFormPayload({
      categorySlug: svc.categorySlug, purpose:"publish", attributes:body.categoryAttributes,
      allowedCurrencies:allowedCurrenciesForCountry(business.country),
    });
    if (!result.ok) { res.status(400).json({error:"Invalid category fields", details:result.errors}); return; }
    patch.categoryAttributes = result.attributes;
    patch.formSchemaVersion = result.schemaVersion;
  }
  const nextStatus = patch.status ?? svc.status;
  const nextImage = patch.imageUrl !== undefined ? patch.imageUrl : svc.imageUrl;
  if (nextStatus === "active" && !isValidPublicImageUrl(nextImage)) {
    res.status(400).json({ error: "A valid service image is required before activating" });
    return;
  }
  if (nextStatus === "active" && (svc.status !== "active" || Object.keys(patch).some(k => !["updatedAt","status"].includes(k)))) {
    Object.assign(patch, moduleItemReviewClockFields());
  }
  const [updated] = await db.update(servicesOfferingsTable).set(patch)
    .where(and(eq(servicesOfferingsTable.id, offeringId), eq(servicesOfferingsTable.businessId,id),
      eq(servicesOfferingsTable.status,svc.status))).returning();
  if (!updated) { res.status(409).json({error:"Service status changed"}); return; }
  await writeAudit({actorId:req.userId,businessId:id,entityType:"services_offerings",entityId:offeringId,action:"service.update",meta:{before:svc.status,after:updated.status}});
  const shaped = shapePublicOffering(updated);
  res.json({ offering: shaped, service: shaped });
});

router.post("/services/my-businesses/:id/professionals", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const fullName = String(body.fullName || "").trim().slice(0, 120);
  if (!fullName) { res.status(400).json({ error: "fullName is required" }); return; }
  const [created] = await db.insert(servicesStaffTable).values({
    businessId: id,
    userId: body.userId != null ? Number(body.userId) : null,
    fullName,
    photoUrl: body.photoUrl ? String(body.photoUrl) : null,
    biography: String(body.biography || "").slice(0, 4000),
    yearsExperience: Math.max(0, Math.floor(Number(body.yearsExperience) || 0)),
    specializations: Array.isArray(body.specializations) ? body.specializations.map(String).slice(0, 20) : [],
    certifications: Array.isArray(body.certifications) ? body.certifications.map(String).slice(0, 20) : [],
    role: String(body.role || "staff"),
    inviteStatus: body.userId ? "pending" : "active",
    inviteEmail: body.inviteEmail ? String(body.inviteEmail).slice(0, 160) : null,
    isActive: body.isActive !== false,
  }).returning();
  const shaped = shapePublicStaff(created);
  res.status(201).json({ staff: shaped, professional: shaped });
});

router.patch("/services/my-businesses/:id/professionals/:proId", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const proId = Number(req.params.proId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const [pro] = await db.select().from(servicesStaffTable).where(and(
    eq(servicesStaffTable.id, proId),
    eq(servicesStaffTable.businessId, id),
  )).limit(1);
  if (!pro) { res.status(404).json({ error: "Professional not found" }); return; }
  const body = req.body ?? {};
  const patch: Partial<typeof servicesStaffTable.$inferInsert> = { updatedAt: new Date() };
  if (body.fullName != null) patch.fullName = String(body.fullName).slice(0, 120);
  if (body.photoUrl !== undefined) patch.photoUrl = body.photoUrl ? String(body.photoUrl) : null;
  if (body.biography != null) patch.biography = String(body.biography).slice(0, 4000);
  if (body.yearsExperience != null) patch.yearsExperience = Math.max(0, Math.floor(Number(body.yearsExperience)));
  if (Array.isArray(body.specializations)) patch.specializations = body.specializations.map(String).slice(0, 20);
  if (Array.isArray(body.certifications)) patch.certifications = body.certifications.map(String).slice(0, 20);
  if (body.role != null) patch.role = String(body.role);
  if (typeof body.isActive === "boolean") patch.isActive = body.isActive;
  const [updated] = await db.update(servicesStaffTable).set(patch)
    .where(eq(servicesStaffTable.id, proId)).returning();
  const shaped = shapePublicStaff(updated);
  res.json({ staff: shaped, professional: shaped });
});

router.post("/services/my-businesses/:id/portfolio", requireServicesAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const mediaUrl = String(body.mediaUrl || "").trim();
  if (!mediaUrl) { res.status(400).json({ error: "mediaUrl is required" }); return; }
  if (String(body.mediaType || "photo") === "photo" && !isValidPublicImageUrl(mediaUrl)) {
    res.status(400).json({ error: "A valid mediaUrl is required for portfolio photos" });
    return;
  }

  const [created] = await db.insert(servicesPortfolioItemsTable).values({
    businessId: id,
    staffId: body.staffId != null
      ? Number(body.staffId)
      : body.professionalId != null
        ? Number(body.professionalId)
        : null,
    categoryId: body.categoryId != null ? Number(body.categoryId) : null,
    title: String(body.title || "").slice(0, 200),
    description: String(body.description || "").slice(0, 2000),
    mediaType: String(body.mediaType || "photo"),
    mediaUrl,
    thumbnailUrl: body.thumbnailUrl ? String(body.thumbnailUrl) : null,
    beforeUrl: body.beforeUrl ? String(body.beforeUrl) : null,
    afterUrl: body.afterUrl ? String(body.afterUrl) : null,
    priceReferenceMinor: body.priceReferenceMinor != null
      ? Math.max(0, Math.floor(Number(body.priceReferenceMinor)))
      : null,
    currency: String(body.currency || business.currency || "USD").toUpperCase().slice(0, 3),
    status: String(body.status || "published"),
  }).returning();

  res.status(201).json({ item: created });
});

router.delete("/services/my-businesses/:id/portfolio/:itemId", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  await db.delete(servicesPortfolioItemsTable).where(and(
    eq(servicesPortfolioItemsTable.id, itemId),
    eq(servicesPortfolioItemsTable.businessId, id),
  ));
  res.json({ ok: true });
});

/* ─── BOOKING ────────────────────────────────────────────────────────────── */

async function isDigitalServicesPaymentBlockedForUa(input: {
  businessId: number;
  userAgent?: string;
  serviceDomain?: string | null;
  serviceLocation?: string | null;
}): Promise<boolean> {
  if (!isStoreNativeApp(input.userAgent)) return false;
  if (String(input.serviceLocation || "").toLowerCase() === "remote") return true;
  if (input.serviceDomain === "digital") return true;
  const [biz] = input.serviceDomain === undefined
    ? await db.select({ serviceDomain: servicesBusinessesTable.serviceDomain })
        .from(servicesBusinessesTable)
        .where(eq(servicesBusinessesTable.id, input.businessId))
        .limit(1)
    : [{ serviceDomain: input.serviceDomain }];
  if (biz?.serviceDomain === "digital") return true;
  const linkedCats = await db.select({ slug: servicesCategoriesTable.slug })
    .from(servicesBusinessCategoriesTable)
    .innerJoin(
      servicesCategoriesTable,
      eq(servicesCategoriesTable.id, servicesBusinessCategoriesTable.categoryId),
    )
    .where(eq(servicesBusinessCategoriesTable.businessId, input.businessId));
  return linkedCats.some((c) => isDigitalServicesCategory(c.slug));
}

async function createBookingCore(input: {
  customerId: number;
  businessId: number;
  offeringId: number;
  staffId: number | null;
  serviceLocation: string;
  /** When converting an accepted quote, lock the agreed price (not live offering). */
  priceMinorOverride?: number | null;
  startsAt: Date;
  customerName?: string | null;
  customerPhone?: string | null;
  customerNotes?: string;
  customerAddress?: string | null;
  customerAddressInstructions?: string | null;
  customerLatitude?: number | null;
  customerLongitude?: number | null;
  estimatedTravelMinutes?: number | null;
  paymentMode: "full" | "deposit" | "pay_at_location";
  idempotencyKey?: string | null;
  actorId: number;
  manual?: boolean;
  customerVerifiedAt?: Date | null;
  professionalVerifiedAt?: Date | null;
  storeNativeUserAgent?: string;
}): Promise<{
  booking: typeof servicesBookingsTable.$inferSelect;
  payment: { clientSecret: string | null; paymentIntentId: string | null; mode: string };
  deduped?: boolean;
  clearPins?: { startPin: string; endPin: string; expiresAt: string } | null;
}> {
  if (input.idempotencyKey) {
    const [existing] = await db.select().from(servicesBookingsTable)
      .where(eq(servicesBookingsTable.idempotencyKey, input.idempotencyKey)).limit(1);
    if (existing) {
      if(existing.customerId!==input.customerId || existing.businessId!==input.businessId || existing.offeringId!==input.offeringId)throw Object.assign(new Error("BOOKING_CONFLICT"),{http:409});
      return {
        booking: existing,
        payment: { clientSecret: null, paymentIntentId: existing.stripePaymentIntentId, mode: input.paymentMode },
        deduped: true,
      };
    }
  }

  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, input.businessId)).limit(1);
  if (!biz || !isPubliclyVisibleModulePublication({ status: biz.status }) || biz.catalogOnly) {
    throw Object.assign(new Error("BUSINESS_NOT_FOUND"), { http: 404 });
  }
  if (!input.manual && (biz.vacationMode || biz.temporarilyClosed)) {
    throw Object.assign(new Error("BUSINESS_CLOSED"), { http: 409 });
  }
  if (!input.manual && Number(biz.ownerId) === Number(input.customerId)) {
    throw Object.assign(new Error("OWN_BUSINESS"), { http: 400 });
  }

  const [service] = await db.select().from(servicesOfferingsTable).where(and(
    eq(servicesOfferingsTable.id, input.offeringId),
    eq(servicesOfferingsTable.businessId, input.businessId),
    eq(servicesOfferingsTable.status, "active"),
    eq(servicesOfferingsTable.reviewStatus, "approved"),
  )).limit(1);
  if (!service) throw Object.assign(new Error("SERVICE_NOT_FOUND"), { http: 404 });

  if(!input.manual && service.serviceLocation!=="remote"){
    const [customer]=await db.select({country:usersTable.country}).from(usersTable).where(eq(usersTable.id,input.customerId)).limit(1);
    if(!allowsLocalCountry(biz.country,customer?.country))throw Object.assign(new Error("COUNTRY_RESTRICTED"),{http:403});
  }
  const requestedLoc = String(input.serviceLocation || "at_business").toLowerCase();
  const loc =
    requestedLoc === "remote"
      ? "remote"
      : requestedLoc === "at_customer" || requestedLoc === "on_site"
        ? "at_customer"
        : "at_business";
  const offeringLoc = String(service.serviceLocation || "").toLowerCase();
  const locationOk =
    offeringLoc === "both"
    || offeringLoc === loc
    || (offeringLoc === "remote" && loc === "remote")
    || (offeringLoc === "at_customer" && loc === "at_customer")
    || (offeringLoc === "at_business" && loc === "at_business");
  if (!locationOk) {
    throw Object.assign(new Error("LOCATION_UNSUPPORTED"), { http: 400 });
  }
  // Remote (Fiverr-style) never requires a commune/address.
  if (loc === "at_customer" && !input.customerAddress && !input.manual) {
    throw Object.assign(new Error("ADDRESS_REQUIRED"), { http: 400 });
  }

  let staffId = input.staffId;
  if (staffId != null) {
    const [pro] = await db.select().from(servicesStaffTable).where(and(
      eq(servicesStaffTable.id, staffId),
      eq(servicesStaffTable.businessId, input.businessId),
      eq(servicesStaffTable.isActive, true),
    )).limit(1);
    if (!pro) throw Object.assign(new Error("PRO_NOT_FOUND"), { http: 404 });
  } else {
    // First available staff assigned to this service (or any active pro).
    const assignments = await db.select().from(servicesOfferingAssignmentsTable)
      .where(eq(servicesOfferingAssignmentsTable.offeringId, service.id));
    const candidateIds = assignments.length
      ? assignments.map((a) => a.staffId)
      : (await db.select({ id: servicesStaffTable.id }).from(servicesStaffTable).where(and(
        eq(servicesStaffTable.businessId, input.businessId),
        eq(servicesStaffTable.isActive, true),
      ))).map((p) => p.id);

    const dayYmd = localYmd(input.startsAt, biz.timezone);
    const dayStart = new Date(`${dayYmd}T00:00:00.000Z`);
    const dayEnd = new Date(`${dayYmd}T23:59:59.999Z`);
    const travelMinutes = loc === "at_customer"
      ? (input.estimatedTravelMinutes ?? 15)
      : 0;
    const totalBlock = service.durationMinutes + service.prepMinutes + service.cleanupMinutes + travelMinutes;
    const endsAtProbe = new Date(input.startsAt.getTime() + totalBlock * 60_000);

    let chosen: number | null = null;
    for (const cand of candidateIds) {
      const hours = await loadHoursForSlot(input.businessId, cand);
      const existing = await loadBlockingIntervals(input.businessId, cand, dayStart, dayEnd);
      const exceptions = await loadExceptions(input.businessId, cand, dayStart, dayEnd);
      const slots = generateDaySlots({
        dayYmd,
        timeZone: biz.timezone,
        hours,
        durationMinutes: service.durationMinutes,
        prepMinutes: service.prepMinutes,
        cleanupMinutes: service.cleanupMinutes,
        travelMinutes,
        leadMinutes: input.manual ? 0 : biz.bookingLeadMinutes,
        existing,
        exceptions,
        now: input.manual ? new Date(0) : new Date(),
      });
      if (slots.includes(input.startsAt.toISOString())
        || existing.every((e) => !(input.startsAt < e.endsAt && endsAtProbe > e.startsAt))) {
        // Prefer exact slot match; fall back to free interval check.
        if (slots.includes(input.startsAt.toISOString())
          || !existing.some((e) => input.startsAt < e.endsAt && endsAtProbe > e.startsAt)) {
          chosen = cand;
          break;
        }
      }
    }
    if (chosen == null && candidateIds.length) {
      // Still try first candidate — transaction will re-check conflicts.
      chosen = candidateIds[0] ?? null;
    }
    staffId = chosen;
  }

  const travelFeeMinor = loc === "at_customer"
    ? (service.travelFeeMinor || biz.travelFeeMinor || 0)
    : 0;
  const travelMinutes = loc === "at_customer" ? (input.estimatedTravelMinutes ?? 15) : 0;
  const totalBlock = service.durationMinutes + service.prepMinutes + service.cleanupMinutes + travelMinutes;
  const endsAt = new Date(input.startsAt.getTime() + totalBlock * 60_000);
  const depositMinor = computeDepositMinor(service);
  const lockedPriceMinor = input.priceMinorOverride != null && Number.isFinite(input.priceMinorOverride)
    ? Math.max(0, Math.floor(Number(input.priceMinorOverride)))
    : service.priceMinor;
  const totalMinor = lockedPriceMinor + travelFeeMinor;
  const currency = service.currency || biz.currency || "USD";

  if (input.paymentMode === "deposit" && depositMinor <= 0) {
    throw Object.assign(new Error("DEPOSIT_NOT_OFFERED"), { http: 400 });
  }
  if (
    (input.paymentMode === "full" || input.paymentMode === "deposit") &&
    (await isDigitalServicesPaymentBlockedForUa({
      businessId: input.businessId,
      userAgent: input.storeNativeUserAgent,
      serviceDomain: biz.serviceDomain,
      serviceLocation: loc,
    }))
  ) {
    throw Object.assign(new Error(ANDROID_DIGITAL_PURCHASE_UNAVAILABLE), { http: 403 });
  }

  const booking = await db.transaction(async (tx) => {
    // Re-check conflicts inside transaction.
    if (staffId != null) {
      const blocking = [...SERVICES_BLOCKING_BOOKING_STATUSES];
      const conflicts = await tx.select({ id: servicesBookingsTable.id })
        .from(servicesBookingsTable).where(and(
          eq(servicesBookingsTable.businessId, input.businessId),
          eq(servicesBookingsTable.staffId, staffId),
          inArray(servicesBookingsTable.status, blocking),
          sql`${servicesBookingsTable.startsAt} < ${endsAt}`,
          sql`${servicesBookingsTable.endsAt} > ${input.startsAt}`,
        )).limit(1);
      if (conflicts.length) throw Object.assign(new Error("SLOT_TAKEN"), { http: 409 });

      const now = new Date();
      const resConflicts = await tx.select({ id: servicesBookingReservationsTable.id })
        .from(servicesBookingReservationsTable).where(and(
          eq(servicesBookingReservationsTable.businessId, input.businessId),
          eq(servicesBookingReservationsTable.staffId, staffId),
          gte(servicesBookingReservationsTable.expiresAt, now),
          sql`${servicesBookingReservationsTable.startsAt} < ${endsAt}`,
          sql`${servicesBookingReservationsTable.endsAt} > ${input.startsAt}`,
        )).limit(1);
      if (resConflicts.length) throw Object.assign(new Error("SLOT_TAKEN"), { http: 409 });
    }

    let paymentStatus = "unpaid";
    let status = "requested";
    if (input.paymentMode === "pay_at_location") {
      paymentStatus = "pay_at_location";
      status = "confirmed";
    }

    const reservationExpiresAt = input.paymentMode === "pay_at_location"
      ? null
      : new Date(Date.now() + 15 * 60_000);

    const customerKycRequired = isInPersonServiceLocation(loc);
    // Serialize with owner/moderator closure so stale availability cannot create a new booking.
    const [live] = await tx.select({id:servicesOfferingsTable.id}).from(servicesOfferingsTable)
      .where(and(eq(servicesOfferingsTable.id,service.id),eq(servicesOfferingsTable.status,"active"),
        eq(servicesOfferingsTable.reviewStatus,"approved"),eq(servicesOfferingsTable.priceMinor,service.priceMinor),eq(servicesOfferingsTable.currency,service.currency),eq(servicesOfferingsTable.durationMinutes,service.durationMinutes)))
      .for("share");
    if(!live)throw Object.assign(new Error("SERVICE_NOT_FOUND"),{http:404});
    const [created] = await tx.insert(servicesBookingsTable).values({
      bookingRef: generateBookingRef(),
      businessId: input.businessId,
      customerId: input.customerId,
      staffId,
      offeringId: service.id,
      status,
      paymentStatus,
      serviceLocation: loc,
      startsAt: input.startsAt,
      endsAt,
      expectedEndAt: endsAt,
      timezone: biz.timezone,
      serviceNameSnapshot: service.name,
      durationMinutesSnapshot: service.durationMinutes,
      priceMinorSnapshot: lockedPriceMinor,
      travelFeeMinorSnapshot: travelFeeMinor,
      depositMinorSnapshot: depositMinor,
      currency,
      totalMinor,
      customerName: input.customerName ?? null,
      customerPhone: input.customerPhone ?? null,
      customerNotes: input.customerNotes ?? "",
      customerAddress: loc === "at_customer" ? (input.customerAddress ?? null) : null,
      customerAddressInstructions: input.customerAddressInstructions ?? null,
      customerLatitude: input.customerLatitude ?? null,
      customerLongitude: input.customerLongitude ?? null,
      estimatedTravelMinutes: travelMinutes || null,
      idempotencyKey: input.idempotencyKey ?? null,
      reservationExpiresAt,
      customerKycRequired,
      customerVerifiedAtBooking: input.customerVerifiedAt ?? null,
      professionalVerifiedAtBooking: input.professionalVerifiedAt ?? null,
    }).returning();

    await tx.insert(servicesBookingHistoryTable).values({
      bookingId: created.id,
      fromStatus: null,
      toStatus: status,
      actorId: input.actorId,
      note: input.manual ? "Manual booking by business" : "Customer booking",
    });

    return created;
  });

  let payment: { clientSecret: string | null; paymentIntentId: string | null; mode: string } = {
    clientSecret: null,
    paymentIntentId: null,
    mode: input.paymentMode,
  };

  if (input.paymentMode === "full" || input.paymentMode === "deposit") {
    const amountMinor = input.paymentMode === "deposit" ? depositMinor : totalMinor;
    const pi = await createServicesPaymentIntent({
      bookingId: booking.id,
      amountMinor,
      currency,
      customerId: input.customerId,
      businessId: input.businessId,
      mode: input.paymentMode,
      idempotencyKey: input.idempotencyKey,
    });
    payment = { ...pi, mode: input.paymentMode };
  }

  await notify(biz.ownerId, {
    businessId: biz.id,
    bookingId: booking.id,
    type: "new_booking",
    title: "New services booking",
    body: `${service.name} — ${input.startsAt.toISOString()}`,
    href: `/services/center/${biz.id}/bookings`,
  });
  await notify(input.customerId, {
    businessId: biz.id,
    bookingId: booking.id,
    type: "booking_placed",
    title: `Booking #${booking.id}`,
    body: input.paymentMode === "pay_at_location"
      ? "Your booking is confirmed. Pay at the location."
      : "Complete payment to confirm your booking.",
    href: "/services/my-bookings",
  });

  let clearPins: { startPin: string; endPin: string; expiresAt: string } | null = null;
  if (booking.status === "confirmed" && isInPersonServiceLocation(booking.serviceLocation)) {
    const pins = await issueServicesBookingPins(booking.id, input.actorId);
    clearPins = {
      startPin: pins.startPin,
      endPin: pins.endPin,
      expiresAt: pins.expiresAt.toISOString(),
    };
    // Clear PINs go to the customer only in the HTTP response — do not retain digits in DB.
    await notifyCustomerPins({
      customerId: input.customerId,
      businessId: biz.id,
      bookingId: booking.id,
      startPin: pins.startPin,
      endPin: pins.endPin,
      expiresAt: pins.expiresAt,
      persistClearPins: false,
    });
    await redactPersistedServicesPinNotifications(booking.id);
  }

  // Consume any soft-hold reservation for this slot once the booking exists.
  await db.delete(servicesBookingReservationsTable).where(and(
    eq(servicesBookingReservationsTable.customerId, input.customerId),
    eq(servicesBookingReservationsTable.businessId, input.businessId),
    eq(servicesBookingReservationsTable.offeringId, service.id),
    sql`${servicesBookingReservationsTable.startsAt} < ${endsAt}`,
    sql`${servicesBookingReservationsTable.endsAt} > ${input.startsAt}`,
  ));

  const [fresh] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, booking.id)).limit(1);
  return { booking: fresh ?? booking, payment, clearPins };
}

router.post("/services/bookings", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const businessId = Number(body.businessId);
  const offeringId = Number(body.offeringId ?? body.serviceId);
  const startsAtRaw = String(body.startsAt || "");
  const startsAt = new Date(startsAtRaw);
  const paymentMode = String(body.paymentMode || "full") as "full" | "deposit" | "pay_at_location";
  if (!Number.isFinite(businessId) || !Number.isFinite(offeringId) || Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "businessId, offeringId, and startsAt are required" }); return;
  }
  if (!["full", "deposit", "pay_at_location"].includes(paymentMode)) {
    res.status(400).json({ error: "Invalid paymentMode" }); return;
  }
  // Quote-priced offerings must go through POST /services/quotes first.
  {
    const [offeringGate] = await db.select({
      priceType: servicesOfferingsTable.priceType,
    }).from(servicesOfferingsTable).where(eq(servicesOfferingsTable.id, offeringId)).limit(1);
    if (offeringGate && primaryCtaForPriceType(offeringGate.priceType) === "quote") {
      res.status(400).json({
        error: "This service is quote-based. Request a quote instead of booking directly.",
        code: "QUOTE_REQUIRED",
        cta: "quote",
      });
      return;
    }
  }
  const phone = body.customerPhone != null ? String(body.customerPhone).trim() : "";
  if (phone && !isValidBusinessPhone(phone)) {
    res.status(400).json({ error: "Invalid customer phone" }); return;
  }

  const requestedLocation = String(body.serviceLocation || "at_business");
  let customerVerifiedAt: Date | null = null;
  // Home visits require approved customer identity (shop / digital do not).
  if (isHomeServiceLocation(requestedLocation)) {
    const access = await evaluateCustomerHomeServiceAccess({
      userId: req.userId!,
      storedLocation: requestedLocation,
      selectedLocation: requestedLocation,
    });
    if (!access.allowed) {
      res.status(403).json(customerIdentityRequiredPayload(access));
      return;
    }
    customerVerifiedAt = new Date();
  }

  try {
    const result = await createBookingCore({
      customerId: req.userId!,
      businessId,
      offeringId,
      staffId: body.staffId != null
        ? Number(body.staffId)
        : body.professionalId != null
          ? Number(body.professionalId)
          : null,
      serviceLocation: requestedLocation,
      startsAt,
      customerName: body.customerName != null ? String(body.customerName).slice(0, 120) : null,
      customerPhone: phone ? normalizeDialablePhone(phone).slice(0, 40) : null,
      customerNotes: String(body.customerNotes || "").slice(0, 2000),
      customerAddress: body.customerAddress != null ? String(body.customerAddress).slice(0, 500) : null,
      customerAddressInstructions: body.customerAddressInstructions != null
        ? String(body.customerAddressInstructions).slice(0, 500)
        : null,
      customerLatitude: body.customerLatitude != null ? Number(body.customerLatitude) : null,
      customerLongitude: body.customerLongitude != null ? Number(body.customerLongitude) : null,
      estimatedTravelMinutes: body.estimatedTravelMinutes != null
        ? Math.max(0, Math.floor(Number(body.estimatedTravelMinutes)))
        : null,
      paymentMode,
      idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : null,
      actorId: req.userId!,
      customerVerifiedAt,
      storeNativeUserAgent: req.get("user-agent"),
    });
    const payload: Record<string, unknown> = {
      booking: shapeBooking(result.booking, { includePrivateAddress: true }),
      payment: result.payment,
      deduped: result.deduped ?? false,
    };
    // Clear PINs returned ONLY to the customer on confirm — never again / never to pros.
    if (result.clearPins) {
      payload.startPin = result.clearPins.startPin;
      payload.endPin = result.clearPins.endPin;
      payload.pinExpiresAt = result.clearPins.expiresAt;
    }
    res.status(result.deduped ? 200 : 201).json(payload);
  } catch (err: any) {
    const code = String(err?.message || err);
    if (code === ANDROID_DIGITAL_PURCHASE_UNAVAILABLE) {
      res.status(403).json({
        error: "Digital service payments are unavailable in this app.",
        code: ANDROID_DIGITAL_PURCHASE_UNAVAILABLE,
        paymentPolicy: "digital_goods_review_required",
      });
      return;
    }
    const map: Record<string, [number, string]> = {
      BUSINESS_NOT_FOUND: [404, "Business not found"],
      BUSINESS_CLOSED: [409, "Business is not accepting bookings right now"],
      OWN_BUSINESS: [400, "Owners cannot book their own business"],
      SERVICE_NOT_FOUND: [404, "Service not found"],
      LOCATION_UNSUPPORTED: [400, "Service is not offered at that location"],
      ADDRESS_REQUIRED: [400, "Customer address is required for home service"],
      PRO_NOT_FOUND: [404, "Staff not found"],
      DEPOSIT_NOT_OFFERED: [400, "This service does not require a deposit"],
      SLOT_TAKEN: [409, "That time slot is no longer available"],
    };
    const hit = map[code];
    if (hit) { res.status(hit[0]).json({ error: hit[1] }); return; }
    throw err;
  }
});

router.get("/services/my-bookings", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.customerId, req.userId!))
    .orderBy(desc(servicesBookingsTable.startsAt))
    .limit(100);
  res.json({
    bookings: rows.map((r) => shapeBooking(r, { includePrivateAddress: true })),
  });
});

router.get("/services/bookings/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessServicesCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const includePrivate = isCustomer || access.ok;
  // Private customer address only for owner/assigned pro on confirmed+ bookings, or customer.
  let showAddress = isCustomer;
  if (!showAddress && access.ok) {
    const confirmedLike = ["confirmed", "on_the_way", "arrived", "checked_in", "in_progress", "completed"].includes(appt.status);
    if (confirmedLike) {
      if (Number(access.business?.ownerId) === Number(req.userId) || isStaff(req.user)) {
        showAddress = true;
      } else if (appt.staffId != null) {
        const [pro] = await db.select().from(servicesStaffTable).where(and(
          eq(servicesStaffTable.id, appt.staffId),
          eq(servicesStaffTable.userId, req.userId!),
        )).limit(1);
        if (pro) showAddress = true;
      }
    }
  }

  res.json({
    booking: shapeBooking(appt, { includePrivateAddress: includePrivate && showAddress }),
  });
});

router.patch("/services/bookings/:id/status", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessServicesCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  let toStatus = String(req.body?.status || "").trim();
  // Normalize legacy cancel/arrive names to canonical.
  if (toStatus === "cancelled_by_customer" || toStatus === "cancelled_by_business") toStatus = "cancelled";
  if (toStatus === "checked_in") toStatus = "arrived";
  if (toStatus === "pending_confirmation") toStatus = "requested";

  if (!canTransitionServicesBooking(appt.status, toStatus)) {
    res.status(400).json({ error: `Cannot transition from ${appt.status} to ${toStatus}` }); return;
  }

  // Customer may only cancel or dispute; business may do other transitions.
  // in_progress/completed require PIN endpoints (except staff override).
  const customerAllowed = new Set(["cancelled", "disputed"]);
  if (isCustomer && !access.ok && !customerAllowed.has(toStatus)) {
    res.status(403).json({ error: "Customers can only cancel or dispute bookings via this endpoint" }); return;
  }
  if ((toStatus === "cancelled" || toStatus === "disputed") && !isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (toStatus === "in_progress" || toStatus === "completed") {
    if (!isStaff(req.user)) {
      res.status(400).json({
        error: toStatus === "in_progress"
          ? "Use verify-start-pin to begin the service"
          : "Use verify-end-pin to complete the service",
        code: "PIN_REQUIRED",
      });
      return;
    }
  }

  // Professional must be verified before accepting (requested → confirmed).
  if (normalizeServicesBookingStatus(appt.status) === "requested" && toStatus === "confirmed" && access.ok) {
    const proElig = await canProfessionalAccept(appt.businessId);
    if (!proElig.ok && !isStaff(req.user)) {
      res.status(403).json({
        error: "Identity verification, phone verification, and required licenses must be approved before accepting",
        code: "PROFESSIONAL_ACCEPT_ELIGIBILITY",
        reasons: proElig.reasons,
      });
      return;
    }
  }

  // Home-service customer identity when confirming (shop visits do not require customer IDV).
  if (toStatus === "confirmed" && isHomeServiceLocation(appt.serviceLocation) && isCustomer) {
    const access = await evaluateCustomerHomeServiceAccess({
      userId: req.userId!,
      storedLocation: appt.serviceLocation,
      selectedLocation: appt.serviceLocation,
    });
    if (!access.allowed) {
      res.status(403).json(customerIdentityRequiredPayload(access));
      return;
    }
  }

  const now = new Date();
  const patch: Partial<typeof servicesBookingsTable.$inferInsert> = {
    status: toStatus,
    updatedAt: now,
  };
  if (toStatus === "cancelled") {
    patch.cancelledAt = now;
    patch.cancellationReason = String(req.body?.reason || "").slice(0, 500);
  }
  if (toStatus === "disputed") {
    patch.disputeOpenedAt = now;
  }
  if (toStatus === "completed") patch.completedAt = now;
  if (toStatus === "on_the_way") patch.onTheWayAt = now;
  if (toStatus === "arrived") {
    if (!appt.arrivedAt) patch.arrivedAt = now;
  }
  if (toStatus === "in_progress") {
    if (!appt.arrivedAt) patch.arrivedAt = now;
    if (!appt.actualStartAt) patch.actualStartAt = now;
  }
  if (toStatus === "confirmed" && access.ok) {
    patch.professionalVerifiedAtBooking = now;
  }
  if (toStatus === "confirmed" && isInPersonServiceLocation(appt.serviceLocation) && !appt.customerVerifiedAtBooking) {
    const elig = await canCustomerConfirmInPerson(appt.customerId);
    if (elig.ok) patch.customerVerifiedAtBooking = now;
  }

  const [updated] = await db.update(servicesBookingsTable).set(patch)
    .where(eq(servicesBookingsTable.id, id)).returning();

  await appendBookingHistory({
    bookingId: id,
    fromStatus: appt.status,
    toStatus,
    actorId: req.userId!,
    note: String(req.body?.note || req.body?.reason || ""),
  });

  let clearPins: { startPin: string; endPin: string; expiresAt: string } | null = null;
  if (
    toStatus === "confirmed"
    && isInPersonServiceLocation(appt.serviceLocation)
    && normalizeServicesBookingStatus(appt.status) === "requested"
  ) {
    const pins = await issueServicesBookingPins(id, req.userId);
    clearPins = {
      startPin: pins.startPin,
      endPin: pins.endPin,
      expiresAt: pins.expiresAt.toISOString(),
    };
    // Customer on the wire → ephemeral API delivery. Pro/staff confirm → temporary persist for customer read.
    await notifyCustomerPins({
      customerId: appt.customerId,
      businessId: appt.businessId,
      bookingId: id,
      startPin: pins.startPin,
      endPin: pins.endPin,
      expiresAt: pins.expiresAt,
      persistClearPins: !isCustomer,
    });
    if (isCustomer) {
      await redactPersistedServicesPinNotifications(id);
    }
  }

  const notifyUserId = isCustomer ? (access.business?.ownerId ?? appt.customerId) : appt.customerId;
  await notify(notifyUserId, {
    businessId: appt.businessId,
    bookingId: id,
    type: "booking_status",
    title: `Booking #${id} → ${toStatus}`,
    body: String(req.body?.note || ""),
    href: isCustomer ? `/services/center/${appt.businessId}/bookings` : "/services/my-bookings",
  });

  const payload: Record<string, unknown> = {
    booking: shapeBooking(updated, { includePrivateAddress: access.ok || isCustomer }),
  };
  // Clear PINs only to the customer (never to professionals).
  if (clearPins && isCustomer) {
    payload.startPin = clearPins.startPin;
    payload.endPin = clearPins.endPin;
    payload.pinExpiresAt = clearPins.expiresAt;
  }
  res.json(payload);
});

/** Change booking location (e.g. shop → home). Home requires customer identity. */
router.patch("/services/bookings/:id/location", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }
  const isCustomer = appt.customerId === req.userId;
  const center = await canAccessServicesCenter(req.userId!, appt.businessId, req.user);
  if (!isCustomer && !center.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  const nextLocation = String(req.body?.serviceLocation || "").trim().toLowerCase();
  if (!nextLocation) {
    res.status(400).json({ error: "serviceLocation is required" }); return;
  }
  if (isHomeServiceLocation(nextLocation)) {
    const customerId = appt.customerId;
    const access = await evaluateCustomerHomeServiceAccess({
      userId: customerId,
      storedLocation: nextLocation,
      selectedLocation: nextLocation,
    });
    if (!access.allowed) {
      res.status(403).json(customerIdentityRequiredPayload(access));
      return;
    }
  }
  const [updated] = await db.update(servicesBookingsTable).set({
    serviceLocation: nextLocation,
    customerVerifiedAtBooking: isHomeServiceLocation(nextLocation) ? new Date() : appt.customerVerifiedAtBooking,
    updatedAt: new Date(),
  }).where(eq(servicesBookingsTable.id, id)).returning();
  res.json({ booking: shapeBooking(updated, { includePrivateAddress: true }) });
});

router.post("/services/bookings/:id/reschedule", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessServicesCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (!canTransitionServicesBooking(appt.status, "rescheduled")
    && !["confirmed", "requested", "pending_confirmation", "rescheduled"].includes(appt.status)) {
    res.status(400).json({ error: "Booking cannot be rescheduled" }); return;
  }

  const startsAt = new Date(String(req.body?.startsAt || ""));
  if (Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "startsAt is required" }); return;
  }
  const staffId = req.body?.staffId != null
    ? Number(req.body.staffId)
    : appt.staffId;
  const totalBlock = appt.durationMinutesSnapshot
    + (appt.estimatedTravelMinutes || 0);
  // Use snapshotted duration; prep/cleanup already baked into original endsAt delta when possible.
  const durationMs = appt.endsAt.getTime() - appt.startsAt.getTime();
  const endsAt = new Date(startsAt.getTime() + (durationMs > 0 ? durationMs : totalBlock * 60_000));

  try {
    const updated = await db.transaction(async (tx) => {
      if (staffId != null) {
        const blocking = [...SERVICES_BLOCKING_BOOKING_STATUSES];
        const conflicts = await tx.select({ id: servicesBookingsTable.id })
          .from(servicesBookingsTable).where(and(
            eq(servicesBookingsTable.businessId, appt.businessId),
            eq(servicesBookingsTable.staffId, staffId),
            inArray(servicesBookingsTable.status, blocking),
            sql`${servicesBookingsTable.id} <> ${id}`,
            sql`${servicesBookingsTable.startsAt} < ${endsAt}`,
            sql`${servicesBookingsTable.endsAt} > ${startsAt}`,
          )).limit(1);
        if (conflicts.length) throw new Error("SLOT_TAKEN");
      }

      const [row] = await tx.update(servicesBookingsTable).set({
        startsAt,
        endsAt,
        staffId,
        status: "confirmed",
        updatedAt: new Date(),
      }).where(eq(servicesBookingsTable.id, id)).returning();
      return row;
    });

    await appendBookingHistory({
      bookingId: id,
      fromStatus: appt.status,
      toStatus: "rescheduled",
      actorId: req.userId!,
      note: `Rescheduled to ${startsAt.toISOString()}`,
    });
    await appendBookingHistory({
      bookingId: id,
      fromStatus: "rescheduled",
      toStatus: "confirmed",
      actorId: req.userId!,
      note: "Auto-confirmed after reschedule",
    });

    await notify(isCustomer ? (access.business?.ownerId ?? appt.customerId) : appt.customerId, {
      businessId: appt.businessId,
      bookingId: id,
      type: "booking_rescheduled",
      title: `Booking #${id} rescheduled`,
      body: startsAt.toISOString(),
      href: "/services/my-bookings",
    });

    res.json({ booking: shapeBooking(updated, { includePrivateAddress: true }) });
  } catch (err: any) {
    if (String(err?.message) === "SLOT_TAKEN") {
      res.status(409).json({ error: "That time slot is no longer available" }); return;
    }
    throw err;
  }
});

router.post("/services/bookings/:id/cancel", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessServicesCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const toStatus = "cancelled";
  if (!canTransitionServicesBooking(appt.status, toStatus)) {
    res.status(400).json({ error: `Cannot cancel from status ${appt.status}` }); return;
  }

  const businessCancel = access.ok && !isCustomer;
  let refundStatus: string | null = null;
  if (businessCancel && servicesBusinessCancelRequiresRefund(appt.paymentStatus)) {
    const refund = await refundServicesBooking(id, req.userId!, String(req.body?.reason || "Professional cancelled"));
    if (!refund.ok) {
      res.status(502).json({ error: refund.error || "Refund failed", code: "REFUND_FAILED" });
      return;
    }
    refundStatus = refund.refundStatus ?? "pending";
  }

  const cancelNote = isCustomer && !access.ok
    ? "cancelled_by_customer"
    : (access.ok && !isCustomer ? "cancelled_by_business" : String(req.body?.by || "customer"));

  const [updated] = await db.update(servicesBookingsTable).set({
    status: toStatus,
    cancelledAt: new Date(),
    cancellationReason: String(req.body?.reason || cancelNote).slice(0, 500),
    updatedAt: new Date(),
  }).where(eq(servicesBookingsTable.id, id)).returning();

  await appendBookingHistory({
    bookingId: id,
    fromStatus: appt.status,
    toStatus,
    actorId: req.userId!,
    note: String(req.body?.reason || cancelNote),
  });

  await notify(isCustomer ? (access.business?.ownerId ?? appt.customerId) : appt.customerId, {
    businessId: appt.businessId,
    bookingId: id,
    type: "booking_cancelled",
    title: `Booking #${id} cancelled`,
    body: String(req.body?.reason || ""),
    href: "/services/my-bookings",
  });

  res.json({ booking: shapeBooking(updated, { includePrivateAddress: true }), refundStatus });
});

router.post("/services/bookings/:id/pay", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }
  if (appt.customerId !== req.userId && !isStaff(req.user)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (["paid", "refunded"].includes(appt.paymentStatus)) {
    res.status(400).json({ error: "Booking is already paid" }); return;
  }

  let amountMinor = appt.totalMinor;
  let mode: "full" | "deposit" = "full";
  if (appt.paymentStatus === "deposit_paid") {
    amountMinor = Math.max(0, appt.totalMinor - appt.depositMinorSnapshot);
    mode = "full";
  } else if (String(req.body?.mode || "") === "deposit" && appt.depositMinorSnapshot > 0) {
    amountMinor = appt.depositMinorSnapshot;
    mode = "deposit";
  }

  if (amountMinor <= 0) {
    res.status(400).json({ error: "Nothing left to pay" }); return;
  }

  if (
    await isDigitalServicesPaymentBlockedForUa({
      businessId: appt.businessId,
      userAgent: req.get("user-agent"),
      serviceLocation: appt.serviceLocation,
    })
  ) {
    res.status(403).json({
      error: "Digital service payments are unavailable in this app.",
      code: ANDROID_DIGITAL_PURCHASE_UNAVAILABLE,
      paymentPolicy: "digital_goods_review_required",
    });
    return;
  }

  const payment = await createServicesPaymentIntent({
    bookingId: appt.id,
    amountMinor,
    currency: appt.currency,
    customerId: appt.customerId,
    businessId: appt.businessId,
    mode,
    idempotencyKey: req.body?.idempotencyKey
      ? String(req.body.idempotencyKey).slice(0, 80)
      : `pay-${appt.id}-${mode}-${amountMinor}`,
  });

  res.json({ payment: { ...payment, mode, amountMinor } });
});

/* ─── OWNER DASHBOARD ────────────────────────────────────────────────────── */

router.get("/services/center/:businessId/overview", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessServicesCenter(req.userId!, businessId, req.user);
  if (!access.ok || !access.business) { res.status(404).json({ error: "Not found" }); return; }

  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const [todayCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(servicesBookingsTable).where(and(
      eq(servicesBookingsTable.businessId, businessId),
      gte(servicesBookingsTable.startsAt, startOfDay),
      inArray(servicesBookingsTable.status, [...SERVICES_BLOCKING_BOOKING_STATUSES, "completed"]),
    ));
  const [pendingCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(servicesBookingsTable).where(and(
      eq(servicesBookingsTable.businessId, businessId),
      inArray(servicesBookingsTable.status, ["requested", "pending_confirmation"]),
    ));
  const [completedCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(servicesBookingsTable).where(and(
      eq(servicesBookingsTable.businessId, businessId),
      eq(servicesBookingsTable.status, "completed"),
    ));
  const [revenue] = await db.select({
    total: sql<number>`coalesce(sum(${servicesBookingsTable.totalMinor}), 0)::int`,
  }).from(servicesBookingsTable).where(and(
    eq(servicesBookingsTable.businessId, businessId),
    inArray(servicesBookingsTable.paymentStatus, ["paid", "deposit_paid"]),
  ));
  const [svcCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(servicesOfferingsTable).where(and(
      eq(servicesOfferingsTable.businessId, businessId),
      eq(servicesOfferingsTable.status, "active"),
    ));
  const [proCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(servicesStaffTable).where(and(
      eq(servicesStaffTable.businessId, businessId),
      eq(servicesStaffTable.isActive, true),
    ));

  res.json({
    business: shapeOwnerBusiness(access.business),
    stats: {
      todayBookings: todayCount?.c ?? 0,
      pendingConfirmation: pendingCount?.c ?? 0,
      completedAllTime: completedCount?.c ?? 0,
      revenueMinor: revenue?.total ?? 0,
      revenue: fromMinorUnits(revenue?.total ?? 0, access.business.currency),
      activeServices: svcCount?.c ?? 0,
      activeStaffs: proCount?.c ?? 0,
      avgRating: access.business.avgRating,
      ratingCount: access.business.ratingCount,
      profileViews: access.business.profileViews,
    },
  });
});

router.get("/services/center/:businessId/bookings", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessServicesCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const status = String(req.query.status || "").trim();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const conds = [eq(servicesBookingsTable.businessId, businessId)];
  if (status) conds.push(eq(servicesBookingsTable.status, status));
  if (req.query.staffId) {
    conds.push(eq(servicesBookingsTable.staffId, Number(req.query.staffId)));
  }

  const rows = await db.select().from(servicesBookingsTable)
    .where(and(...conds))
    .orderBy(desc(servicesBookingsTable.startsAt))
    .limit(limit);

  res.json({
    bookings: rows.map((r) => shapeBooking(r, { includePrivateAddress: true })),
  });
});

router.get("/services/center/:businessId/revenue", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessServicesCenter(req.userId!, businessId, req.user);
  if (!access.ok || !access.business) { res.status(404).json({ error: "Not found" }); return; }
  const business = access.business;

  const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 30 * 86400_000);
  const to = req.query.to ? new Date(String(req.query.to)) : new Date();

  const rows = await db.select({
    day: sql<string>`to_char(${servicesBookingsTable.startsAt} AT TIME ZONE ${business.timezone}, 'YYYY-MM-DD')`,
    totalMinor: sql<number>`coalesce(sum(${servicesBookingsTable.totalMinor}), 0)::int`,
    count: sql<number>`count(*)::int`,
  }).from(servicesBookingsTable).where(and(
    eq(servicesBookingsTable.businessId, businessId),
    inArray(servicesBookingsTable.paymentStatus, ["paid", "deposit_paid", "pay_at_location"]),
    gte(servicesBookingsTable.startsAt, from),
    lte(servicesBookingsTable.startsAt, to),
  )).groupBy(sql`1`).orderBy(sql`1`);

  const grand = rows.reduce((s, r) => s + (r.totalMinor || 0), 0);
  res.json({
    currency: business.currency,
    from: from.toISOString(),
    to: to.toISOString(),
    totalMinor: grand,
    total: fromMinorUnits(grand, business.currency),
    series: rows.map((r) => ({
      day: r.day,
      totalMinor: r.totalMinor,
      total: fromMinorUnits(r.totalMinor, business.currency),
      count: r.count,
    })),
  });
});

router.get("/services/center/:businessId/calendar", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessServicesCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const from = new Date(String(req.query.from || ""));
  const to = new Date(String(req.query.to || ""));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    res.status(400).json({ error: "from and to are required ISO dates" }); return;
  }

  const conds = [
    eq(servicesBookingsTable.businessId, businessId),
    gte(servicesBookingsTable.startsAt, from),
    lte(servicesBookingsTable.startsAt, to),
  ];
  if (req.query.staffId) {
    conds.push(eq(servicesBookingsTable.staffId, Number(req.query.staffId)));
  }

  const bookings = await db.select().from(servicesBookingsTable)
    .where(and(...conds))
    .orderBy(asc(servicesBookingsTable.startsAt));

  const excConds = [
    eq(servicesAvailabilityExceptionsTable.businessId, businessId),
    gte(servicesAvailabilityExceptionsTable.endAt, from),
    lte(servicesAvailabilityExceptionsTable.startAt, to),
  ];
  if (req.query.staffId) {
    excConds.push(or(
      isNull(servicesAvailabilityExceptionsTable.staffId),
      eq(servicesAvailabilityExceptionsTable.staffId, Number(req.query.staffId)),
    )!);
  }
  const blocks = await db.select().from(servicesAvailabilityExceptionsTable).where(and(...excConds));

  res.json({
    bookings: bookings.map((r) => shapeBooking(r, { includePrivateAddress: true })),
    blocks,
  });
});

router.post("/services/center/:businessId/bookings/manual", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessServicesCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const body = req.body ?? {};
  const offeringId = Number(body.offeringId);
  const startsAt = new Date(String(body.startsAt || ""));
  if (!Number.isFinite(offeringId) || Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "offeringId and startsAt are required" }); return;
  }

  // Manual bookings may target an existing customer userId or create under owner as placeholder.
  const customerId = body.customerId != null ? Number(body.customerId) : req.userId!;
  const paymentMode = String(body.paymentMode || "pay_at_location") as "full" | "deposit" | "pay_at_location";

  try {
    const result = await createBookingCore({
      customerId,
      businessId,
      offeringId,
      staffId: body.staffId != null ? Number(body.staffId) : null,
      serviceLocation: String(body.serviceLocation || "at_business"),
      startsAt,
      customerName: body.customerName != null ? String(body.customerName).slice(0, 120) : null,
      customerPhone: body.customerPhone != null ? String(body.customerPhone).slice(0, 40) : null,
      customerNotes: String(body.customerNotes || "").slice(0, 2000),
      customerAddress: body.customerAddress != null ? String(body.customerAddress).slice(0, 500) : null,
      customerAddressInstructions: body.customerAddressInstructions != null
        ? String(body.customerAddressInstructions).slice(0, 500)
        : null,
      customerLatitude: body.customerLatitude != null ? Number(body.customerLatitude) : null,
      customerLongitude: body.customerLongitude != null ? Number(body.customerLongitude) : null,
      estimatedTravelMinutes: body.estimatedTravelMinutes != null
        ? Math.max(0, Math.floor(Number(body.estimatedTravelMinutes)))
        : null,
      paymentMode,
      idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : null,
      actorId: req.userId!,
      manual: true,
      storeNativeUserAgent: req.get("user-agent"),
    });
    res.status(201).json({
      booking: shapeBooking(result.booking, { includePrivateAddress: true }),
      payment: result.payment,
    });
  } catch (err: any) {
    const code = String(err?.message || err);
    if (code === ANDROID_DIGITAL_PURCHASE_UNAVAILABLE) {
      res.status(403).json({
        error: "Digital service payments are unavailable in this app.",
        code: ANDROID_DIGITAL_PURCHASE_UNAVAILABLE,
        paymentPolicy: "digital_goods_review_required",
      });
      return;
    }
    const map: Record<string, [number, string]> = {
      BUSINESS_NOT_FOUND: [404, "Business not found"],
      SERVICE_NOT_FOUND: [404, "Service not found"],
      LOCATION_UNSUPPORTED: [400, "Service is not offered at that location"],
      PRO_NOT_FOUND: [404, "Staff not found"],
      SLOT_TAKEN: [409, "That time slot is no longer available"],
      DEPOSIT_NOT_OFFERED: [400, "This service does not require a deposit"],
    };
    const hit = map[code];
    if (hit) { res.status(hit[0]).json({ error: hit[1] }); return; }
    throw err;
  }
});

router.post("/services/center/:businessId/blocks", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessServicesCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const body = req.body ?? {};
  const startAt = new Date(String(body.startAt || ""));
  const endAt = new Date(String(body.endAt || ""));
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
    res.status(400).json({ error: "Valid startAt and endAt are required" }); return;
  }

  const [created] = await db.insert(servicesAvailabilityExceptionsTable).values({
    businessId,
    staffId: body.staffId != null ? Number(body.staffId) : null,
    exceptionType: String(body.exceptionType || "block"),
    startAt,
    endAt,
    note: String(body.note || "").slice(0, 500),
    createdBy: req.userId!,
  }).returning();

  res.status(201).json({ block: created });
});

/* ─── FAVORITES / RECENT ─────────────────────────────────────────────────── */

router.post("/services/favorites/businesses/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [biz] = await db.select().from(servicesBusinessesTable).where(eq(servicesBusinessesTable.id, id)).limit(1);
  if (!biz || !isPubliclyVisibleModulePublication({ status: biz.status }) || biz.catalogOnly) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  try {
    await db.insert(servicesFavoritesTable).values({
      userId: req.userId!,
      businessId: id,
    });
  } catch {
    // unique — already favorited
  }
  res.status(201).json({ ok: true });
});

router.delete("/services/favorites/businesses/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  await db.delete(servicesFavoritesTable).where(and(
    eq(servicesFavoritesTable.userId, req.userId!),
    eq(servicesFavoritesTable.businessId, id),
  ));
  res.json({ ok: true });
});

router.get("/services/favorites", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const favs = await db.select().from(servicesFavoritesTable)
    .where(eq(servicesFavoritesTable.userId, req.userId!))
    .orderBy(desc(servicesFavoritesTable.createdAt))
    .limit(100);
  const bizIds = favs.map((f) => f.businessId).filter((x): x is number => x != null);
  let businesses: Array<ReturnType<typeof shapePublicBusiness>> = [];
  if (bizIds.length) {
    const rows = await db.select().from(servicesBusinessesTable)
      .where(and(inArray(servicesBusinessesTable.id, bizIds),
        sql`EXISTS (SELECT 1 FROM services_offerings so WHERE so.business_id=${servicesBusinessesTable.id} AND so.status='active' AND so.review_status='approved')`));
    businesses = rows
      .filter((r) => isServicesBusinessPubliclyVisible(r)&&(r.serviceDomain==="digital"||allowsLocalCountry(r.country,req.user?.country)))
      .map((r) => shapePublicBusiness(r));
  }
  res.json({ favorites: favs, businesses });
});

router.post("/services/recently-viewed/:businessId", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!biz) { res.status(404).json({ error: "Business not found" }); return; }

  await db.execute(sql`
    INSERT INTO services_recently_viewed (user_id, business_id, viewed_at)
    VALUES (${req.userId!}, ${businessId}, NOW())
    ON CONFLICT (user_id, business_id)
    DO UPDATE SET viewed_at = NOW()
  `);
  res.json({ ok: true });
});

router.get("/services/recently-viewed", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(servicesRecentlyViewedTable)
    .where(eq(servicesRecentlyViewedTable.userId, req.userId!))
    .orderBy(desc(servicesRecentlyViewedTable.viewedAt))
    .limit(30);
  const bizIds = rows.map((r) => r.businessId);
  let businesses: Array<ReturnType<typeof shapePublicBusiness>> = [];
  if (bizIds.length) {
    const bizRows = await db.select().from(servicesBusinessesTable)
      .where(and(inArray(servicesBusinessesTable.id, bizIds),
        sql`EXISTS (SELECT 1 FROM services_offerings so WHERE so.business_id=${servicesBusinessesTable.id} AND so.status='active' AND so.review_status='approved')`));
    const map = new Map(bizRows.map((b) => [b.id, b]));
    businesses = bizIds
      .map((id) => map.get(id))
      .filter((b): b is NonNullable<typeof b> => !!b && isServicesBusinessPubliclyVisible(b)&&(b.serviceDomain==="digital"||allowsLocalCountry(b.country,req.user?.country)))
      .map((b) => shapePublicBusiness(b));
  }
  res.json({ recentlyViewed: businesses });
});

/* ─── REVIEWS ────────────────────────────────────────────────────────────── */

router.post("/services/bookings/:id/review", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }
  if (appt.customerId !== req.userId) {
    res.status(403).json({ error: "Only the customer can review this booking" }); return;
  }
  if (appt.status !== "completed") {
    res.status(400).json({ error: "Only completed bookings can be reviewed" }); return;
  }

  const [existing] = await db.select().from(servicesReviewsTable)
    .where(eq(servicesReviewsTable.bookingId, id)).limit(1);
  if (existing) {
    res.status(409).json({ error: "This booking already has a review" }); return;
  }

  const body = req.body ?? {};
  const overallRating = Math.min(5, Math.max(1, Math.floor(Number(body.overallRating) || 0)));
  if (!overallRating) {
    res.status(400).json({ error: "overallRating (1-5) is required" }); return;
  }

  const [created] = await db.insert(servicesReviewsTable).values({
    bookingId: id,
    businessId: appt.businessId,
    staffId: appt.staffId,
    customerId: req.userId!,
    overallRating,
    serviceQuality: body.serviceQuality != null ? Math.min(5, Math.max(1, Number(body.serviceQuality))) : null,
    professionalism: body.professionalism != null ? Math.min(5, Math.max(1, Number(body.professionalism))) : null,
    punctuality: body.punctuality != null ? Math.min(5, Math.max(1, Number(body.punctuality))) : null,
    cleanliness: body.cleanliness != null ? Math.min(5, Math.max(1, Number(body.cleanliness))) : null,
    comment: String(body.comment || "").slice(0, 4000),
    photos: Array.isArray(body.photos) ? body.photos.map(String).slice(0, 6) : [],
    status: "published",
  }).returning();

  // Recompute business avg
  const [agg] = await db.select({
    avg: sql<number>`coalesce(avg(${servicesReviewsTable.overallRating}), 0)::float`,
    count: sql<number>`count(*)::int`,
  }).from(servicesReviewsTable).where(and(
    eq(servicesReviewsTable.businessId, appt.businessId),
    eq(servicesReviewsTable.status, "published"),
  ));
  await db.update(servicesBusinessesTable).set({
    avgRating: Number(agg?.avg || 0),
    ratingCount: agg?.count || 0,
    updatedAt: new Date(),
  }).where(eq(servicesBusinessesTable.id, appt.businessId));

  if (appt.staffId != null) {
    const [proAgg] = await db.select({
      avg: sql<number>`coalesce(avg(${servicesReviewsTable.overallRating}), 0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(servicesReviewsTable).where(and(
      eq(servicesReviewsTable.staffId, appt.staffId),
      eq(servicesReviewsTable.status, "published"),
    ));
    await db.update(servicesStaffTable).set({
      avgRating: Number(proAgg?.avg || 0),
      ratingCount: proAgg?.count || 0,
      updatedAt: new Date(),
    }).where(eq(servicesStaffTable.id, appt.staffId));
  }

  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, appt.businessId)).limit(1);
  if (biz) {
    await notify(biz.ownerId, {
      businessId: biz.id,
      bookingId: id,
      type: "new_review",
      title: "New review received",
      body: `${overallRating}/5 — ${String(body.comment || "").slice(0, 120)}`,
      href: `/services/center/${biz.id}`,
    });
  }

  res.status(201).json({ review: created });
});

router.post("/services/reviews/:id/reply", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [review] = await db.select().from(servicesReviewsTable)
    .where(eq(servicesReviewsTable.id, id)).limit(1);
  if (!review) { res.status(404).json({ error: "Not found" }); return; }
  const business = await loadOwnerBusiness(req.userId!, review.businessId);
  if (!business && !isStaff(req.user)) {
    res.status(403).json({ error: "Only the business owner can reply" }); return;
  }
  const reply = String(req.body?.reply || req.body?.ownerReply || "").trim().slice(0, 2000);
  if (!reply) { res.status(400).json({ error: "reply is required" }); return; }

  const [updated] = await db.update(servicesReviewsTable).set({
    ownerReply: reply,
    ownerRepliedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(servicesReviewsTable.id, id)).returning();

  await notify(review.customerId, {
    businessId: review.businessId,
    type: "review_reply",
    title: "Business replied to your review",
    body: reply.slice(0, 160),
    href: `/services/businesses/${review.businessId}`,
  });

  res.json({ review: updated });
});

/* ─── MESSAGING ──────────────────────────────────────────────────────────── */

router.post("/services/conversations", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const businessId = Number(body.businessId);
  if (!Number.isFinite(businessId)) {
    res.status(400).json({ error: "businessId is required" }); return;
  }
  const [business] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!business) { res.status(404).json({ error: "Business not found" }); return; }
  if (!canViewUnpublishedServicesBusiness(business, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (Number(req.userId) === Number(business.ownerId)) {
    res.status(400).json({ error: "Cannot message your own business", code: "SELF_INTERACTION_NOT_ALLOWED" }); return;
  }

  const sellerId = business.ownerId;
  const bookingId = body.bookingId != null ? Number(body.bookingId) : null;
  const offeringIdRaw = body.offeringId ?? body.serviceId;
  const offeringId = offeringIdRaw != null && offeringIdRaw !== ""
    ? Number(offeringIdRaw)
    : null;

  let offering: typeof servicesOfferingsTable.$inferSelect | null = null;
  if (offeringId != null && Number.isFinite(offeringId)) {
    const [row] = await db.select().from(servicesOfferingsTable).where(and(
      eq(servicesOfferingsTable.id, offeringId),
      eq(servicesOfferingsTable.businessId, businessId),
    )).limit(1);
    if (!row || !canViewServicesOfferingItem(row, req.userId, req.user, business.ownerId) || (row.serviceLocation !== "remote" && !allowsLocalCountry(business.country, req.user?.country))) {
      res.status(404).json({ error: "Service offering not found" }); return;
    }
    offering = row;
  }

  // Home-service chat requires approved customer identity (server-side only).
  {
    const selectedLocation = body.serviceLocation != null ? String(body.serviceLocation) : null;
    // Only gate when the offering/business implies home, or the customer selected home.
    const needsHomeCheck =
      isHomeServiceLocation(selectedLocation)
      || isHomeServiceLocation(offering?.serviceLocation)
      || (
        !offering
        && isHomeServiceLocation(business.serviceLocationMode)
        && String(business.serviceLocationMode || "").toLowerCase() !== "both"
      );
    if (needsHomeCheck) {
      const access = await evaluateCustomerHomeServiceAccess({
        userId: req.userId!,
        storedLocation: offering?.serviceLocation || business.serviceLocationMode,
        selectedLocation: selectedLocation || offering?.serviceLocation || "at_customer",
      });
      if (!access.allowed) {
        res.status(403).json(customerIdentityRequiredPayload(access));
        return;
      }
    }
  }

  const [existing] = await db.select().from(conversationsTable).where(and(
    eq(conversationsTable.servicesBusinessId, businessId),
    eq(conversationsTable.buyerId, req.userId!),
    eq(conversationsTable.sellerId, sellerId),
    eq(conversationsTable.conversationType, "services"),
  )).limit(1);

  let conversationId = existing?.id ?? 0;
  let createdConversation = false;
  if (!conversationId) {
    const [conv] = await db.insert(conversationsTable).values({
      listingId: null,
      restaurantId: null,
      servicesBusinessId: businessId,
      buyerId: req.userId!,
      sellerId,
      conversationType: "services",
    }).returning();
    conversationId = conv.id;
    createdConversation = true;
  }

  // Seed a durable service reference card once per offering (or business-only card).
  let cardInserted = false;
  const card = buildServicesCardPayload({
    businessId: business.id,
    offeringId: offering?.id ?? null,
    title: offering?.name || business.name,
    image: offering?.imageUrl || business.logoUrl || business.coverUrl || null,
    businessName: business.name,
    // Only emit a real price — never invent one for quote-only offerings.
    price: offering && offering.priceType !== "quote" && offering.priceMinor > 0
      ? fromMinorUnits(offering.priceMinor, offering.currency || business.currency)
      : null,
    currency: offering?.currency || business.currency || null,
    priceType: offering?.priceType || null,
    serviceLocation: offering?.serviceLocation || business.serviceLocationMode || null,
  });
  const cardContent = serializeServicesCard(card);
  const cardPreview = servicesCardPreview(card);
  const clientMessageId = servicesCardClientMessageId(business.id, offering?.id ?? null);
  const legacyMarker = `[services:${business.id}${offering ? `:${offering.id}` : ""}]`;

  const [existingCard] = await db
    .select({ id: messagesTable.id })
    .from(messagesTable)
    .where(and(
      eq(messagesTable.conversationId, conversationId),
      eq(messagesTable.isDeleted, false),
      sql`(
        ${messagesTable.clientMessageId} = ${clientMessageId}
        OR ${messagesTable.content} ILIKE ${`%${legacyMarker}%`}
        OR (
          ${messagesTable.messageType} = ${SERVICES_CARD_MESSAGE_TYPE}
          AND ${messagesTable.content} ILIKE ${`%"businessId":${business.id}%`}
          AND (
            ${offering?.id != null
              ? sql`${messagesTable.content} ILIKE ${`%"offeringId":${offering.id}%`}`
              : sql`${messagesTable.content} ILIKE ${'%"offeringId":null%'}`}
          )
        )
      )`,
    ))
    .limit(1);

  if (!existingCard) {
    const [msg] = await db.insert(messagesTable).values({
      conversationId,
      senderId: req.userId!,
      content: cardContent,
      messageType: SERVICES_CARD_MESSAGE_TYPE,
      imageUrl: card.image,
      mediaUrl: card.image,
      clientMessageId,
    }).onConflictDoNothing().returning();

    if (msg) {
      cardInserted = true;
      await db.update(conversationsTable).set({
        lastMessage: cardPreview,
        lastMessageAt: msg.createdAt,
      }).where(eq(conversationsTable.id, conversationId));

      const [sender] = await db.select({
        id: usersTable.id,
        name: usersTable.name,
        avatar: usersTable.avatar,
        isAdmin: usersTable.isAdmin,
        isSuperAdmin: usersTable.isSuperAdmin,
      }).from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);

      try {
        emitNewMessage(conversationId, {
          id: msg.id,
          conversationId,
          senderId: req.userId!,
          senderName: publicDisplayName(sender?.name),
          senderAvatar: sender?.avatar ?? null,
          senderIsAdmin: !!(sender?.isAdmin || sender?.isSuperAdmin),
          content: msg.content,
          messageType: msg.messageType,
          mediaUrl: msg.mediaUrl ?? null,
          imageUrl: msg.imageUrl ?? null,
          isRead: false,
          isListened: false,
          isDeleted: false,
          clientMessageId: msg.clientMessageId ?? null,
          createdAt: msg.createdAt.toISOString(),
        });
        emitConvUpdate(conversationId, {
          lastMessage: cardPreview,
          lastMessageAt: msg.createdAt.toISOString(),
        });
      } catch {
        /* socket optional */
      }
    }
  }

  const [otherUser] = await db.select().from(usersTable).where(eq(usersTable.id, sellerId)).limit(1);
  const [fresh] = await db.select().from(conversationsTable)
    .where(eq(conversationsTable.id, conversationId)).limit(1);

  res.status(createdConversation ? 201 : 200).json({
    id: conversationId,
    listingId: null,
    restaurantId: null,
    bookingId,
    listingTitle: SERVICES_INBOX_LABEL,
    listingImage: business.logoUrl || business.coverUrl || null,
    listingPrice: card.price ?? 0,
    listingIsVideoOnly: false,
    servicesBusinessId: business.id,
    servicesBusinessName: business.name,
    conversationType: "services" as const,
    offeringId: offering?.id ?? null,
    cardInserted,
    otherUserId: sellerId,
    otherUserName: publicDisplayName(otherUser?.name, ""),
    otherUserAvatar: otherUser?.avatar ?? null,
    lastMessage: fresh?.lastMessage ?? null,
    lastMessageAt: fresh?.lastMessageAt?.toISOString() ?? null,
    unreadCount: 0,
  });
});

/* ─── REPORTS ────────────────────────────────────────────────────────────── */

router.post("/services/reports", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const reason = String(body.reason || "").trim().slice(0, 200);
  if (!reason) { res.status(400).json({ error: "reason is required" }); return; }

  const [created] = await db.insert(servicesReportsTable).values({
    reporterId: req.userId!,
    businessId: body.businessId != null ? Number(body.businessId) : null,
    staffId: body.staffId != null ? Number(body.staffId) : null,
    reviewId: body.reviewId != null ? Number(body.reviewId) : null,
    portfolioItemId: body.portfolioItemId != null ? Number(body.portfolioItemId) : null,
    bookingId: body.bookingId != null ? Number(body.bookingId) : null,
    reason,
    details: String(body.details || "").slice(0, 4000),
    status: "open",
  }).returning();

  res.status(201).json({ report: created });
});

/* ─── ADMIN ──────────────────────────────────────────────────────────────── */

router.get("/services/admin/overview", requireAuth, requireSuperAdmin, async (_req, res) => {
  const [bizCounts] = await db.select({
    total: sql<number>`count(*)::int`,
    approved: sql<number>`count(*) FILTER (WHERE status = 'approved')::int`,
    submitted: sql<number>`count(*) FILTER (WHERE status IN ('submitted', 'under_review'))::int`,
    suspended: sql<number>`count(*) FILTER (WHERE status = 'suspended')::int`,
  }).from(servicesBusinessesTable);

  const [apptCounts] = await db.select({
    total: sql<number>`count(*)::int`,
    completed: sql<number>`count(*) FILTER (WHERE status = 'completed')::int`,
    pending: sql<number>`count(*) FILTER (WHERE status IN ('requested','pending_confirmation'))::int`,
  }).from(servicesBookingsTable);

  const [reportCounts] = await db.select({
    open: sql<number>`count(*) FILTER (WHERE status = 'open')::int`,
  }).from(servicesReportsTable);

  res.json({
    businesses: bizCounts,
    bookings: apptCounts,
    openReports: reportCounts?.open ?? 0,
    publicLaunch: SERVICES_PUBLIC_LAUNCH,
  });
});

router.get("/services/admin/businesses", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const status = String(req.query.status || "").trim();
  const conds = status
    ? [eq(servicesBusinessesTable.status, status)]
    : [];
  const rows = await db.select().from(servicesBusinessesTable)
    .where(conds.length ? and(...conds) : sql`true`)
    .orderBy(desc(servicesBusinessesTable.updatedAt))
    .limit(200);
  res.json({ businesses: rows.map(shapeOwnerBusiness) });
});

router.post("/services/admin/businesses/:id/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, id)).limit(1);
  if (!biz) { res.status(404).json({ error: "Not found" }); return; }

  const decision = String(req.body?.decision || req.body?.action || "").trim().toLowerCase();
  const notes = String(req.body?.notes || req.body?.reason || "").slice(0, 2000);
  const patch: Partial<typeof servicesBusinessesTable.$inferInsert> = {
    updatedAt: new Date(),
    adminNotes: notes || biz.adminNotes,
  };

  switch (decision) {
    case "approve":
      Object.assign(patch, approveModuleReviewFields());
      patch.status = "approved";
      patch.suspendedAt = null;
      patch.suspensionReason = null;
      break;
    case "reject": {
      const cur = String(biz.status || "").toLowerCase();
      if (cur !== "under_review" && cur !== "approved" && cur !== "submitted") {
        res.status(400).json({ error: "Can only reject a business that is under review or approved" });
        return;
      }
      if (!notes.trim()) {
        res.status(400).json({ error: "Rejection reason is required" });
        return;
      }
      Object.assign(patch, rejectModuleReviewFields({ reason: notes, rejectedBy: req.userId! }));
      break;
    }
    case "additional_info":
      patch.status = "additional_info_required";
      break;
    case "suspend":
      patch.status = "suspended";
      patch.suspendedAt = new Date();
      patch.suspensionReason = notes || "Suspended by admin";
      break;
    case "reactivate":
      patch.status = "approved";
      patch.publishedAt = biz.publishedAt ?? new Date();
      patch.suspendedAt = null;
      patch.suspensionReason = null;
      break;
    case "under_review":
      patch.status = "under_review";
      break;
    default:
      res.status(400).json({
        error: "Invalid decision",
        allowed: ["approve", "reject", "additional_info", "suspend", "reactivate", "under_review"],
      });
      return;
  }

  const [updated] = await db.update(servicesBusinessesTable).set(patch)
    .where(eq(servicesBusinessesTable.id, id)).returning();

  await writeAudit({
    actorId: req.userId!,
    businessId: id,
    action: `admin_${decision}`,
    entityType: "business",
    entityId: id,
    meta: { notes },
  });
  await logAdminAction(req, {
    actionType: `services_business_${decision}`,
    actionCategory: "moderation",
    description: `Services business #${id} (${updated.name}) -> ${decision}`,
    targetType: "services_business",
    targetId: id,
    targetName: updated.name,
    beforeState: { status: biz.status },
    afterState: { status: updated.status },
    riskLevel: decision === "suspend" ? "high" : "medium",
  });

  await notify(biz.ownerId, {
    businessId: id,
    type: "admin_decision",
    title: `Flexa Services application: ${decision}`,
    body: notes || `Your business status is now ${patch.status}`,
    href: "/services/my-businesses",
  });

  res.json({ business: shapeOwnerBusiness(updated) });
});

router.get("/services/admin/categories", requireAuth, requireSuperAdmin, async (_req, res) => {
  await ensureDefaultCategories();
  const rows = await db.select().from(servicesCategoriesTable)
    .orderBy(asc(servicesCategoriesTable.sortOrder), asc(servicesCategoriesTable.id));
  res.json({ categories: rows });
});

router.put("/services/admin/categories", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const items = Array.isArray(req.body?.categories) ? req.body.categories : [];
  if (!items.length) { res.status(400).json({ error: "categories array required" }); return; }

  const saved = [];
  for (const item of items.slice(0, 200)) {
    const id = item.id != null ? Number(item.id) : null;
    const payload = {
      kind: String(item.kind || "service"),
      slug: String(item.slug || slugify(item.nameEn || "category")),
      nameEn: String(item.nameEn || "").slice(0, 120),
      nameFr: item.nameFr != null ? String(item.nameFr) : null,
      nameHt: item.nameHt != null ? String(item.nameHt) : null,
      nameEs: item.nameEs != null ? String(item.nameEs) : null,
      descriptionEn: String(item.descriptionEn || ""),
      imageUrl: item.imageUrl != null ? String(item.imageUrl) : null,
      parentId: item.parentId != null ? Number(item.parentId) : null,
      sortOrder: Math.floor(Number(item.sortOrder) || 0),
      isActive: item.isActive !== false,
      updatedAt: new Date(),
    };
    if (!payload.nameEn) continue;
    if (id) {
      const [row] = await db.update(servicesCategoriesTable).set(payload)
        .where(eq(servicesCategoriesTable.id, id)).returning();
      if (row) saved.push(row);
    } else {
      const [row] = await db.insert(servicesCategoriesTable).values(payload).returning();
      saved.push(row);
    }
  }
  await logAdminAction(req, {
    actionType: "services_categories_update",
    actionCategory: "system",
    description: `Updated ${saved.length} Flexa Services categories`,
    targetType: "services_category",
    riskLevel: "low",
  });
  res.json({ categories: saved });
});

router.get("/services/admin/countries", requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(servicesCountryAvailabilityTable)
    .orderBy(asc(servicesCountryAvailabilityTable.countryCode));
  res.json({ countries: rows });
});

router.put("/services/admin/countries", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const items = Array.isArray(req.body?.countries) ? req.body.countries : (
    req.body?.countryCode ? [req.body] : []
  );
  if (!items.length) { res.status(400).json({ error: "countries array or countryCode required" }); return; }

  const saved = [];
  for (const item of items.slice(0, 100)) {
    const countryCode = String(item.countryCode || "").trim().toUpperCase();
    if (!countryCode) continue;
    const [existing] = await db.select().from(servicesCountryAvailabilityTable)
      .where(eq(servicesCountryAvailabilityTable.countryCode, countryCode)).limit(1);
    const payload = {
      enabled: typeof item.enabled === "boolean" ? item.enabled : (existing?.enabled ?? false),
      status: String(item.status || existing?.status || "under_review"),
      notes: item.notes != null ? String(item.notes) : (existing?.notes ?? ""),
      updatedBy: req.userId!,
      updatedAt: new Date(),
    };
    if (existing) {
      const [row] = await db.update(servicesCountryAvailabilityTable).set(payload)
        .where(eq(servicesCountryAvailabilityTable.id, existing.id)).returning();
      saved.push(row);
    } else {
      const [row] = await db.insert(servicesCountryAvailabilityTable).values({
        countryCode,
        ...payload,
      }).returning();
      saved.push(row);
    }
  }
  await logAdminAction(req, {
    actionType: "services_countries_update",
    actionCategory: "system",
    description: `Updated ${saved.length} Flexa Services country rules`,
    targetType: "services_country",
    metadata: { codes: saved.map((c) => c.countryCode) },
    riskLevel: "medium",
  });
  res.json({ countries: saved });
});

router.get("/services/admin/reports", requireAuth, requireSuperAdmin, async (req, res) => {
  const status = String(req.query.status || "").trim();
  const conds = status ? [eq(servicesReportsTable.status, status)] : [];
  const rows = await db.select().from(servicesReportsTable)
    .where(conds.length ? and(...conds) : sql`true`)
    .orderBy(desc(servicesReportsTable.createdAt))
    .limit(200);
  res.json({ reports: rows });
});

router.patch("/services/admin/reports/:id/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || req.body?.status || "").trim().toLowerCase();
  if (!["resolved", "dismissed", "reviewing", "open"].includes(decision)) {
    res.status(400).json({ error: "decision must be resolved|dismissed|reviewing|open" });
    return;
  }
  const [updated] = await db.update(servicesReportsTable).set({
    status: decision,
    resolvedBy: ["resolved", "dismissed"].includes(decision) ? req.userId! : null,
    resolvedAt: ["resolved", "dismissed"].includes(decision) ? new Date() : null,
  }).where(eq(servicesReportsTable.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await writeAudit({
    actorId: req.userId!,
    businessId: updated.businessId ?? null,
    action: "report_decided",
    entityType: "report",
    entityId: id,
    meta: { decision },
  });
  await logAdminAction(req, {
    actionType: "services_report_decided",
    actionCategory: "report",
    description: `Services report #${id} -> ${decision}`,
    targetType: "services_report",
    targetId: id,
    afterState: { status: decision },
    riskLevel: "low",
  });
  res.json({ report: updated });
});

router.get("/services/admin/audit", requireAuth, requireSuperAdmin, async (req, res) => {
  const businessId = req.query.businessId != null ? Number(req.query.businessId) : null;
  const conds = businessId != null && Number.isFinite(businessId)
    ? [eq(servicesAuditLogsTable.businessId, businessId)]
    : [];
  const rows = await db.select().from(servicesAuditLogsTable)
    .where(conds.length ? and(...conds) : sql`true`)
    .orderBy(desc(servicesAuditLogsTable.createdAt))
    .limit(200);
  res.json({ logs: rows });
});

/* ─── QUOTES ─────────────────────────────────────────────────────────────── */

/** Open / reuse Flexa chat so the quote request appears in the existing inbox. */
async function seedServicesQuoteConversation(input: {
  business: typeof servicesBusinessesTable.$inferSelect;
  customerId: number;
  quoteId: number;
  offeringId: number | null;
  title: string;
  description: string;
}): Promise<number | null> {
  try {
    const sellerId = input.business.ownerId;
    const [existing] = await db.select().from(conversationsTable).where(and(
      eq(conversationsTable.servicesBusinessId, input.business.id),
      eq(conversationsTable.buyerId, input.customerId),
      eq(conversationsTable.sellerId, sellerId),
      eq(conversationsTable.conversationType, "services"),
    )).limit(1);

    let conversationId = existing?.id ?? 0;
    if (!conversationId) {
      const [conv] = await db.insert(conversationsTable).values({
        listingId: null,
        restaurantId: null,
        servicesBusinessId: input.business.id,
        buyerId: input.customerId,
        sellerId,
        conversationType: "services",
      }).returning();
      conversationId = conv.id;
    }

    const clientMessageId = `services-quote-${input.quoteId}`;
    const [dup] = await db.select({ id: messagesTable.id }).from(messagesTable).where(and(
      eq(messagesTable.conversationId, conversationId),
      eq(messagesTable.clientMessageId, clientMessageId),
    )).limit(1);
    if (dup) return conversationId;

    const content = [
      `Quote request #${input.quoteId}`,
      input.title ? `Title: ${input.title}` : "",
      input.description ? input.description.slice(0, 1500) : "",
    ].filter(Boolean).join("\n");

    const [msg] = await db.insert(messagesTable).values({
      conversationId,
      senderId: input.customerId,
      content,
      messageType: "text",
      clientMessageId,
    }).onConflictDoNothing().returning();

    if (msg) {
      const preview = `Quote #${input.quoteId}: ${input.title || "Request"}`.slice(0, 160);
      await db.update(conversationsTable).set({
        lastMessage: preview,
        lastMessageAt: msg.createdAt,
      }).where(eq(conversationsTable.id, conversationId));
      try {
        emitNewMessage(conversationId, {
          id: msg.id,
          conversationId,
          senderId: input.customerId,
          senderName: "",
          senderAvatar: null,
          senderIsAdmin: false,
          content: msg.content,
          messageType: msg.messageType,
          mediaUrl: null,
          imageUrl: null,
          isRead: false,
          isListened: false,
          isDeleted: false,
          clientMessageId: msg.clientMessageId ?? null,
          createdAt: msg.createdAt.toISOString(),
        });
        emitConvUpdate(conversationId, {
          lastMessage: preview,
          lastMessageAt: msg.createdAt.toISOString(),
        });
      } catch {
        /* socket optional */
      }
    }
    return conversationId;
  } catch {
    return null;
  }
}

function shapeQuote(row: typeof servicesQuotesTable.$inferSelect) {
  return {
    id: row.id,
    businessId: row.businessId,
    customerId: row.customerId,
    offeringId: row.offeringId,
    staffId: row.staffId,
    bookingId: row.bookingId,
    status: row.status,
    title: row.title,
    description: row.description,
    customerNotes: row.customerNotes,
    businessNotes: row.businessNotes,
    serviceLocation: row.serviceLocation,
    customerAddress: row.customerAddress,
    customerLatitude: row.customerLatitude,
    customerLongitude: row.customerLongitude,
    proposedPriceMinor: row.proposedPriceMinor,
    proposedPrice: row.proposedPriceMinor != null
      ? fromMinorUnits(row.proposedPriceMinor, row.currency)
      : null,
    currency: row.currency,
    estimatedDurationMinutes: row.estimatedDurationMinutes,
    priceType: row.priceType,
    depositMinor: row.depositMinor,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    respondedAt: row.respondedAt?.toISOString() ?? null,
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    rejectedAt: row.rejectedAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason,
    categorySlug: (row as any).categorySlug ?? null,
    requestAttributes: (row as any).requestAttributes ?? {},
    formSchemaVersion: (row as any).formSchemaVersion ?? SERVICES_FORM_SCHEMA_VERSION,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

router.post("/services/quotes", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const businessId = Number(body.businessId);
  if (!Number.isFinite(businessId)) {
    res.status(400).json({ error: "businessId is required" }); return;
  }
  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, businessId)).limit(1);
  if (!biz || !isServicesBusinessPubliclyVisible(biz)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (Number(biz.ownerId) === Number(req.userId)) {
    res.status(400).json({ error: "Cannot request a quote from your own business" }); return;
  }

  const offeringId = body.offeringId != null || body.serviceId != null
    ? Number(body.offeringId ?? body.serviceId)
    : null;
  let offeringPriceType = String(body.priceType || "quote");
  let offeringLocation = String(body.serviceLocation || "at_customer");
  if (offeringId != null && Number.isFinite(offeringId)) {
    const [offering] = await db.select().from(servicesOfferingsTable).where(and(
      eq(servicesOfferingsTable.id, offeringId),
      eq(servicesOfferingsTable.businessId, businessId),
      eq(servicesOfferingsTable.status, "active"),
      eq(servicesOfferingsTable.reviewStatus,"approved"),
    )).limit(1);
    if (!offering || (offering.serviceLocation !== "remote" && !allowsLocalCountry(biz.country,req.user?.country))) { res.status(404).json({ error: "Offering not found" }); return; }
    offeringPriceType = offering.priceType || offeringPriceType;
    offeringLocation = offering.serviceLocation || offeringLocation;
  }

  if (isHomeServiceLocation(offeringLocation) || isHomeServiceLocation(body.serviceLocation)) {
    const access = await evaluateCustomerHomeServiceAccess({
      userId: req.userId!,
      storedLocation: offeringLocation,
      selectedLocation: String(body.serviceLocation || offeringLocation),
    });
    if (!access.allowed) {
      res.status(403).json(customerIdentityRequiredPayload(access));
      return;
    }
  }

  // Clients should send idempotencyKey so double-tap / offline retry returns the same quote.
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 120) : null;
  if (idempotencyKey) {
    const [existing] = await db.select().from(servicesQuotesTable)
      .where(eq(servicesQuotesTable.idempotencyKey, idempotencyKey)).limit(1);
    if (existing) {
      const conversationId = await seedServicesQuoteConversation({
        business: biz,
        customerId: req.userId!,
        quoteId: existing.id,
        offeringId: existing.offeringId,
        title: existing.title || "",
        description: existing.description || existing.customerNotes || "",
      });
      res.status(200).json({ quote: shapeQuote(existing), deduped: true, conversationId });
      return;
    }
  }

  const requestCategorySlug = resolveOfficialCategorySlug(body.categorySlug)
    || resolveOfficialCategorySlug(body.primaryCategorySlug);
  if (body.categorySlug != null && body.categorySlug !== "" && !requestCategorySlug) {
    res.status(400).json({ error: "Unknown category", code: "UNKNOWN_CATEGORY" }); return;
  }
  const requestAttrsRaw = (body.requestAttributes && typeof body.requestAttributes === "object" && !Array.isArray(body.requestAttributes))
    ? body.requestAttributes as Record<string, unknown>
    : (body.categoryAttributes && typeof body.categoryAttributes === "object" && !Array.isArray(body.categoryAttributes))
      ? body.categoryAttributes as Record<string, unknown>
      : {};
  let requestAttributes: Record<string, unknown> = {};
  let requestSchemaVersion = SERVICES_FORM_SCHEMA_VERSION;
  if (requestCategorySlug && (Object.keys(requestAttrsRaw).length > 0 || body.requireCategoryForm === true)) {
    const validated = validateCategoryFormPayload({
      categorySlug: requestCategorySlug,
      purpose: "request",
      attributes: requestAttrsRaw,
      allowedCurrencies: allowedCurrenciesForCountry(biz.country),
    });
    if (!validated.ok) {
      res.status(400).json({ error: "Invalid request category form", code: "CATEGORY_FORM_INVALID", details: validated.errors });
      return;
    }
    requestAttributes = validated.attributes;
    requestSchemaVersion = validated.schemaVersion;
  }
  let quoteCurrency = String(body.currency || requestAttributes.budgetCurrency || biz.currency || "USD").toUpperCase().slice(0, 3);
  try {
    quoteCurrency = validateSellerCurrency(quoteCurrency, biz.country, { fallbackToLocal: false });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Invalid currency", code: err?.code || "INVALID_CURRENCY" }); return;
  }

  const [created] = await db.insert(servicesQuotesTable).values({
    businessId,
    customerId: req.userId!,
    offeringId: offeringId != null && Number.isFinite(offeringId) ? offeringId : null,
    staffId: body.staffId != null ? Number(body.staffId) : null,
    status: "requested",
    title: String(body.title || "").trim().slice(0, 200),
    description: String(body.description || "").trim().slice(0, 4000),
    customerNotes: String(body.customerNotes || "").trim().slice(0, 2000),
    serviceLocation: String(body.serviceLocation || offeringLocation || "at_customer"),
    customerAddress: body.customerAddress ? String(body.customerAddress).slice(0, 500) : null,
    customerLatitude: body.customerLatitude != null ? Number(body.customerLatitude) : null,
    customerLongitude: body.customerLongitude != null ? Number(body.customerLongitude) : null,
    currency: quoteCurrency,
    priceType: String(body.priceType || offeringPriceType || "quote"),
    idempotencyKey,
    categorySlug: requestCategorySlug,
    requestAttributes,
    formSchemaVersion: requestSchemaVersion,
  }).returning();

  await notify(biz.ownerId, {
    businessId: biz.id,
    type: "quote_requested",
    title: "New quote request",
    body: created.title || "A customer requested a quote",
    href: `/services/center/${biz.id}/quotes`,
  });

  const conversationId = await seedServicesQuoteConversation({
    business: biz,
    customerId: req.userId!,
    quoteId: created.id,
    offeringId: created.offeringId,
    title: created.title || "",
    description: created.description || created.customerNotes || "",
  });

  res.status(201).json({
    quote: shapeQuote(created),
    conversationId,
  });
});

router.get("/services/my-quotes", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(servicesQuotesTable)
    .where(eq(servicesQuotesTable.customerId, req.userId!))
    .orderBy(desc(servicesQuotesTable.createdAt))
    .limit(100);
  res.json({ quotes: rows.map(shapeQuote) });
});

router.get("/services/center/:businessId/quotes", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessServicesCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }
  const status = String(req.query.status || "").trim();
  const conds = [eq(servicesQuotesTable.businessId, businessId)];
  if (status) conds.push(eq(servicesQuotesTable.status, status));
  const rows = await db.select().from(servicesQuotesTable)
    .where(and(...conds))
    .orderBy(desc(servicesQuotesTable.createdAt))
    .limit(200);
  res.json({ quotes: rows.map(shapeQuote) });
});

router.post("/services/quotes/:id/respond", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [quote] = await db.select().from(servicesQuotesTable)
    .where(eq(servicesQuotesTable.id, id)).limit(1);
  if (!quote) { res.status(404).json({ error: "Not found" }); return; }
  const access = await canAccessServicesCenter(req.userId!, quote.businessId, req.user);
  if (!access.ok) { res.status(403).json({ error: "Forbidden" }); return; }
  // Idempotent: already quoted → return current row
  if (quote.status === "quoted") {
    res.status(200).json({ quote: shapeQuote(quote), deduped: true }); return;
  }
  if (!canTransitionServicesQuote(quote.status, "quoted")) {
    res.status(400).json({ error: `Cannot respond from status ${quote.status}` }); return;
  }
  const body = req.body ?? {};
  const proposedPriceMinor = Math.max(0, Math.floor(Number(body.proposedPriceMinor)));
  if (!Number.isFinite(proposedPriceMinor)) {
    res.status(400).json({ error: "proposedPriceMinor is required" }); return;
  }
  const [updated] = await db.update(servicesQuotesTable).set({
    status: "quoted",
    proposedPriceMinor,
    estimatedDurationMinutes: body.estimatedDurationMinutes != null
      ? Math.max(5, Math.floor(Number(body.estimatedDurationMinutes)))
      : quote.estimatedDurationMinutes,
    depositMinor: body.depositMinor != null
      ? Math.max(0, Math.floor(Number(body.depositMinor)))
      : quote.depositMinor,
    businessNotes: body.businessNotes != null
      ? String(body.businessNotes).slice(0, 2000)
      : quote.businessNotes,
    priceType: body.priceType ? String(body.priceType) : quote.priceType,
    expiresAt: body.expiresAt ? new Date(body.expiresAt) : quote.expiresAt,
    respondedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(servicesQuotesTable.id, id)).returning();

  await notify(quote.customerId, {
    businessId: quote.businessId,
    type: "quote_responded",
    title: `Quote #${quote.id} ready`,
    body: "The business responded with a quote.",
    href: "/services/my-quotes",
  });

  res.json({ quote: shapeQuote(updated) });
});

router.post("/services/quotes/:id/accept", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [quote] = await db.select().from(servicesQuotesTable)
    .where(eq(servicesQuotesTable.id, id)).limit(1);
  if (!quote) { res.status(404).json({ error: "Not found" }); return; }
  if (quote.customerId !== req.userId && !isStaff(req.user)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  // Idempotent accept
  if (quote.status === "accepted" || quote.status === "converted_to_booking") {
    res.status(200).json({ quote: shapeQuote(quote), deduped: true, reservation: null }); return;
  }
  if (!canTransitionServicesQuote(quote.status, "accepted")) {
    res.status(400).json({ error: `Cannot accept from status ${quote.status}` }); return;
  }
  const [updated] = await db.update(servicesQuotesTable).set({
    status: "accepted",
    acceptedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(servicesQuotesTable.id, id)).returning();

  const [biz] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, quote.businessId)).limit(1);
  if (biz) {
    await notify(biz.ownerId, {
      businessId: biz.id,
      type: "quote_accepted",
      title: `Quote #${quote.id} accepted`,
      body: "The customer accepted your quote.",
      href: `/services/center/${biz.id}/quotes`,
    });
  }

  // Optional soft-hold when the customer already picked a startsAt on accept (quote→booking bridge).
  let reservation: {
    id: number;
    startsAt: string;
    endsAt: string;
    expiresAt: string;
  } | null = null;
  const startsAtRaw = String(req.body?.startsAt || "");
  const startsAt = startsAtRaw ? new Date(startsAtRaw) : null;
  if (
    startsAt
    && !Number.isNaN(startsAt.getTime())
    && quote.offeringId
    && quote.customerId === req.userId
  ) {
    const [offering] = await db.select().from(servicesOfferingsTable)
      .where(eq(servicesOfferingsTable.id, quote.offeringId)).limit(1);
    if (offering) {
      const duration = quote.estimatedDurationMinutes
        || offering.durationMinutes
        || 60;
      const endsAt = new Date(startsAt.getTime() + duration * 60_000);
      const expiresAt = new Date(Date.now() + SERVICES_SOFT_HOLD_TTL_MS);
      const holdKey = `quote-hold-${quote.id}`;
      try {
        const [held] = await db.insert(servicesBookingReservationsTable).values({
          businessId: quote.businessId,
          staffId: quote.staffId,
          offeringId: quote.offeringId,
          customerId: quote.customerId,
          startsAt,
          endsAt,
          expiresAt,
          idempotencyKey: holdKey,
        }).returning();
        reservation = {
          id: held.id,
          startsAt: held.startsAt.toISOString(),
          endsAt: held.endsAt.toISOString(),
          expiresAt: held.expiresAt.toISOString(),
        };
      } catch {
        const [existing] = await db.select().from(servicesBookingReservationsTable)
          .where(eq(servicesBookingReservationsTable.idempotencyKey, holdKey)).limit(1);
        if (existing && existing.expiresAt > new Date()) {
          reservation = {
            id: existing.id,
            startsAt: existing.startsAt.toISOString(),
            endsAt: existing.endsAt.toISOString(),
            expiresAt: existing.expiresAt.toISOString(),
          };
        }
      }
    }
  }

  res.json({ quote: shapeQuote(updated), reservation });
});

/** Convert an accepted quote into a booking (requires startsAt). */
router.post("/services/quotes/:id/convert-to-booking", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [quote] = await db.select().from(servicesQuotesTable)
    .where(eq(servicesQuotesTable.id, id)).limit(1);
  if (!quote) { res.status(404).json({ error: "Not found" }); return; }
  if (quote.customerId !== req.userId && !isStaff(req.user)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (!canTransitionServicesQuote(quote.status, "converted_to_booking")) {
    res.status(400).json({ error: `Cannot convert from status ${quote.status}` }); return;
  }
  const startsAtRaw = String(req.body?.startsAt || "");
  const startsAt = new Date(startsAtRaw);
  if (Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "startsAt is required" }); return;
  }
  if (!quote.offeringId) {
    res.status(400).json({ error: "Quote has no linked service offering" }); return;
  }

  const quoteLocation = quote.serviceLocation || "at_customer";
  let quoteCustomerVerifiedAt: Date | null = null;
  if (isHomeServiceLocation(quoteLocation)) {
    const access = await evaluateCustomerHomeServiceAccess({
      userId: quote.customerId,
      storedLocation: quoteLocation,
      selectedLocation: quoteLocation,
    });
    if (!access.allowed) {
      res.status(403).json(customerIdentityRequiredPayload(access));
      return;
    }
    quoteCustomerVerifiedAt = new Date();
  }

  try {
    const result = await createBookingCore({
      customerId: quote.customerId,
      businessId: quote.businessId,
      offeringId: quote.offeringId,
      staffId: quote.staffId,
      serviceLocation: quoteLocation,
      // Lock the accepted quote price even if the public offering changes later.
      priceMinorOverride: quote.proposedPriceMinor,
      startsAt,
      customerName: null,
      customerPhone: null,
      customerNotes: quote.customerNotes || quote.description || "",
      customerAddress: quote.customerAddress,
      customerAddressInstructions: null,
      customerLatitude: quote.customerLatitude,
      customerLongitude: quote.customerLongitude,
      estimatedTravelMinutes: null,
      paymentMode: "pay_at_location",
      idempotencyKey: `quote-${quote.id}`,
      actorId: req.userId!,
      customerVerifiedAt: quoteCustomerVerifiedAt,
    });

    const [converted] = await db.update(servicesQuotesTable).set({
      status: "converted_to_booking",
      bookingId: result.booking.id,
      updatedAt: new Date(),
    }).where(and(
      eq(servicesQuotesTable.id, id),
      eq(servicesQuotesTable.status, "accepted"),
    )).returning();

    if (!converted) {
      res.status(409).json({ error: "Quote was already converted" }); return;
    }

    res.status(201).json({
      quote: shapeQuote(converted),
      booking: shapeBooking(result.booking, { includePrivateAddress: true }),
      payment: result.payment,
    });
  } catch (err: any) {
    const code = String(err?.message || err);
    res.status(409).json({ error: code === "SLOT_TAKEN" ? "That time slot is no longer available" : "Could not convert quote" });
  }
});

router.post("/services/quotes/:id/reject", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [quote] = await db.select().from(servicesQuotesTable)
    .where(eq(servicesQuotesTable.id, id)).limit(1);
  if (!quote) { res.status(404).json({ error: "Not found" }); return; }
  const access = await canAccessServicesCenter(req.userId!, quote.businessId, req.user);
  const isCustomer = quote.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  // Idempotent reject
  if (quote.status === "rejected") {
    res.status(200).json({ quote: shapeQuote(quote), deduped: true }); return;
  }
  if (!canTransitionServicesQuote(quote.status, "rejected")) {
    res.status(400).json({ error: `Cannot reject from status ${quote.status}` }); return;
  }
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  const [updated] = await db.update(servicesQuotesTable).set({
    status: "rejected",
    rejectedAt: new Date(),
    rejectionReason: reason || null,
    updatedAt: new Date(),
  }).where(eq(servicesQuotesTable.id, id)).returning();

  const notifyUserId = isCustomer
    ? (access.business?.ownerId ?? quote.customerId)
    : quote.customerId;
  await notify(notifyUserId, {
    businessId: quote.businessId,
    type: "quote_rejected",
    title: `Quote #${quote.id} rejected`,
    body: reason || "The quote was rejected.",
    href: isCustomer ? `/services/center/${quote.businessId}/quotes` : "/services/my-quotes",
  });

  res.json({ quote: shapeQuote(updated) });
});

/* ─── LICENSES ───────────────────────────────────────────────────────────── */

router.get("/services/my-businesses/:id/licenses", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await requireOwnedBusiness(req, res, id);
  if (!business) return;
  const rows = await db.select().from(servicesLicensesTable)
    .where(eq(servicesLicensesTable.businessId, id))
    .orderBy(desc(servicesLicensesTable.createdAt));
  res.json({ licenses: rows });
});

router.post("/services/my-businesses/:id/licenses", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await requireOwnedBusiness(req, res, id);
  if (!business) return;
  const body = req.body ?? {};
  const licenseNumber = String(body.licenseNumber || "").trim().slice(0, 120);
  if (!licenseNumber) {
    res.status(400).json({ error: "licenseNumber is required" }); return;
  }
  const [created] = await db.insert(servicesLicensesTable).values({
    businessId: id,
    categoryId: body.categoryId != null ? Number(body.categoryId) : null,
    licenseType: String(body.licenseType || "general").slice(0, 80),
    licenseNumber,
    issuingAuthority: String(body.issuingAuthority || "").trim().slice(0, 200),
    issuingCountry: String(body.issuingCountry || business.country || "").trim().slice(0, 80),
    documentKey: body.documentKey ? String(body.documentKey) : null,
    expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
    status: "pending_review",
  }).returning();

  await db.update(servicesBusinessesTable).set({
    licenseNumber: business.licenseNumber || licenseNumber,
    licenseAuthority: business.licenseAuthority || String(body.issuingAuthority || "").trim() || null,
    licenseExpiresAt: body.expiresAt ? new Date(body.expiresAt) : business.licenseExpiresAt,
    updatedAt: new Date(),
  }).where(eq(servicesBusinessesTable.id, id));

  await writeAudit({
    actorId: req.userId!,
    businessId: id,
    action: "license_submitted",
    entityType: "license",
    entityId: created.id,
  });

  res.status(201).json({ license: created });
});

router.patch("/services/my-businesses/:id/licenses/:licenseId", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const licenseId = Number(req.params.licenseId);
  const business = await requireOwnedBusiness(req, res, id);
  if (!business) return;
  const [existing] = await db.select().from(servicesLicensesTable).where(and(
    eq(servicesLicensesTable.id, licenseId),
    eq(servicesLicensesTable.businessId, id),
  )).limit(1);
  if (!existing) { res.status(404).json({ error: "License not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof servicesLicensesTable.$inferInsert> = { updatedAt: new Date() };
  if (body.licenseNumber != null) patch.licenseNumber = String(body.licenseNumber).trim().slice(0, 120);
  if (body.licenseType != null) patch.licenseType = String(body.licenseType).slice(0, 80);
  if (body.issuingAuthority != null) patch.issuingAuthority = String(body.issuingAuthority).trim().slice(0, 200);
  if (body.issuingCountry != null) patch.issuingCountry = String(body.issuingCountry).trim().slice(0, 80);
  if (body.documentKey != null) patch.documentKey = String(body.documentKey);
  if (body.expiresAt != null) patch.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
  if (body.categoryId != null) patch.categoryId = Number(body.categoryId);
  if (isStaff(req.user) && body.status != null) {
    patch.status = String(body.status);
    patch.reviewedBy = req.userId!;
    patch.reviewedAt = new Date();
    if (body.rejectionReason != null) patch.rejectionReason = String(body.rejectionReason).slice(0, 500);
  } else if (existing.status === "rejected" || existing.status === "pending_review") {
    patch.status = "pending_review";
  }

  const [updated] = await db.update(servicesLicensesTable).set(patch)
    .where(eq(servicesLicensesTable.id, licenseId)).returning();
  res.json({ license: updated });
});

/* ─── IDENTITY VERIFICATION (sensitive docs — staff review only) ─────────── */

const SERVICES_IDV_PRIVACY_NOTICE =
  "Identity documents and selfies are confidential. Only authorized Flexa security personnel may access them for verification. Documents are never shown on public profiles.";

router.get("/services/my-businesses/:id/identity", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await requireOwnedBusiness(req, res, id);
  if (!business) return;
  const rows = await db.select({
    id: servicesIdentityVerificationsTable.id,
    status: servicesIdentityVerificationsTable.status,
    legalName: servicesIdentityVerificationsTable.legalName,
    documentType: servicesIdentityVerificationsTable.documentType,
    rejectionReason: servicesIdentityVerificationsTable.rejectionReason,
    privacyNoticeAcceptedAt: servicesIdentityVerificationsTable.privacyNoticeAcceptedAt,
    createdAt: servicesIdentityVerificationsTable.createdAt,
    reviewedAt: servicesIdentityVerificationsTable.reviewedAt,
  }).from(servicesIdentityVerificationsTable)
    .where(eq(servicesIdentityVerificationsTable.businessId, id))
    .orderBy(desc(servicesIdentityVerificationsTable.createdAt))
    .limit(10);
  const prior = await userHasVerifiedIdentity(req.userId!);
  res.json({
    identityStatus: business.identityStatus,
    privacyNotice: SERVICES_IDV_PRIVACY_NOTICE,
    canReusePriorIdentity: prior.ok && business.identityStatus !== "verified",
    priorIdentity: { ok: prior.ok, source: prior.source },
    submissions: rows.map((r) => ({
      ...r,
      privacyNoticeAcceptedAt: r.privacyNoticeAcceptedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
      // Never return document keys to owners after submit — storage refs stay server-side.
    })),
  });
});

router.get("/services/identity/document", requireAuth, serveServicesIdentityDocument);

router.post(
  "/services/my-businesses/:id/identity",
  requireServicesAuthAccess,
  (req, res, next) => {
    const ct = String(req.headers["content-type"] || "");
    if (ct.includes("multipart/form-data")) {
      servicesDocUpload.fields([
        { name: "documentFront", maxCount: 1 },
        { name: "documentBack", maxCount: 1 },
        { name: "selfie", maxCount: 1 },
        { name: "businessDoc", maxCount: 1 },
      ])(req, res, next);
      return;
    }
    next();
  },
  async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await requireOwnedBusiness(req, res, id);
  if (!business) return;
  const body = req.body ?? {};
  const reuseRequested =
    body.reuseMarketKyc === true
    || body.reuseMarketKyc === "true"
    || body.reusedMarketKyc === true
    || body.reusedMarketKyc === "true";

  if (reuseRequested) {
    const prior = await userHasVerifiedIdentity(req.userId!);
    if (!prior.ok) {
      res.status(400).json({ error: "No verified identity found to reuse across modules" });
      return;
    }
    const [user] = await db.select({
      name: usersTable.name,
      country: usersTable.country,
    }).from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
    const reuseTag = prior.source === "market_kyc" ? "reused-market-kyc" : `reused-${prior.source || "prior"}-identity`;
    const [created] = await db.insert(servicesIdentityVerificationsTable).values({
      businessId: id,
      userId: req.userId!,
      legalName: String(body.legalName || user?.name || business.name || "Verified owner").trim().slice(0, 160),
      countryOfResidence: String(body.countryOfResidence || user?.country || business.country || "").slice(0, 80),
      documentIssuingCountry: String(body.documentIssuingCountry || user?.country || business.country || "").slice(0, 80),
      documentType: String(body.documentType || "national_id").trim().slice(0, 80),
      documentFrontKey: `services-idv/${req.userId}/${reuseTag}`,
      selfieKey: `services-idv/${req.userId}/${reuseTag}-selfie`,
      privacyNoticeAcceptedAt: new Date(),
      status: "verified",
      reusedMarketKyc: prior.source === "market_kyc",
      reviewedAt: new Date(),
    }).returning();
    await db.update(servicesBusinessesTable).set({
      identityStatus: "verified",
      identityRejectionReason: null,
      updatedAt: new Date(),
    }).where(eq(servicesBusinessesTable.id, id));
    await writeAudit({
      actorId: req.userId!,
      businessId: id,
      action: "identity_reuse_prior_verification",
      entityType: "identity_verification",
      entityId: created.id,
    });
    res.status(201).json({
      id: created.id,
      status: created.status,
      identityStatus: "verified",
      privacyNotice: SERVICES_IDV_PRIVACY_NOTICE,
      priorIdentity: { ok: true, source: prior.source },
    });
    return;
  }

  const privacyOk =
    body.privacyNoticeAccepted === true
    || body.privacyNoticeAccepted === "true"
    || body.privacyAccepted === true
    || body.privacyAccepted === "true";
  if (!privacyOk) {
    res.status(400).json({
      error: "You must accept the confidentiality notice before submitting identity documents",
      privacyNotice: SERVICES_IDV_PRIVACY_NOTICE,
    });
    return;
  }
  const legalName = String(body.legalName || "").trim().slice(0, 160);
  const documentType = String(body.documentType || "").trim().slice(0, 80);
  if (!legalName || !documentType) {
    res.status(400).json({ error: "legalName and documentType are required" });
    return;
  }

  const userId = req.userId!;
  let documentFrontKey: string;
  let selfieKey: string;
  let documentBackKey: string | null = null;
  let businessDocKey: string | null = null;

  const files = req.files as { [k: string]: Express.Multer.File[] } | undefined;
  const front = files?.documentFront?.[0];
  const selfie = files?.selfie?.[0];

  try {
    if (front || selfie) {
      if (!front || !selfie) {
        res.status(400).json({ error: "Document front and selfie are required" });
        return;
      }
      const [frontUp, selfieUp] = await Promise.all([
        uploadServicesIdentityDoc(userId, front.buffer, front.mimetype),
        uploadServicesIdentityDoc(userId, selfie.buffer, selfie.mimetype),
      ]);
      if (!frontUp.key || !selfieUp.key) {
        res.status(500).json({ error: "Could not store documents privately" });
        return;
      }
      documentFrontKey = frontUp.key;
      selfieKey = selfieUp.key;
      const back = files?.documentBack?.[0];
      if (back) {
        const backUp = await uploadServicesIdentityDoc(userId, back.buffer, back.mimetype);
        documentBackKey = backUp.key;
      }
      const businessDoc = files?.businessDoc?.[0];
      if (businessDoc) {
        const bizUp = await uploadServicesIdentityDoc(userId, businessDoc.buffer, businessDoc.mimetype);
        businessDocKey = bizUp.key;
      }
    } else {
      // Never trust arbitrary client keys — must be under services-idv/{userId}/.
      documentFrontKey = assertOwnedServicesIdvKey(userId, String(body.documentFrontKey || ""), "documentFrontKey");
      selfieKey = assertOwnedServicesIdvKey(userId, String(body.selfieKey || ""), "selfieKey");
      if (body.documentBackKey) {
        documentBackKey = assertOwnedServicesIdvKey(userId, String(body.documentBackKey), "documentBackKey");
      }
      if (body.businessDocKey) {
        businessDocKey = assertOwnedServicesIdvKey(userId, String(body.businessDocKey), "businessDocKey");
      }
    }
  } catch (err: any) {
    res.status(err?.status || 400).json({ error: err?.message || "Invalid identity document keys", code: err?.code });
    return;
  }

  const [created] = await db.insert(servicesIdentityVerificationsTable).values({
    businessId: id,
    userId,
    legalName,
    countryOfResidence: String(body.countryOfResidence || business.country || "").slice(0, 80),
    documentIssuingCountry: String(body.documentIssuingCountry || business.country || "").slice(0, 80),
    documentType,
    documentFrontKey,
    documentBackKey,
    selfieKey,
    businessDocKey,
    privacyNoticeAcceptedAt: new Date(),
    status: "pending_review",
    reusedMarketKyc: false,
  }).returning();

  await db.update(servicesBusinessesTable).set({
    identityStatus: "pending_review",
    updatedAt: new Date(),
  }).where(eq(servicesBusinessesTable.id, id));

  await writeAudit({
    actorId: userId,
    businessId: id,
    action: "identity_submitted",
    entityType: "identity_verification",
    entityId: created.id,
  });

  res.status(201).json({
    id: created.id,
    status: created.status,
    identityStatus: "pending_review",
    privacyNotice: SERVICES_IDV_PRIVACY_NOTICE,
  });
});

router.post("/services/admin/identity/:id/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || "").trim().toLowerCase();
  if (!["approve", "reject"].includes(decision)) {
    res.status(400).json({ error: "decision must be approve or reject" }); return;
  }
  const [row] = await db.select().from(servicesIdentityVerificationsTable)
    .where(eq(servicesIdentityVerificationsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const status = decision === "approve" ? "verified" : "rejected";
  const rejectionReason = decision === "reject"
    ? String(req.body?.rejectionReason || "").trim().slice(0, 500)
    : null;
  if (decision === "reject" && !rejectionReason) {
    res.status(400).json({ error: "rejectionReason is required" }); return;
  }

  const [updated] = await db.update(servicesIdentityVerificationsTable).set({
    status,
    rejectionReason,
    reviewedBy: req.userId!,
    reviewedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(servicesIdentityVerificationsTable.id, id)).returning();

  await db.update(servicesBusinessesTable).set({
    identityStatus: status,
    identityRejectionReason: rejectionReason,
    updatedAt: new Date(),
  }).where(eq(servicesBusinessesTable.id, row.businessId));

  await writeAudit({
    actorId: req.userId!,
    businessId: row.businessId,
    action: decision === "approve" ? "identity_approved" : "identity_rejected",
    entityType: "identity_verification",
    entityId: id,
  });
  await logAdminAction(req, {
    actionType: `services_identity_${decision}`,
    actionCategory: "moderation",
    description: `Services business #${row.businessId} identity #${id} -> ${status}`,
    targetType: "services_business",
    targetId: row.businessId,
    afterState: { identityStatus: status },
    riskLevel: decision === "approve" ? "high" : "medium",
  });

  // Never include document keys in admin decide response body dumps beyond id/status.
  res.json({
    id: updated.id,
    status: updated.status,
    businessId: row.businessId,
    identityStatus: status,
  });
});

export default router;
