import { beautyReportFilter, catalogCountries, selectedCatalogCountries, catalogFilter, mayManageCatalog } from "../lib/catalogScope";
/**
 * Séduire Beauty API — studios, barbershops, independents, and mobile beauty.
 * Prices are always recomputed from DB. Private residential addresses never go public.
 */
import { Router } from "express";
import { limitModuleWrites } from "../lib/moduleWriteRateLimit";
import { logAdminAction } from "../lib/auditLogger";
import { validateMarketplaceCategoryForm, isOfficialMarketplaceCategory } from "../lib/marketplaceFormSchemas";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  conversationsTable,
  messagesTable,
  beautyCategoriesTable,
  beautyBusinessesTable,
  beautyBusinessCategoriesTable,
  beautyProfessionalsTable,
  beautyServicesTable,
  beautyServiceAssignmentsTable,
  beautyWorkingHoursTable,
  beautyAvailabilityExceptionsTable,
  beautyAppointmentsTable,
  beautyAppointmentHistoryTable,
  beautyAppointmentReservationsTable,
  beautyPortfolioItemsTable,
  beautyFavoritesTable,
  beautyReviewsTable,
  beautyReportsTable,
  beautyCountryAvailabilityTable,
  beautyAuditLogsTable,
  beautyNotificationsTable,
  beautyRecentlyViewedTable,
  beautyIdentityVerificationsTable,
} from "@workspace/db";
import { hasRole, optionalAuth, requireAuth, requireAdmin, requireModerator, requireNotRestricted, requireSuperAdmin } from "../middlewares/auth";
import { requireSellerModule } from "../middlewares/sellerModules";
import { publicDisplayName } from "../lib/publicDisplayName";
import {
  canonicalizeMarketplaceCountry,
  marketplaceCountrySqlCondition,
} from "../lib/marketplaceCountryEligibility";
import { resolveBeautyBrowseScope } from "../lib/beautyBrowseCountry";
import { isValidBusinessPhone, normalizeDialablePhone } from "../lib/restaurantPhone";
import {
  BEAUTY_PUBLIC_LAUNCH,
  BEAUTY_BUSINESS_TYPES,
  BEAUTY_BLOCKING_APPOINTMENT_STATUSES,
  BEAUTY_PRIVACY_NOTICE,
  canAccessBeautyModule,
  canAccessBeautyStaff,
  canTransitionBeautyAppointment,
} from "../lib/beautyAccess";
import {
  generateDaySlots,
  haversineKm,
  isBusinessOpenNow,
  localYmd,
  type BeautyHourRow,
} from "../lib/beautySchedule";
import {
  BEAUTY_PRIMARY_CATEGORIES,
  beautyCategoryBySlug,
} from "../lib/beautyCategoriesCatalog";
import { fromMinorUnits, parseCurrencyCode, parsePriceMinor } from "../lib/beautyMoney";
import { calculateBeautyPayment } from "../lib/beautyPaymentPolicy";
import {
  BARBERSHOP_CATEGORIES,
} from "../lib/barbershopCategories";
import {
  isBeautyServiceStyleCategoryId,
  isBeautyServiceStyleSubcategory,
  listAllBeautyServiceStyles,
  stylesForPrimaryCategory,
} from "../lib/beautyServiceStylesCatalog";
import {
  createBeautyPaymentIntent,
  reconcileBeautyAppointmentPayment,
  retrieveBeautyPaymentClientSecret,
  refundBeautyAppointment,
  beautyBusinessCancelRequiresRefund,
} from "../lib/beautyStripe";
import {
  acquireBeautySlotLock,
  beautyBlockingStatuses,
  expireAbandonedBeautyAppointments,
} from "../lib/beautyBookingLock";
import {
  BEAUTY_CARD_MESSAGE_TYPE,
  BEAUTY_SOURCE_LABEL,
  beautyCardClientMessageId,
  beautyCardPreview,
  buildBeautyCardPayload,
  serializeBeautyCard,
} from "../lib/beautyChatCard";
import {
  assertOwnedBeautyIdvKey,
  beautyDocUpload,
  latestIdentityForBusiness,
  publicIdentityStatus,
  serveBeautyIdentityDocument,
  uploadBeautyIdentityDoc,
} from "../lib/beautyDocAccess";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import {
  customerIdentityRequiredPayload,
  evaluateCustomerHomeServiceAccess,
  isHomeServiceLocation,
} from "../lib/customerHomeServiceAccess";
import {
  approveModuleReviewFields,
  isPubliclyVisibleModulePublication,
  moduleReviewApiFields,
  rejectModuleReviewFields,
  startModuleReviewClock,
} from "../lib/modulePublicationReview";
import { rejectModulePublicationEntity } from "../lib/rejectModulePublicationEntity";

const router = Router();
router.use(limitModuleWrites);

/* ─── Access middleware ──────────────────────────────────────────────────── */

function isStaff(user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined) {
  return canAccessBeautyStaff(user);
}

function isBeautyModeratorViewer(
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

function canViewUnpublishedBeautyBusiness(
  row: typeof beautyBusinessesTable.$inferSelect,
  userId: number | undefined,
  user: Parameters<typeof isStaff>[0],
) {
  const isOwner = userId != null && Number(userId) === Number(row.ownerId);
  if (isOwner || isBeautyModeratorViewer(user)) return true;
  return isPubliclyVisibleModulePublication({ status: row.status });
}

function canViewBeautyServiceItem(
  svc: typeof beautyServicesTable.$inferSelect,
  userId: number | undefined,
  user: Parameters<typeof isStaff>[0],
  businessOwnerId: number,
) {
  const isOwner = userId != null && Number(userId) === Number(businessOwnerId);
  if (isOwner || isBeautyModeratorViewer(user)) return true;
  if (svc.status !== "active") return false;
  return isPubliclyVisibleModulePublication({ reviewStatus: svc.reviewStatus });
}

/** While public launch is false, require authenticated Super Admin (or public launch). */
async function requireBeautyAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  if (BEAUTY_PUBLIC_LAUNCH) {
    next();
    return;
  }
  await requireAuth(req, res, async () => {
    if (canAccessBeautyModule(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Séduire Beauty preview is Super Admin only" });
  });
}

async function requireBeautyAuthAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (canAccessBeautyModule(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Séduire Beauty preview is Super Admin only" });
  });
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */

async function notify(userId: number, input: {
  businessId?: number | null;
  appointmentId?: number | null;
  type: string;
  title: string;
  body?: string;
  href?: string;
}) {
  await db.insert(beautyNotificationsTable).values({
    userId,
    businessId: input.businessId ?? null,
    appointmentId: input.appointmentId ?? null,
    type: input.type,
    title: input.title,
    body: input.body ?? "",
    href: input.href ?? null,
  });
}

/** Alert moderators+ when a beauty business enters the review queue. */
async function notifyBeautyStaffOfSubmission(input: {
  actorId: number;
  businessId: number;
  name: string;
  city?: string | null;
  country?: string | null;
}) {
  try {
    const staff = await db.select({
      id: usersTable.id,
      role: usersTable.role,
      isAdmin: usersTable.isAdmin,
      isSuperAdmin: usersTable.isSuperAdmin,
    }).from(usersTable);
    const mods = staff.filter((s) => hasRole(s as any, "moderator") && s.id !== input.actorId);
    if (!mods.length) return;
    const where = [input.city, input.country].filter(Boolean).join(", ");
    const title = "Séduire Beauty application submitted";
    const body = where
      ? `"${input.name}" in ${where} is waiting for review.`
      : `"${input.name}" is waiting for review.`;
    await Promise.all(mods.map((m) => notify(m.id, {
      businessId: input.businessId,
      type: "business_submitted",
      title,
      body,
      href: "/admin/beauty",
    })));
  } catch (err) {
    console.warn("beauty staff submit notify skipped", err);
  }
}

async function appendAppointmentHistory(input: {
  appointmentId: number;
  fromStatus: string | null;
  toStatus: string;
  actorId: number;
  note?: string;
}) {
  try {
    await db.insert(beautyAppointmentHistoryTable).values({
      appointmentId: input.appointmentId,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      actorId: input.actorId,
      note: input.note ?? "",
    });
  } catch (err) {
    console.warn("beauty appointment history insert skipped", err);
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
    await db.insert(beautyAuditLogsTable).values({
      actorId: input.actorId ?? null,
      businessId: input.businessId ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      meta: input.meta ?? {},
    });
  } catch (err) {
    console.warn("beauty audit log skipped", err);
  }
}

function normalizeBusinessType(raw: string | null | undefined): string {
  const v = String(raw || "").toLowerCase().replace(/[\s-]+/g, "_");
  const aliases: Record<string, string> = {
    studio: "beauty_studio",
    beauty: "beauty_studio",
    salon: "beauty_studio",
    barber: "barbershop",
    barbers: "barbershop",
    independent: "independent_beauty",
    mobile: "mobile_beauty",
  };
  return aliases[v] || v;
}

const ALLOWED_BUSINESS_TYPES = new Set<string>(BEAUTY_BUSINESS_TYPES);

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
  row: typeof beautyBusinessesTable.$inferSelect,
  extras?: {
    openNow?: boolean;
    distanceKm?: number | null;
    hours?: Array<typeof beautyWorkingHoursTable.$inferSelect>;
    services?: Array<ReturnType<typeof shapePublicService>>;
    professionals?: Array<ReturnType<typeof shapePublicProfessional>>;
    categories?: Array<{ id: number; slug: string; nameEn: string; kind: string }>;
    reviewsSummary?: { avgRating: number; ratingCount: number };
  },
) {
  const allowPublicAddress = row.showPublicAddress;
  return {
    id: row.id,
    ownerId: row.ownerId,
    businessType: row.businessType,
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
    streetAddress: allowPublicAddress ? row.streetAddress : null,
    postalCode: allowPublicAddress ? row.postalCode : null,
    publicAddress: allowPublicAddress ? (row.publicAddress || row.streetAddress || null) : null,
    showPublicAddress: allowPublicAddress,
    // Coords are operational discovery signals — still redact when the owner hides public address.
    latitude: allowPublicAddress ? row.latitude : null,
    longitude: allowPublicAddress ? row.longitude : null,
    timezone: row.timezone,
    serviceLocationMode: row.serviceLocationMode,
    homeServiceAvailable: row.homeServiceAvailable,
    serviceRadiusKm: row.serviceRadiusKm,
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
      professionalId: h.professionalId,
    })),
    services: extras?.services,
    professionals: extras?.professionals,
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

function shapeOwnerBusiness(row: typeof beautyBusinessesTable.$inferSelect) {
  return {
    ...shapePublicBusiness(row),
    privateResidentialAddress: row.privateResidentialAddress,
    adminNotes: row.adminNotes,
    onboardingStep: row.onboardingStep,
    termsAcceptedAt: row.termsAcceptedAt?.toISOString() ?? null,
    identityRejectionReason: row.identityRejectionReason,
    suspensionReason: row.suspensionReason,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

function shapePublicService(row: typeof beautyServicesTable.$inferSelect) {
  const imageUrls = Array.isArray((row as any).imageUrls)
    ? ((row as any).imageUrls as string[]).filter((u) => typeof u === "string" && u.startsWith("http"))
    : [];
  const cover = row.imageUrl || imageUrls[0] || null;
  const gallery = cover
    ? [cover, ...imageUrls.filter((u) => u !== cover)].slice(0, 6)
    : imageUrls.slice(0, 6);
  return {
    id: row.id,
    businessId: row.businessId,
    categoryId: row.categoryId,
    categorySlug: (row as any).categorySlug ?? null,
    subcategorySlug: (row as any).subcategorySlug ?? null,
    name: row.name,
    description: row.description,
    imageUrl: cover,
    imageUrls: gallery,
    variations: Array.isArray((row as any).variations) ? (row as any).variations : [],
    acceptedPaymentModes: Array.isArray((row as any).acceptedPaymentModes)
      ? (row as any).acceptedPaymentModes
      : ["full", "deposit", "pay_at_location"],
    sourceLanguage: (row as any).sourceLanguage || "en",
    priceType: row.priceType,
    priceMinor: row.priceMinor,
    price: fromMinorUnits(row.priceMinor, row.currency),
    currency: row.currency,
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

function shapePublicProfessional(row: typeof beautyProfessionalsTable.$inferSelect) {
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

function shapeAppointment(
  row: typeof beautyAppointmentsTable.$inferSelect,
  opts?: { includePrivateAddress?: boolean },
) {
  return {
    id: row.id,
    businessId: row.businessId,
    customerId: row.customerId,
    professionalId: row.professionalId,
    serviceId: row.serviceId,
    status: row.status,
    paymentStatus: row.paymentStatus,
    serviceLocation: row.serviceLocation,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    timezone: row.timezone,
    serviceNameSnapshot: row.serviceNameSnapshot,
    durationMinutesSnapshot: row.durationMinutesSnapshot,
    priceMinorSnapshot: row.priceMinorSnapshot,
    travelFeeMinorSnapshot: row.travelFeeMinorSnapshot,
    depositMinorSnapshot: row.depositMinorSnapshot,
    flexaFeeMinorSnapshot: (row as any).flexaFeeMinorSnapshot ?? 0,
    balanceAtLocationMinorSnapshot: (row as any).balanceAtLocationMinorSnapshot ?? 0,
    paymentMode: (row as any).paymentMode ?? null,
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
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function loadOwnerBusiness(ownerId: number, businessId: number) {
  const [row] = await db.select().from(beautyBusinessesTable).where(and(
    eq(beautyBusinessesTable.id, businessId),
    eq(beautyBusinessesTable.ownerId, Number(ownerId)),
  )).limit(1);
  return row ?? null;
}

/** Owner or active professional with matching userId (or super admin). */
async function canAccessBeautyCenter(
  userId: number,
  businessId: number,
  user?: { isSuperAdmin?: boolean; role?: string | null } | null,
): Promise<{ ok: boolean; business: typeof beautyBusinessesTable.$inferSelect | null; asStaff: boolean }> {
  const [business] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, businessId)).limit(1);
  if (!business) return { ok: false, business: null, asStaff: false };
  if (isStaff(user) || Number(business.ownerId) === Number(userId)) {
    return { ok: true, business, asStaff: business.ownerId !== userId && isStaff(user) };
  }
  const [pro] = await db.select().from(beautyProfessionalsTable).where(and(
    eq(beautyProfessionalsTable.businessId, businessId),
    eq(beautyProfessionalsTable.userId, userId),
    eq(beautyProfessionalsTable.isActive, true),
    eq(beautyProfessionalsTable.inviteStatus, "active"),
  )).limit(1);
  if (pro) return { ok: true, business, asStaff: true };
  return { ok: false, business, asStaff: false };
}

function computeDepositMinor(service: typeof beautyServicesTable.$inferSelect): number {
  if (!service.depositRequired) {
    // Default policy deposit (20%) when deposit mode is accepted but not explicitly configured.
    const modes = Array.isArray((service as any).acceptedPaymentModes)
      ? ((service as any).acceptedPaymentModes as string[])
      : [];
    if (modes.includes("deposit")) {
      return calculateBeautyPayment(service.priceMinor, "deposit").onlinePaymentMinor;
    }
    return 0;
  }
  if (service.depositType === "percent") {
    const pct = Math.min(100, Math.max(0, service.depositMinor));
    if (pct === 0) {
      return calculateBeautyPayment(service.priceMinor, "deposit").onlinePaymentMinor;
    }
    return Math.round((service.priceMinor * pct) / 100);
  }
  if (service.depositMinor <= 0) {
    return calculateBeautyPayment(service.priceMinor, "deposit").onlinePaymentMinor;
  }
  return Math.min(service.priceMinor, Math.max(0, service.depositMinor));
}

async function loadHoursForSlot(
  businessId: number,
  professionalId: number | null,
): Promise<BeautyHourRow[]> {
  if (professionalId != null) {
    const proHours = await db.select().from(beautyWorkingHoursTable).where(and(
      eq(beautyWorkingHoursTable.businessId, businessId),
      eq(beautyWorkingHoursTable.professionalId, professionalId),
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
  const bizHours = await db.select().from(beautyWorkingHoursTable).where(and(
    eq(beautyWorkingHoursTable.businessId, businessId),
    isNull(beautyWorkingHoursTable.professionalId),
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
  professionalId: number | null,
  dayStart: Date,
  dayEnd: Date,
  opts?: {
    excludeAppointmentId?: number | null;
    excludeReservationIdempotencyKey?: string | null;
  },
): Promise<Array<{ startsAt: Date; endsAt: Date }>> {
  await expireAbandonedBeautyAppointments({
    businessId,
    professionalId: professionalId ?? undefined,
  });
  const blocking = beautyBlockingStatuses();
  const apptConds = [
    eq(beautyAppointmentsTable.businessId, businessId),
    inArray(beautyAppointmentsTable.status, blocking),
    gte(beautyAppointmentsTable.endsAt, dayStart),
    lte(beautyAppointmentsTable.startsAt, dayEnd),
  ];
  if (professionalId != null) {
    apptConds.push(eq(beautyAppointmentsTable.professionalId, professionalId));
  }
  if (opts?.excludeAppointmentId != null) {
    apptConds.push(sql`${beautyAppointmentsTable.id} <> ${opts.excludeAppointmentId}`);
  }
  const appointments = await db.select({
    startsAt: beautyAppointmentsTable.startsAt,
    endsAt: beautyAppointmentsTable.endsAt,
  }).from(beautyAppointmentsTable).where(and(...apptConds));

  const now = new Date();
  const resConds = [
    eq(beautyAppointmentReservationsTable.businessId, businessId),
    gte(beautyAppointmentReservationsTable.expiresAt, now),
    gte(beautyAppointmentReservationsTable.endsAt, dayStart),
    lte(beautyAppointmentReservationsTable.startsAt, dayEnd),
  ];
  if (professionalId != null) {
    resConds.push(eq(beautyAppointmentReservationsTable.professionalId, professionalId));
  }
  if (opts?.excludeReservationIdempotencyKey) {
    resConds.push(sql`${beautyAppointmentReservationsTable.idempotencyKey} IS DISTINCT FROM ${opts.excludeReservationIdempotencyKey}`);
  }
  const reservations = await db.select({
    startsAt: beautyAppointmentReservationsTable.startsAt,
    endsAt: beautyAppointmentReservationsTable.endsAt,
  }).from(beautyAppointmentReservationsTable).where(and(...resConds));

  return [
    ...appointments.map((a) => ({ startsAt: a.startsAt, endsAt: a.endsAt })),
    ...reservations.map((r) => ({ startsAt: r.startsAt, endsAt: r.endsAt })),
  ];
}

/**
 * Strict customer slot check: requested start must appear in generateDaySlots()
 * for the professional (hours, breaks, exceptions, lead time, conflicts).
 * Free-interval-without-conflict alone is NOT enough.
 */
async function assertBeautyGeneratedSlot(input: {
  businessId: number;
  professionalId: number;
  timezone: string;
  startsAt: Date;
  durationMinutes: number;
  prepMinutes: number;
  cleanupMinutes: number;
  travelMinutes: number;
  bookingLeadMinutes: number;
  manual?: boolean;
  excludeAppointmentId?: number | null;
  excludeAppointmentIdempotencyKey?: string | null;
  excludeReservationIdempotencyKey?: string | null;
}): Promise<void> {
  const dayYmd = localYmd(input.startsAt, input.timezone);
  const dayStart = new Date(`${dayYmd}T00:00:00.000Z`);
  const dayEnd = new Date(`${dayYmd}T23:59:59.999Z`);
  const hours = await loadHoursForSlot(input.businessId, input.professionalId);
  const holdKey = input.excludeReservationIdempotencyKey
    ?? (input.excludeAppointmentIdempotencyKey
      ? `hold-${input.excludeAppointmentIdempotencyKey}`.slice(0, 80)
      : null);
  const existing = await loadBlockingIntervals(
    input.businessId,
    input.professionalId,
    dayStart,
    dayEnd,
    {
      excludeAppointmentId: input.excludeAppointmentId,
      excludeReservationIdempotencyKey: holdKey,
    },
  );
  const exceptions = await loadExceptions(
    input.businessId,
    input.professionalId,
    dayStart,
    dayEnd,
  );
  const slots = generateDaySlots({
    dayYmd,
    timeZone: input.timezone,
    hours,
    durationMinutes: input.durationMinutes,
    prepMinutes: input.prepMinutes,
    cleanupMinutes: input.cleanupMinutes,
    travelMinutes: input.travelMinutes,
    leadMinutes: input.manual ? 0 : input.bookingLeadMinutes,
    existing,
    exceptions,
    now: input.manual ? new Date(0) : new Date(),
  });
  const requestedSlot = input.startsAt.toISOString();
  const isGeneratedSlot = slots.includes(requestedSlot);
  const endsAtProbe = new Date(
    input.startsAt.getTime()
      + (input.durationMinutes + input.prepMinutes + input.cleanupMinutes + input.travelMinutes)
        * 60_000,
  );
  const hasConflict = existing.some(
    (appointment) =>
      input.startsAt < appointment.endsAt && endsAtProbe > appointment.startsAt,
  );
  // Customer bookings: generated slot + no conflict required.
  // Authorized manual bookings: may place outside published slots but never over conflicts.
  if (hasConflict || (!input.manual && !isGeneratedSlot)) {
    throw Object.assign(new Error("SLOT_UNAVAILABLE"), { http: 409 });
  }
}

async function loadExceptions(
  businessId: number,
  professionalId: number | null,
  dayStart: Date,
  dayEnd: Date,
) {
  const rows = await db.select().from(beautyAvailabilityExceptionsTable).where(and(
    eq(beautyAvailabilityExceptionsTable.businessId, businessId),
    gte(beautyAvailabilityExceptionsTable.endAt, dayStart),
    lte(beautyAvailabilityExceptionsTable.startAt, dayEnd),
    professionalId != null
      ? or(
        isNull(beautyAvailabilityExceptionsTable.professionalId),
        eq(beautyAvailabilityExceptionsTable.professionalId, professionalId),
      )
      : sql`true`,
  ));
  return rows.map((r) => ({
    exceptionType: r.exceptionType,
    startAt: r.startAt,
    endAt: r.endAt,
  }));
}

/* ─── Category seed ──────────────────────────────────────────────────────── */

const STUDIO_SERVICES = [
  { slug: "hair_styling", nameEn: "Hair Styling" },
  { slug: "braids", nameEn: "Braids" },
  { slug: "hair_extensions", nameEn: "Hair Extensions" },
  { slug: "wig_installation", nameEn: "Wig Installation" },
  { slug: "hair_coloring", nameEn: "Hair Coloring" },
  { slug: "hair_treatments", nameEn: "Hair Treatments" },
  { slug: "makeup", nameEn: "Makeup" },
  { slug: "eyelashes", nameEn: "Eyelashes" },
  { slug: "eyebrows", nameEn: "Eyebrows" },
  { slug: "manicure", nameEn: "Manicure" },
  { slug: "pedicure", nameEn: "Pedicure" },
  { slug: "facial_treatments", nameEn: "Facial Treatments" },
] as const;

const BARBER_SERVICES = [
  { slug: "mens_haircuts", nameEn: "Men's Haircuts" },
  { slug: "womens_short_haircuts", nameEn: "Women's Short Haircuts" },
  { slug: "childrens_haircuts", nameEn: "Children's Haircuts" },
  { slug: "beard_trimming", nameEn: "Beard Trimming" },
  { slug: "beard_styling", nameEn: "Beard Styling" },
  { slug: "hair_designs", nameEn: "Hair Designs" },
  { slug: "hair_coloring_barber", nameEn: "Hair Coloring" },
  { slug: "shaving", nameEn: "Shaving" },
  { slug: "grooming_packages", nameEn: "Grooming Packages" },
] as const;

async function ensureDefaultCategories() {
  // Only seed missing entries. Preserve administrator edits and inactive categories.
  for (const cat of BEAUTY_PRIMARY_CATEGORIES) {
    const [row] = await db.select({ id: beautyCategoriesTable.id })
      .from(beautyCategoriesTable)
      .where(eq(beautyCategoriesTable.slug, cat.slug))
      .limit(1);
    if (!row) {
      await db.insert(beautyCategoriesTable).values({
        kind: cat.kind,
        slug: cat.slug,
        nameEn: cat.nameEn,
        nameFr: cat.nameFr,
        nameHt: cat.nameHt,
        nameEs: cat.nameEs,
        descriptionEn: cat.descriptionEn,
        imageUrl: cat.imageUrl,
        sortOrder: cat.sortOrder,
        isActive: true,
      }).onConflictDoNothing();
    }
  }

  // Service-type children under Beauty Studio / Barbershop (first install only).
  const [studio] = await db.select().from(beautyCategoriesTable)
    .where(eq(beautyCategoriesTable.slug, "beauty-studio")).limit(1);
  const [barber] = await db.select().from(beautyCategoriesTable)
    .where(eq(beautyCategoriesTable.slug, "barbershop")).limit(1);
  if (!studio || !barber) return;

  const existingService = await db.select({ id: beautyCategoriesTable.id })
    .from(beautyCategoriesTable)
    .where(eq(beautyCategoriesTable.kind, "service"))
    .limit(1);
  if (existingService.length) return;

  await db.insert(beautyCategoriesTable).values([
    ...STUDIO_SERVICES.map((s, i) => ({
      kind: "service" as const,
      slug: s.slug,
      nameEn: s.nameEn,
      descriptionEn: "",
      parentId: studio.id,
      sortOrder: i + 1,
      isActive: true,
    })),
    ...BARBER_SERVICES.map((s, i) => ({
      kind: "service" as const,
      slug: s.slug,
      nameEn: s.nameEn,
      descriptionEn: "",
      parentId: barber.id,
      sortOrder: i + 1,
      isActive: true,
    })),
  ]);
}

/* ─── PUBLIC / META ──────────────────────────────────────────────────────── */

router.get("/beauty/launch", async (_req, res) => {
  res.json({
    native: true,
    publicLaunch: BEAUTY_PUBLIC_LAUNCH,
    access: BEAUTY_PUBLIC_LAUNCH ? "public" : "super_admin_preview",
    privacyNotice: BEAUTY_PRIVACY_NOTICE,
    platformFees: { commission: 0, registrationFee: 0, monthlySubscription: 0 },
  });
});

router.get("/beauty/categories", requireBeautyAccess, async (_req, res): Promise<void> => {
  await ensureDefaultCategories();
  const rows = await db.select().from(beautyCategoriesTable)
    .where(eq(beautyCategoriesTable.isActive, true))
    .orderBy(asc(beautyCategoriesTable.sortOrder), asc(beautyCategoriesTable.id));
  res.json({ categories: rows });
});

/** Barbershop service taxonomy (stable IDs — labels via client i18n). */
router.get("/beauty/barbershop-categories", requireBeautyAccess, async (_req, res): Promise<void> => {
  res.json({
    categories: BARBERSHOP_CATEGORIES.map((c) => ({
      id: c.id,
      icon: c.icon,
      subcategories: [...c.subcategories],
    })),
  });
});

/**
 * Service-style taxonomies for every Séduire Beauty primary category.
 * ?primary=nail-studio|barbershop|beauty-studio|…
 */
router.get("/beauty/service-styles", requireBeautyAccess, async (req, res): Promise<void> => {
  const primary = req.query.primary != null ? String(req.query.primary) : null;
  const categories = primary
    ? stylesForPrimaryCategory(primary)
    : listAllBeautyServiceStyles();
  res.json({
    primary: primary || null,
    categories: categories.map((c) => ({
      id: c.id,
      icon: c.icon || null,
      label: c.label,
      subcategories: [...c.subcategories],
    })),
  });
});

/**
 * Server-authoritative payment quote for a service + mode.
 * Never trust client-sent prices for charging.
 */
router.get("/beauty/services/:id/payment-quotes", requireBeautyAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid service id" }); return;
  }
  const [svc] = await db.select().from(beautyServicesTable)
    .where(and(
      eq(beautyServicesTable.id, id),
      eq(beautyServicesTable.status, "active"),
      eq(beautyServicesTable.reviewStatus, "approved"),
    ))
    .limit(1);
  if (!svc) {
    res.status(404).json({ error: "Service not found" }); return;
  }
  // Customers can always choose to pay now or pay at the salon.
  const modes = ["pay_at_location", "deposit", "full"];
  const quotes = modes.map((mode) => {
    const quote = calculateBeautyPayment(
      svc.priceMinor,
      mode as "full" | "deposit" | "pay_at_location",
    );
    // Prefer configured deposit when present.
    if (mode === "deposit") {
      const configured = computeDepositMinor(svc);
      if (configured > 0) {
        const fee = calculateBeautyPayment(svc.priceMinor, "deposit").flexaFeeMinor;
        // Recalculate fee against configured deposit amount proportionally via policy.
        const policyFee = calculateBeautyPayment(
          Math.round((configured * 10000) / Math.max(1, quote.policySnapshot.depositBasisPoints)),
          "deposit",
        );
        void policyFee;
        const flexaOnConfigured = Math.round(
          (configured * quote.policySnapshot.depositCommissionBasisPoints + 5000) / 10000,
        );
        return {
          quoteId: `${svc.id}-${mode}`,
          mode,
          currency: svc.currency,
          servicePriceMinor: svc.priceMinor,
          onlinePaymentMinor: configured,
          flexaFeeMinor: flexaOnConfigured || fee,
          providerOnlineAmountMinor: configured - (flexaOnConfigured || fee),
          balanceAtLocationMinor: Math.max(0, svc.priceMinor - configured),
        };
      }
    }
    return {
      quoteId: `${svc.id}-${mode}`,
      mode,
      currency: svc.currency,
      servicePriceMinor: quote.servicePriceMinor,
      onlinePaymentMinor: quote.onlinePaymentMinor,
      flexaFeeMinor: quote.flexaFeeMinor,
      providerOnlineAmountMinor: quote.providerOnlineAmountMinor,
      balanceAtLocationMinor: quote.balanceAtLocationMinor,
    };
  });
  res.json({ quotes, currency: svc.currency, serviceId: svc.id });
});

router.get("/beauty/countries", requireBeautyAccess, async (_req, res): Promise<void> => {
  const rows = await db.select().from(beautyCountryAvailabilityTable)
    .orderBy(asc(beautyCountryAvailabilityTable.countryCode));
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

router.get("/beauty/businesses", optionalAuth, requireBeautyAccess, async (req, res): Promise<void> => {
  try {
    const q = String(req.query.q || "").trim();
    const city = String(req.query.city || "").trim();
    const region = String(req.query.region || "").trim();
    const businessTypeRaw = String(req.query.businessType || "").trim();
    const businessType = businessTypeRaw ? normalizeBusinessType(businessTypeRaw) : "";
    const categorySlug = String(req.query.categorySlug || "").trim();
    const openNowOnly = req.query.openNow === "1" || req.query.openNow === "true";
    const homeService = req.query.homeService === "1" || req.query.homeService === "true";
    const featuredOnly = req.query.featured === "1" || req.query.featured === "true";
    const availableToday = req.query.availableToday === "1" || req.query.availableToday === "true";
    const minRating = req.query.minRating != null ? Number(req.query.minRating) : null;
    const maxPriceMinor = req.query.maxPriceMinor != null ? Number(req.query.maxPriceMinor) : null;
    const lat = req.query.lat != null ? Number(req.query.lat) : null;
    const lng = req.query.lng != null ? Number(req.query.lng) : null;
    const nearby = req.query.nearby === "1" || req.query.nearby === "true";
    const radiusKmRaw = req.query.radiusKm != null ? Number(req.query.radiusKm) : (nearby ? 25 : null);
    const radiusKm = radiusKmRaw != null && Number.isFinite(radiusKmRaw)
      ? Math.min(200, Math.max(1, radiusKmRaw))
      : null;
    const sortBy = String(req.query.sortBy || ((nearby || (lat != null && lng != null)) ? "distance" : "rating"));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const queryCountry = String(req.query.country || "").trim();
    const wantsAllCountries = ["1", "true", "yes"].includes(
      String(req.query.allCountries || "").trim().toLowerCase(),
    );
    // Shoppers stay on their country. Super Admin, global admins, and admins
    // assigned more than one country may switch markets or open All Countries.
    const browse = resolveBeautyBrowseScope(req.user, {
      country: queryCountry,
      allCountries: wantsAllCountries,
    });
    if ("error" in browse) {
      res.status(browse.status).json({ error: browse.error });
      return;
    }
    const country = browse.country;
    // Guests without a country: empty success so the UI can prompt for location
    // instead of treating discovery as a hard failure.
    if (!country && !browse.allCountries) {
      res.json({
        businesses: [],
        total: 0,
        code: "COUNTRY_REQUIRED",
        message: "Select a country or city to browse nearby beauty businesses.",
        platformFees: { commission: 0 },
      });
      return;
    }

    const conds = [
      sql`lower(${beautyBusinessesTable.status}) = 'approved'`,
    ];
    if (country) {
      const canonical = canonicalizeMarketplaceCountry(country) || country;
      conds.push(marketplaceCountrySqlCondition(beautyBusinessesTable.country, canonical));
    } else if (browse.allCountries && browse.countries.length > 0) {
      conds.push(or(
        ...browse.countries.map((assigned) =>
          marketplaceCountrySqlCondition(
            beautyBusinessesTable.country,
            canonicalizeMarketplaceCountry(assigned) || assigned,
          ),
        ),
      )!);
    }
    if (city) conds.push(ilike(beautyBusinessesTable.city, city));
    if (region) conds.push(ilike(beautyBusinessesTable.region, region));
    if (businessType && businessType !== "all") {
      conds.push(sql`lower(replace(${beautyBusinessesTable.businessType}, '-', '_')) = ${businessType}`);
    }
    if (homeService) conds.push(eq(beautyBusinessesTable.homeServiceAvailable, true));
    if (featuredOnly) {
      conds.push(eq(beautyBusinessesTable.featured, true));
      conds.push(or(
        isNull(beautyBusinessesTable.featuredUntil),
        gte(beautyBusinessesTable.featuredUntil, new Date()),
      )!);
    }
    if (minRating != null && Number.isFinite(minRating)) {
      conds.push(gte(beautyBusinessesTable.avgRating, minRating));
    }
    if (q) {
      conds.push(or(
        ilike(beautyBusinessesTable.name, `%${q}%`),
        ilike(beautyBusinessesTable.description, `%${q}%`),
        ilike(beautyBusinessesTable.city, `%${q}%`),
      )!);
    }
    if (categorySlug) {
      const catDef = beautyCategoryBySlug(categorySlug);
      const typeFallbacks = (catDef?.businessTypes || [])
        .map((t) => t.toLowerCase().replace(/-/g, "_"));
      const linkMatch = sql`EXISTS (
        SELECT 1 FROM beauty_business_categories bbc
        JOIN beauty_categories bc ON bc.id = bbc.category_id
        WHERE bbc.business_id = ${beautyBusinessesTable.id}
          AND bc.slug = ${categorySlug}
          AND bc.is_active = TRUE
      )`;
      if (catDef?.mobileDelivery) {
        conds.push(or(
          linkMatch,
          eq(beautyBusinessesTable.homeServiceAvailable, true),
          sql`lower(replace(${beautyBusinessesTable.businessType}, '-', '_')) IN ('mobile_beauty', 'mobile_barber')`,
          sql`lower(${beautyBusinessesTable.serviceLocationMode}) IN ('at_customer', 'both')`,
        )!);
      } else if (typeFallbacks.length) {
        const inList = typeFallbacks.map((t) => `'${t.replace(/'/g, "")}'`).join(", ");
        conds.push(or(
          linkMatch,
          sql`lower(replace(${beautyBusinessesTable.businessType}, '-', '_')) IN (${sql.raw(inList)})`,
        )!);
      } else {
        conds.push(linkMatch);
      }
    }
    if (maxPriceMinor != null && Number.isFinite(maxPriceMinor)) {
      conds.push(sql`EXISTS (
        SELECT 1 FROM beauty_services bs
        WHERE bs.business_id = ${beautyBusinessesTable.id}
          AND bs.status = 'active'
          AND bs.review_status = 'approved'
          AND bs.price_minor <= ${maxPriceMinor}
      )`);
    }

    const rows = await db.select().from(beautyBusinessesTable)
      .where(and(...conds))
      .orderBy(desc(beautyBusinessesTable.featured), desc(beautyBusinessesTable.avgRating))
      .limit(Math.min(200, limit + offset + 40));

    const out = [];
    for (const row of rows) {
      try {
        const hours = await db.select().from(beautyWorkingHoursTable).where(and(
          eq(beautyWorkingHoursTable.businessId, row.id),
          isNull(beautyWorkingHoursTable.professionalId),
        ));
        const hourRows: BeautyHourRow[] = hours.map((h) => ({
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
        if (radiusKm != null && lat != null && lng != null && distanceKm != null && distanceKm > radiusKm) {
          continue;
        }

        out.push(shapePublicBusiness(row, { openNow, distanceKm, hours }));
      } catch (rowErr) {
        req.log?.warn?.({ err: rowErr, businessId: row.id }, "GET /beauty/businesses skipped row");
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
    req.log?.error?.({ err }, "GET /beauty/businesses failed");
    res.status(500).json({ error: "Unable to load beauty businesses. Please try again." });
  }
});

router.get("/beauty/businesses/:id", optionalAuth, requireBeautyAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Business not found" }); return; }
  const isOwner = Number(req.userId) === Number(row.ownerId);
  const staffBrowse = isBeautyModeratorViewer(req.user);
  if (!canViewUnpublishedBeautyBusiness(row, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  // Approved deep links must open without a country pick (cards / shared URLs).
  // When a country IS known, keep marketplace isolation except for staff QA.
  if (!isOwner && !staffBrowse) {
    const profileCountry = String(req.user?.country || "").trim();
    const queryCountry = String(req.query.country || "").trim();
    const effective = profileCountry || queryCountry;
    if (profileCountry && queryCountry && profileCountry.toLowerCase() !== queryCountry.toLowerCase()) {
      res.status(403).json({ error: "Cannot browse beauty businesses outside your selected country" });
      return;
    }
    if (effective && row.country && String(row.country).toLowerCase() !== effective.toLowerCase()) {
      res.status(404).json({ error: "Business not found" });
      return;
    }
  }

  const [hours, services, professionals, catLinks] = await Promise.all([
    db.select().from(beautyWorkingHoursTable).where(and(
      eq(beautyWorkingHoursTable.businessId, id),
      isNull(beautyWorkingHoursTable.professionalId),
    )),
    db.select().from(beautyServicesTable).where(and(
      eq(beautyServicesTable.businessId, id),
      eq(beautyServicesTable.status, "active"),
      ...(!isOwner && !staffBrowse ? [eq(beautyServicesTable.reviewStatus, "approved")] : []),
    )).orderBy(asc(beautyServicesTable.sortOrder)),
    db.select().from(beautyProfessionalsTable).where(and(
      eq(beautyProfessionalsTable.businessId, id),
      eq(beautyProfessionalsTable.isActive, true),
    )),
    db.select().from(beautyBusinessCategoriesTable)
      .where(eq(beautyBusinessCategoriesTable.businessId, id)),
  ]);

  let categories: Array<{ id: number; slug: string; nameEn: string; kind: string }> = [];
  if (catLinks.length) {
    const cats = await db.select().from(beautyCategoriesTable)
      .where(inArray(beautyCategoriesTable.id, catLinks.map((c) => c.categoryId)));
    categories = cats.map((c) => ({ id: c.id, slug: c.slug, nameEn: c.nameEn, kind: c.kind }));
  }

  const hourRows: BeautyHourRow[] = hours.map((h) => ({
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
  void db.update(beautyBusinessesTable).set({
    profileViews: sql`${beautyBusinessesTable.profileViews} + 1`,
  }).where(eq(beautyBusinessesTable.id, id)).catch(() => undefined);

  res.json({
    business: shapePublicBusiness(row, {
      openNow,
      hours,
      services: services.map(shapePublicService),
      professionals: professionals.map(shapePublicProfessional),
      categories,
      reviewsSummary: { avgRating: row.avgRating, ratingCount: row.ratingCount },
    }),
  });
});

router.get("/beauty/businesses/:id/portfolio", optionalAuth, requireBeautyAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [biz] = await db.select().from(beautyBusinessesTable).where(eq(beautyBusinessesTable.id, id)).limit(1);
  if (!biz || !canViewUnpublishedBeautyBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const where = and(
    eq(beautyPortfolioItemsTable.businessId, id),
    eq(beautyPortfolioItemsTable.status, "published"),
  );
  const [countRow] = await db.select({ c: sql<number>`count(*)::int` })
    .from(beautyPortfolioItemsTable).where(where);
  const items = await db.select().from(beautyPortfolioItemsTable).where(where)
    .orderBy(desc(beautyPortfolioItemsTable.createdAt))
    .limit(limit)
    .offset(offset);
  const total = countRow?.c ?? items.length;
  res.json({
    items,
    pagination: {
      limit,
      offset,
      total,
      hasMore: offset + items.length < total,
      nextOffset: offset + items.length < total ? offset + items.length : null,
    },
  });
});

router.get("/beauty/businesses/:id/reviews", optionalAuth, requireBeautyAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [biz] = await db.select().from(beautyBusinessesTable).where(eq(beautyBusinessesTable.id, id)).limit(1);
  if (!biz || !canViewUnpublishedBeautyBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const reviews = await db.select().from(beautyReviewsTable).where(and(
    eq(beautyReviewsTable.businessId, id),
    eq(beautyReviewsTable.status, "published"),
  )).orderBy(desc(beautyReviewsTable.createdAt)).limit(limit).offset(offset);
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
      professionalId: r.professionalId,
      createdAt: r.createdAt.toISOString(),
    })),
    avgRating: biz.avgRating,
    ratingCount: biz.ratingCount,
  });
});

router.get("/beauty/professionals/:id", optionalAuth, requireBeautyAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [pro] = await db.select().from(beautyProfessionalsTable)
    .where(eq(beautyProfessionalsTable.id, id)).limit(1);
  if (!pro || !pro.isActive) { res.status(404).json({ error: "Professional not found" }); return; }
  const [biz] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, pro.businessId)).limit(1);
  if (!biz || !canViewUnpublishedBeautyBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Professional not found" }); return;
  }
  const isOwner = Number(req.userId) === Number(biz.ownerId);
  const staffBrowse = isBeautyModeratorViewer(req.user);
  const assignments = await db.select().from(beautyServiceAssignmentsTable)
    .where(eq(beautyServiceAssignmentsTable.professionalId, id));
  let services: Array<ReturnType<typeof shapePublicService>> = [];
  if (assignments.length) {
    const svc = await db.select().from(beautyServicesTable).where(and(
      inArray(beautyServicesTable.id, assignments.map((a) => a.serviceId)),
      eq(beautyServicesTable.status, "active"),
      ...(!isOwner && !staffBrowse ? [eq(beautyServicesTable.reviewStatus, "approved")] : []),
    ));
    services = svc.map(shapePublicService);
  }
  res.json({
    professional: shapePublicProfessional(pro),
    business: shapePublicBusiness(biz),
    services,
  });
});

router.get("/beauty/services/:id", optionalAuth, requireBeautyAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [svc] = await db.select().from(beautyServicesTable)
    .where(eq(beautyServicesTable.id, id)).limit(1);
  if (!svc) { res.status(404).json({ error: "Service not found" }); return; }
  const [biz] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, svc.businessId)).limit(1);
  if (!biz || !canViewUnpublishedBeautyBusiness(biz, req.userId, req.user)) {
    res.status(404).json({ error: "Service not found" }); return;
  }
  if (!canViewBeautyServiceItem(svc, req.userId, req.user, biz.ownerId)) {
    res.status(404).json({ error: "Service not found" }); return;
  }
  const assignments = await db.select().from(beautyServiceAssignmentsTable)
    .where(eq(beautyServiceAssignmentsTable.serviceId, id));
  let professionals: Array<ReturnType<typeof shapePublicProfessional>> = [];
  if (assignments.length) {
    const pros = await db.select().from(beautyProfessionalsTable).where(and(
      inArray(beautyProfessionalsTable.id, assignments.map((a) => a.professionalId)),
      eq(beautyProfessionalsTable.isActive, true),
    ));
    professionals = pros.map(shapePublicProfessional);
  } else {
    // No explicit assignments → any active staff at the business can perform it.
    const pros = await db.select().from(beautyProfessionalsTable).where(and(
      eq(beautyProfessionalsTable.businessId, svc.businessId),
      eq(beautyProfessionalsTable.isActive, true),
    ));
    professionals = pros.map(shapePublicProfessional);
  }
  res.json({
    service: shapePublicService(svc),
    business: shapePublicBusiness(biz),
    professionals,
  });
});

router.get("/beauty/availability", requireBeautyAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.query.businessId);
  const serviceId = Number(req.query.serviceId);
  const professionalId = req.query.professionalId != null && req.query.professionalId !== ""
    ? Number(req.query.professionalId)
    : null;
  const date = String(req.query.date || "").trim();
  const serviceLocation = String(req.query.serviceLocation || "").trim() || undefined;

  if (!Number.isFinite(businessId) || !Number.isFinite(serviceId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "businessId, serviceId, and date (YYYY-MM-DD) are required" });
    return;
  }

  const [biz] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, businessId)).limit(1);
  if (!biz || !isPubliclyVisibleModulePublication({ status: biz.status })) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (biz.vacationMode || biz.temporarilyClosed) {
    res.json({ slots: [], date, timezone: biz.timezone, reason: "closed" });
    return;
  }

  const [service] = await db.select().from(beautyServicesTable).where(and(
    eq(beautyServicesTable.id, serviceId),
    eq(beautyServicesTable.businessId, businessId),
    eq(beautyServicesTable.status, "active"),
    eq(beautyServicesTable.reviewStatus, "approved"),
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
  if (professionalId != null && Number.isFinite(professionalId)) {
    candidatePros.push(professionalId);
  } else {
    const assignments = await db.select().from(beautyServiceAssignmentsTable)
      .where(eq(beautyServiceAssignmentsTable.serviceId, serviceId));
    if (assignments.length) {
      const pros = await db.select().from(beautyProfessionalsTable).where(and(
        inArray(beautyProfessionalsTable.id, assignments.map((a) => a.professionalId)),
        eq(beautyProfessionalsTable.isActive, true),
      ));
      for (const p of pros) candidatePros.push(p.id);
    } else {
      candidatePros.push(null);
    }
  }

  const byPro: Array<{ professionalId: number | null; slots: string[] }> = [];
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
    byPro.push({ professionalId: proId, slots });
  }

  const allSlots = [...new Set(byPro.flatMap((p) => p.slots))].sort();
  res.json({
    date,
    timezone: biz.timezone,
    slots: allSlots,
    byProfessional: byPro,
    service: shapePublicService(service),
  });
});

/* ─── ONBOARDING ─────────────────────────────────────────────────────────── */

router.post("/beauty/businesses", requireBeautyAuthAccess, requireNotRestricted, requireSellerModule, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const name = String(body.name || "").trim().slice(0, 120);
  const country = canonicalizeMarketplaceCountry(body.country) || "";
  const city = String(body.city || "").trim();
  const businessType = normalizeBusinessType(String(body.businessType || "beauty_studio"));
  if (name.length < 2 || !country || !city) {
    res.status(400).json({ error: "Name, country, and city are required" }); return;
  }
  if (!ALLOWED_BUSINESS_TYPES.has(businessType)) {
    res.status(400).json({
      error: "Invalid business type",
      allowed: [...ALLOWED_BUSINESS_TYPES],
    });
    return;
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
    const [clash] = await db.select({ id: beautyBusinessesTable.id })
      .from(beautyBusinessesTable).where(eq(beautyBusinessesTable.slug, slug)).limit(1);
    if (!clash) break;
    slug = `${baseSlug}-${Math.floor(Math.random() * 9000 + 1000)}`;
  }

  const [created] = await db.insert(beautyBusinessesTable).values({
    ownerId: req.userId!,
    businessType,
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
    city,
    streetAddress: String(body.streetAddress || "").trim(),
    postalCode: body.postalCode ? String(body.postalCode) : null,
    latitude: body.latitude != null ? Number(body.latitude) : null,
    longitude: body.longitude != null ? Number(body.longitude) : null,
    timezone: String(body.timezone || "America/Port-au-Prince"),
    privateResidentialAddress: body.privateResidentialAddress
      ? String(body.privateResidentialAddress).slice(0, 500)
      : null,
    publicAddress: body.publicAddress ? String(body.publicAddress).slice(0, 500) : null,
    showPublicAddress: body.showPublicAddress !== false,
    serviceLocationMode: String(body.serviceLocationMode || "at_business"),
    homeServiceAvailable: !!body.homeServiceAvailable,
    serviceRadiusKm: body.serviceRadiusKm != null ? Number(body.serviceRadiusKm) : 10,
    travelFeeMinor: body.travelFeeMinor != null ? Math.max(0, Math.floor(Number(body.travelFeeMinor))) : 0,
    currency: String(body.currency || "USD").toUpperCase().slice(0, 3),
    status: "draft",
    onboardingStep: Number(body.onboardingStep) || 1,
    termsAcceptedAt: body.termsAccepted === true ? new Date() : null,
  }).returning();

  const defaultHours = Array.from({ length: 7 }, (_, weekday) => ({
    businessId: created.id,
    professionalId: null as number | null,
    weekday,
    isClosed: weekday === 0,
    openTime: "09:00",
    closeTime: "18:00",
    breakStart: null as string | null,
    breakEnd: null as string | null,
  }));
  await db.insert(beautyWorkingHoursTable).values(defaultHours);

  // Owner as default professional
  await db.insert(beautyProfessionalsTable).values({
    businessId: created.id,
    userId: req.userId!,
    fullName: String(body.ownerName || req.user?.name || name).slice(0, 120),
    role: "owner",
    inviteStatus: "active",
    isActive: true,
  });

  // Reuse any prior verified identity across Flexa modules.
  const priorBeautyIdentity = await userHasVerifiedIdentity(req.userId!);
  if (priorBeautyIdentity.ok) {
    await db.update(beautyBusinessesTable).set({
      identityStatus: "verified",
      identityRejectionReason: null,
      updatedAt: new Date(),
    }).where(eq(beautyBusinessesTable.id, created.id));
  }

  // Link one or more primary marketplace categories (max 12).
  let categoryIds = Array.isArray(body.categoryIds)
    ? body.categoryIds.map(Number).filter(Number.isFinite).slice(0, 12)
    : [];
  if (!categoryIds.length && Array.isArray(body.categorySlugs)) {
    await ensureDefaultCategories();
    const slugs = body.categorySlugs.map(String).filter(Boolean).slice(0, 12);
    if (slugs.length) {
      const rows = await db.select({ id: beautyCategoriesTable.id, slug: beautyCategoriesTable.slug })
        .from(beautyCategoriesTable)
        .where(inArray(beautyCategoriesTable.slug, slugs));
      categoryIds = rows.map((r) => r.id);
    }
  }
  if (categoryIds.length) {
    await db.insert(beautyBusinessCategoriesTable).values(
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

  res.status(201).json({ business: shapeOwnerBusiness(created) });
});

router.get("/beauty/my-businesses", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.ownerId, req.userId!))
    .orderBy(desc(beautyBusinessesTable.updatedAt));
  res.json({ businesses: rows.map(shapeOwnerBusiness) });
});

router.get("/beauty/my-businesses/:id", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const access = await canAccessBeautyCenter(req.userId!, id, req.user);
  if (!access.ok || !access.business) { res.status(404).json({ error: "Not found" }); return; }
  const biz = access.business;
  const portfolioLimit = Math.min(100, Math.max(1, Number(req.query.portfolioLimit) || 48));
  const portfolioOffset = Math.max(0, Number(req.query.portfolioOffset) || 0);
  const [hours, services, professionals, catLinks, portfolioCountRow, portfolio] = await Promise.all([
    db.select().from(beautyWorkingHoursTable).where(eq(beautyWorkingHoursTable.businessId, id)),
    db.select().from(beautyServicesTable).where(eq(beautyServicesTable.businessId, id))
      .orderBy(asc(beautyServicesTable.sortOrder)),
    db.select().from(beautyProfessionalsTable).where(eq(beautyProfessionalsTable.businessId, id)),
    db.select().from(beautyBusinessCategoriesTable)
      .where(eq(beautyBusinessCategoriesTable.businessId, id)),
    db.select({ c: sql<number>`count(*)::int` }).from(beautyPortfolioItemsTable)
      .where(eq(beautyPortfolioItemsTable.businessId, id)),
    db.select().from(beautyPortfolioItemsTable).where(eq(beautyPortfolioItemsTable.businessId, id))
      .orderBy(desc(beautyPortfolioItemsTable.createdAt))
      .limit(portfolioLimit)
      .offset(portfolioOffset),
  ]);
  let categories: Array<{ id: number; slug: string; nameEn: string; kind: string }> = [];
  if (catLinks.length) {
    const cats = await db.select().from(beautyCategoriesTable)
      .where(inArray(beautyCategoriesTable.id, catLinks.map((c) => c.categoryId)));
    categories = cats.map((c) => ({ id: c.id, slug: c.slug, nameEn: c.nameEn, kind: c.kind }));
  }
  const portfolioTotal = portfolioCountRow[0]?.c ?? portfolio.length;
  res.json({
    business: {
      ...shapeOwnerBusiness(biz),
      categories,
    },
    hours,
    services: services.map(shapePublicService),
    professionals,
    portfolio,
    portfolioPagination: {
      limit: portfolioLimit,
      offset: portfolioOffset,
      total: portfolioTotal,
      hasMore: portfolioOffset + portfolio.length < portfolioTotal,
      nextOffset: portfolioOffset + portfolio.length < portfolioTotal
        ? portfolioOffset + portfolio.length
        : null,
    },
  });
});

router.patch("/beauty/my-businesses/:id", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const existing = await loadOwnerBusiness(req.userId!, id);
  if (!existing && !isStaff(req.user)) { res.status(404).json({ error: "Not found" }); return; }
  const row = existing ?? (await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, id)).limit(1))[0];
  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof beautyBusinessesTable.$inferInsert> = { updatedAt: new Date() };

  for (const key of [
    "name", "description", "logoUrl", "coverUrl", "region", "city", "streetAddress",
    "postalCode", "timezone", "privateResidentialAddress", "publicAddress", "email",
    "serviceLocationMode", "currency",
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
  if (body.travelFeeMinor != null) patch.travelFeeMinor = Math.max(0, Math.floor(Number(body.travelFeeMinor)));
  if (body.bookingLeadMinutes != null) patch.bookingLeadMinutes = Math.max(0, Math.floor(Number(body.bookingLeadMinutes)));
  if (body.latitude != null) patch.latitude = Number(body.latitude);
  if (body.longitude != null) patch.longitude = Number(body.longitude);
  if (body.onboardingStep != null) patch.onboardingStep = Math.max(1, Math.floor(Number(body.onboardingStep)));
  if (body.businessType != null) {
    const bt = normalizeBusinessType(String(body.businessType));
    if (!ALLOWED_BUSINESS_TYPES.has(bt)) {
      res.status(400).json({ error: "Invalid business type" }); return;
    }
    patch.businessType = bt;
  }
  if (body.termsAccepted === true && !row.termsAcceptedAt) {
    patch.termsAcceptedAt = new Date();
  }

  if (body.submit === true) {
    if (!row.name || String(row.name).trim().length < 2 || !row.city || !row.country) {
      res.status(400).json({ error: "Incomplete business profile" }); return;
    }
    const effectivePhone = Object.prototype.hasOwnProperty.call(patch, "phone")
      ? (patch.phone as string | null)
      : row.phone;
    if (!isValidBusinessPhone(effectivePhone)) {
      res.status(400).json({ error: "A valid business phone is required before submission" }); return;
    }
    Object.assign(patch, startModuleReviewClock());
  }

  const [updated] = await db.update(beautyBusinessesTable).set(patch)
    .where(eq(beautyBusinessesTable.id, id)).returning();

  let patchCategoryIds: number[] | null = null;
  if (Array.isArray(body.categoryIds)) {
    patchCategoryIds = body.categoryIds.map(Number).filter(Number.isFinite).slice(0, 12);
  } else if (Array.isArray(body.categorySlugs)) {
    await ensureDefaultCategories();
    const slugs = body.categorySlugs.map(String).filter(Boolean).slice(0, 12);
    if (slugs.length) {
      const rows = await db.select({ id: beautyCategoriesTable.id })
        .from(beautyCategoriesTable)
        .where(inArray(beautyCategoriesTable.slug, slugs));
      patchCategoryIds = rows.map((r) => r.id);
    } else {
      patchCategoryIds = [];
    }
  }
  if (patchCategoryIds) {
    await db.delete(beautyBusinessCategoriesTable)
      .where(eq(beautyBusinessCategoriesTable.businessId, id));
    const ids = patchCategoryIds;
    if (ids.length) {
      await db.insert(beautyBusinessCategoriesTable).values(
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

  if (body.submit === true && updated) {
    await notifyBeautyStaffOfSubmission({
      actorId: req.userId!,
      businessId: id,
      name: updated.name || row.name || "Business",
      city: updated.city ?? row.city,
      country: updated.country ?? row.country,
    });
  }

  res.json({ business: shapeOwnerBusiness(updated) });
});

router.put("/beauty/my-businesses/:id/hours", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business && !isStaff(req.user)) { res.status(404).json({ error: "Not found" }); return; }
  if (!business) {
    const [row] = await db.select().from(beautyBusinessesTable)
      .where(eq(beautyBusinessesTable.id, id)).limit(1);
    if (!row) { res.status(404).json({ error: "Not found" }); return; }
  }

  const hours = Array.isArray(req.body?.hours) ? req.body.hours : [];
  const professionalId = req.body?.professionalId != null ? Number(req.body.professionalId) : null;

  if (professionalId != null) {
    await db.delete(beautyWorkingHoursTable).where(and(
      eq(beautyWorkingHoursTable.businessId, id),
      eq(beautyWorkingHoursTable.professionalId, professionalId),
    ));
  } else {
    await db.delete(beautyWorkingHoursTable).where(and(
      eq(beautyWorkingHoursTable.businessId, id),
      isNull(beautyWorkingHoursTable.professionalId),
    ));
  }

  const rows = hours.slice(0, 7).map((h: any) => ({
    businessId: id,
    professionalId,
    weekday: Number(h.weekday),
    isClosed: !!h.isClosed,
    openTime: h.openTime ? String(h.openTime) : null,
    closeTime: h.closeTime ? String(h.closeTime) : null,
    breakStart: h.breakStart ? String(h.breakStart) : null,
    breakEnd: h.breakEnd ? String(h.breakEnd) : null,
  })).filter((h: { weekday: number }) => h.weekday >= 0 && h.weekday <= 6);

  if (rows.length) await db.insert(beautyWorkingHoursTable).values(rows);
  const saved = await db.select().from(beautyWorkingHoursTable)
    .where(eq(beautyWorkingHoursTable.businessId, id));
  res.json({ hours: saved });
});

function isValidPublicImageUrl(raw: unknown): boolean {
  const u = String(raw || "").trim();
  if (!u) return false;
  if (!/^https?:\/\//i.test(u)) return false;
  if (/^(data:|blob:|file:)/i.test(u)) return false;
  return true;
}

router.post("/beauty/my-businesses/:id/services", requireBeautyAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const name = String(body.name || "").trim().slice(0, 160);
  if (!name) {
    res.status(400).json({ error: "name is required" }); return;
  }
  let priceMinor: number;
  let currency: string;
  try {
    priceMinor = parsePriceMinor(body.priceMinor);
    currency = parseCurrencyCode(body.currency || business.currency || "USD");
  } catch (err: any) {
    const code = String(err?.message || err);
    res.status(err?.http || 400).json({
      error: code === "INVALID_CURRENCY" ? "Invalid currency" : "Invalid price",
      code: code === "INVALID_CURRENCY" ? "INVALID_CURRENCY" : "INVALID_PRICE",
      detail: err?.detail || undefined,
    });
    return;
  }
  const status = String(body.status || "active");
  const imageUrl = body.imageUrl ? String(body.imageUrl).trim() : "";
  let travelFeeMinor = 0;
  let depositMinor = 0;
  try {
    if (body.travelFeeMinor != null) travelFeeMinor = parsePriceMinor(body.travelFeeMinor, "travelFeeMinor");
    if (body.depositMinor != null) depositMinor = parsePriceMinor(body.depositMinor, "depositMinor");
  } catch (err: any) {
    res.status(err?.http || 400).json({
      error: "Invalid fee amount",
      code: String(err?.message || err),
      detail: err?.detail || undefined,
    });
    return;
  }

  const categorySlug = body.categorySlug != null ? String(body.categorySlug).trim().slice(0, 64) : null;
  const subcategorySlug = body.subcategorySlug != null ? String(body.subcategorySlug).trim().slice(0, 64) : null;
  if (categorySlug && !isBeautyServiceStyleCategoryId(categorySlug)) {
    res.status(400).json({ error: "Invalid categorySlug", code: "INVALID_CATEGORY" }); return;
  }
  if (categorySlug && subcategorySlug && !isBeautyServiceStyleSubcategory(categorySlug, subcategorySlug)) {
    res.status(400).json({ error: "Invalid subcategorySlug", code: "INVALID_SUBCATEGORY" }); return;
  }

  const beautyAttrsRaw =
    body.categoryAttributes && typeof body.categoryAttributes === "object" && !Array.isArray(body.categoryAttributes)
      ? body.categoryAttributes as Record<string, unknown>
      : {};
  let beautyCategoryAttributes: Record<string, unknown> = {};
  let beautyFormSchemaVersion = "1.0";
  // Style taxonomy uses categorySlug (e.g. salon-cuts); form schemas use primary category (e.g. beauty-studio).
  const formCategoryCandidate = String(
    body.primaryCategorySlug || body.formCategorySlug || body.businessCategorySlug || "",
  )
    .trim()
    .toLowerCase();
  const primaryBeautySlug = isOfficialMarketplaceCategory("beauty", formCategoryCandidate)
    ? formCategoryCandidate
    : null;
  if (primaryBeautySlug && (Object.keys(beautyAttrsRaw).length > 0 || body.requireCategoryForm === true)) {
    const locRaw = String(
      beautyAttrsRaw.serviceLocation || body.serviceLocation || "at_business",
    );
    const mappedServiceLocation =
      locRaw === "at_customer" || locRaw === "home_visit"
        ? "home_visit"
        : locRaw === "both"
          ? "both"
          : "studio";
    const validated = validateMarketplaceCategoryForm({
      module: "beauty",
      categorySlug: primaryBeautySlug,
      purpose: "publish",
      attributes: {
        serviceName: name,
        description: String(body.description || ""),
        durationMinutes: Math.max(5, Math.floor(Number(body.durationMinutes) || 60)),
        currency,
        priceMinor,
        ...beautyAttrsRaw,
        serviceLocation: mappedServiceLocation,
      },
      allowedCurrencies: ["USD", "HTG", "DOP", "CAD", "EUR"],
    });
    if (!validated.ok) {
      res.status(400).json({ error: "Invalid beauty category form", code: "CATEGORY_FORM_INVALID", details: validated.errors });
      return;
    }
    beautyCategoryAttributes = validated.attributes;
    beautyFormSchemaVersion = validated.schemaVersion;
  }

  const rawImageUrls = Array.isArray(body.imageUrls) ? body.imageUrls : [];
  const imageUrls = rawImageUrls
    .map((u: unknown) => String(u || "").trim())
    .filter((u: string) => isValidPublicImageUrl(u))
    .slice(0, 6);
  const coverUrl = imageUrl || imageUrls[0] || "";
  if (status === "active" && !isValidPublicImageUrl(coverUrl)) {
    res.status(400).json({ error: "A valid service image is required before publishing" });
    return;
  }

  const acceptedPaymentModes = Array.isArray(body.acceptedPaymentModes)
    ? body.acceptedPaymentModes.map((m: unknown) => String(m)).filter((m: string) =>
      ["full", "deposit", "pay_at_location"].includes(m)
    )
    : ["full", "deposit", "pay_at_location"];
  if (!acceptedPaymentModes.length) {
    res.status(400).json({ error: "At least one payment mode is required" }); return;
  }

  const wantsDeposit = acceptedPaymentModes.includes("deposit");
  const depositRequired = body.depositRequired != null ? !!body.depositRequired : wantsDeposit;
  const depositType = String(body.depositType || (wantsDeposit ? "percent" : "fixed"));
  const depositValue = body.depositMinor != null
    ? depositMinor
    : (wantsDeposit && depositType === "percent" ? 20 : depositMinor);

  const variations = Array.isArray(body.variations)
    ? body.variations.slice(0, 20).map((v: any, i: number) => ({
      id: String(v?.id || `var-${i + 1}`).slice(0, 64),
      name: String(v?.name || "").trim().slice(0, 120),
      priceMinor: Math.max(0, Math.floor(Number(v?.priceMinor) || 0)),
      durationMinutes: Math.max(5, Math.floor(Number(v?.durationMinutes) || 30)),
    })).filter((v: { name: string }) => v.name.length > 0)
    : [];

  const serviceLocationRaw = String(body.serviceLocation || "at_business");
  const serviceLocation = ["at_business", "at_customer", "both"].includes(serviceLocationRaw)
    ? serviceLocationRaw
    : "at_business";

  const [created] = await db.insert(beautyServicesTable).values({
    businessId: id,
    categoryId: body.categoryId != null ? Number(body.categoryId) : null,
    categorySlug,
    subcategorySlug,
    categoryAttributes: beautyCategoryAttributes,
    formSchemaVersion: beautyFormSchemaVersion,
    name,
    description: String(body.description || "").slice(0, 4000),
    imageUrl: coverUrl || null,
    imageUrls: coverUrl ? [coverUrl, ...imageUrls.filter((u: string) => u !== coverUrl)].slice(0, 6) : [],
    variations,
    acceptedPaymentModes,
    sourceLanguage: ["en", "fr", "ht", "es"].includes(String(body.sourceLanguage || ""))
      ? String(body.sourceLanguage)
      : "en",
    priceType: String(body.priceType || "fixed"),
    priceMinor,
    currency,
    durationMinutes: Math.max(5, Math.floor(Number(body.durationMinutes) || 60)),
    prepMinutes: Math.max(0, Math.floor(Number(body.prepMinutes) || 0)),
    cleanupMinutes: Math.max(0, Math.floor(Number(body.cleanupMinutes) || 0)),
    serviceLocation,
    travelFeeMinor,
    depositRequired,
    depositMinor: depositValue,
    depositType,
    preparationInstructions: String(body.preparationInstructions || ""),
    cancellationPolicy: String(body.cancellationPolicy || ""),
    status,
    sortOrder: Math.floor(Number(body.sortOrder) || 0),
    ...(status === "active" ? moduleItemReviewClockFields() : {}),
  }).returning();

  if (Array.isArray(body.professionalIds) && body.professionalIds.length) {
    const proIds = body.professionalIds.map(Number).filter(Number.isFinite);
    if (proIds.length) {
      await db.insert(beautyServiceAssignmentsTable).values(
        proIds.map((professionalId: number) => ({ serviceId: created.id, professionalId })),
      );
    }
  }

  res.status(201).json({ service: shapePublicService(created) });
});

router.patch("/beauty/my-businesses/:id/services/:serviceId", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const serviceId = Number(req.params.serviceId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const [svc] = await db.select().from(beautyServicesTable).where(and(
    eq(beautyServicesTable.id, serviceId),
    eq(beautyServicesTable.businessId, id),
  )).limit(1);
  if (!svc) { res.status(404).json({ error: "Service not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof beautyServicesTable.$inferInsert> = { updatedAt: new Date() };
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
  if (body.priceType != null) patch.priceType = String(body.priceType);
  try {
    if (body.priceMinor != null) patch.priceMinor = parsePriceMinor(body.priceMinor);
    if (body.currency != null) patch.currency = parseCurrencyCode(body.currency);
    if (body.travelFeeMinor != null) patch.travelFeeMinor = parsePriceMinor(body.travelFeeMinor, "travelFeeMinor");
    if (body.depositMinor != null) patch.depositMinor = parsePriceMinor(body.depositMinor, "depositMinor");
  } catch (err: any) {
    res.status(err?.http || 400).json({
      error: String(err?.message) === "INVALID_CURRENCY" ? "Invalid currency" : "Invalid price",
      code: String(err?.message || err),
      detail: err?.detail || undefined,
    });
    return;
  }
  if (body.durationMinutes != null) patch.durationMinutes = Math.max(5, Math.floor(Number(body.durationMinutes)));
  if (body.prepMinutes != null) patch.prepMinutes = Math.max(0, Math.floor(Number(body.prepMinutes)));
  if (body.cleanupMinutes != null) patch.cleanupMinutes = Math.max(0, Math.floor(Number(body.cleanupMinutes)));
  if (body.serviceLocation != null) patch.serviceLocation = String(body.serviceLocation);
  if (typeof body.depositRequired === "boolean") patch.depositRequired = body.depositRequired;
  if (body.depositType != null) patch.depositType = String(body.depositType);
  if (body.preparationInstructions != null) patch.preparationInstructions = String(body.preparationInstructions);
  if (body.cancellationPolicy != null) patch.cancellationPolicy = String(body.cancellationPolicy);
  if (body.status != null) patch.status = String(body.status);
  if (body.sortOrder != null) patch.sortOrder = Math.floor(Number(body.sortOrder));
  if (body.categoryId !== undefined) patch.categoryId = body.categoryId != null ? Number(body.categoryId) : null;
  if (body.categorySlug !== undefined) {
    const slug = body.categorySlug ? String(body.categorySlug).trim().slice(0, 64) : null;
    if (slug && !isBeautyServiceStyleCategoryId(slug)) {
      res.status(400).json({ error: "Invalid categorySlug", code: "INVALID_CATEGORY" }); return;
    }
    patch.categorySlug = slug;
  }
  if (body.subcategorySlug !== undefined) {
    const cat = (patch.categorySlug ?? svc.categorySlug) as string | null;
    const sub = body.subcategorySlug ? String(body.subcategorySlug).trim().slice(0, 64) : null;
    if (cat && sub && !isBeautyServiceStyleSubcategory(cat, sub)) {
      res.status(400).json({ error: "Invalid subcategorySlug", code: "INVALID_SUBCATEGORY" }); return;
    }
    patch.subcategorySlug = sub;
  }
  if (Array.isArray(body.imageUrls)) {
    const urls = body.imageUrls
      .map((u: unknown) => String(u || "").trim())
      .filter((u: string) => isValidPublicImageUrl(u))
      .slice(0, 6);
    patch.imageUrls = urls;
    if (!patch.imageUrl && urls[0]) patch.imageUrl = urls[0];
  }
  if (Array.isArray(body.acceptedPaymentModes)) {
    const modes = body.acceptedPaymentModes.map((m: unknown) => String(m)).filter((m: string) =>
      ["full", "deposit", "pay_at_location"].includes(m)
    );
    if (!modes.length) {
      res.status(400).json({ error: "At least one payment mode is required" }); return;
    }
    patch.acceptedPaymentModes = modes;
  }
  if (Array.isArray(body.variations)) {
    patch.variations = body.variations.slice(0, 20).map((v: any, i: number) => ({
      id: String(v?.id || `var-${i + 1}`).slice(0, 64),
      name: String(v?.name || "").trim().slice(0, 120),
      priceMinor: Math.max(0, Math.floor(Number(v?.priceMinor) || 0)),
      durationMinutes: Math.max(5, Math.floor(Number(v?.durationMinutes) || 30)),
    })).filter((v: { name: string }) => v.name.length > 0);
  }
  if (body.sourceLanguage != null && ["en", "fr", "ht", "es"].includes(String(body.sourceLanguage))) {
    patch.sourceLanguage = String(body.sourceLanguage);
  }

  const nextStatus = patch.status ?? svc.status;
  const nextImage = patch.imageUrl !== undefined ? patch.imageUrl : svc.imageUrl;
  const nextUrls = (patch.imageUrls as string[] | undefined)
    ?? (Array.isArray(svc.imageUrls) ? svc.imageUrls : []);
  if (nextStatus === "active" && !isValidPublicImageUrl(nextImage) && !nextUrls.some(isValidPublicImageUrl)) {
    res.status(400).json({ error: "A valid service image is required before activating" });
    return;
  }
  if (nextStatus === "active" && svc.status !== "active") {
    Object.assign(patch, moduleItemReviewClockFields());
  }

  const [updated] = await db.update(beautyServicesTable).set(patch)
    .where(eq(beautyServicesTable.id, serviceId)).returning();

  if (Array.isArray(body.professionalIds)) {
    await db.delete(beautyServiceAssignmentsTable)
      .where(eq(beautyServiceAssignmentsTable.serviceId, serviceId));
    const proIds = body.professionalIds.map(Number).filter(Number.isFinite);
    if (proIds.length) {
      await db.insert(beautyServiceAssignmentsTable).values(
        proIds.map((professionalId: number) => ({ serviceId, professionalId })),
      );
    }
  }

  res.json({ service: shapePublicService(updated) });
});

router.post("/beauty/my-businesses/:id/professionals", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const fullName = String(body.fullName || "").trim().slice(0, 120);
  if (!fullName) { res.status(400).json({ error: "fullName is required" }); return; }

  const [created] = await db.insert(beautyProfessionalsTable).values({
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

  res.status(201).json({ professional: created });
});

router.patch("/beauty/my-businesses/:id/professionals/:proId", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const proId = Number(req.params.proId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const [pro] = await db.select().from(beautyProfessionalsTable).where(and(
    eq(beautyProfessionalsTable.id, proId),
    eq(beautyProfessionalsTable.businessId, id),
  )).limit(1);
  if (!pro) { res.status(404).json({ error: "Professional not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof beautyProfessionalsTable.$inferInsert> = { updatedAt: new Date() };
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

  const [updated] = await db.update(beautyProfessionalsTable).set(patch)
    .where(eq(beautyProfessionalsTable.id, proId)).returning();
  res.json({ professional: updated });
});

router.post("/beauty/my-businesses/:id/portfolio", requireBeautyAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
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

  const [created] = await db.insert(beautyPortfolioItemsTable).values({
    businessId: id,
    professionalId: body.professionalId != null ? Number(body.professionalId) : null,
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

router.delete("/beauty/my-businesses/:id/portfolio/:itemId", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  await db.delete(beautyPortfolioItemsTable).where(and(
    eq(beautyPortfolioItemsTable.id, itemId),
    eq(beautyPortfolioItemsTable.businessId, id),
  ));
  res.json({ ok: true });
});

/* ─── Identity verification ───────────────────────────────────────────────── */

router.get("/beauty/identity/privacy-notice", requireBeautyAccess, (_req, res) => {
  res.json({ notice: BEAUTY_PRIVACY_NOTICE });
});

router.get("/beauty/identity/document", requireAuth, serveBeautyIdentityDocument);

router.get("/beauty/my-businesses/:id/identity", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const business = await loadOwnerBusiness(req.userId!, id);
  if (!business) { res.status(404).json({ error: "Not found" }); return; }
  const latest = await latestIdentityForBusiness(id);
  const prior = await userHasVerifiedIdentity(req.userId!);
  res.json({
    identityStatus: business.identityStatus,
    identityRejectionReason: business.identityRejectionReason,
    notice: BEAUTY_PRIVACY_NOTICE,
    identity: publicIdentityStatus(latest),
    canReusePriorIdentity: prior.ok && business.identityStatus !== "verified",
    priorIdentity: { ok: prior.ok, source: prior.source },
  });
});

router.post(
  "/beauty/my-businesses/:id/identity",
  requireBeautyAuthAccess,
  (req, res, next) => {
    const ct = String(req.headers["content-type"] || "");
    if (ct.includes("multipart/form-data")) {
      beautyDocUpload.fields([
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
    const business = await loadOwnerBusiness(req.userId!, id);
    if (!business) { res.status(404).json({ error: "Not found" }); return; }

    if (req.body?.reuseMarketKyc === "true" || req.body?.reuseMarketKyc === true) {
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
      const [created] = await db.insert(beautyIdentityVerificationsTable).values({
        businessId: id,
        userId: req.userId!,
        legalName: user?.name || business.name || "Verified owner",
        countryOfResidence: user?.country || business.country || "",
        documentIssuingCountry: user?.country || business.country || "",
        documentType: "national_id",
        documentFrontKey: `beauty-idv/${req.userId}/${reuseTag}`,
        selfieKey: `beauty-idv/${req.userId}/${reuseTag}-selfie`,
        privacyNoticeAcceptedAt: new Date(),
        status: "verified",
        reusedMarketKyc: prior.source === "market_kyc",
        reviewedAt: new Date(),
      }).returning();
      await db.update(beautyBusinessesTable).set({
        identityStatus: "verified",
        identityRejectionReason: null,
        updatedAt: new Date(),
      }).where(eq(beautyBusinessesTable.id, id));
      await writeAudit({
        actorId: req.userId!,
        businessId: id,
        action: "identity_reuse_prior_verification",
        entityType: "identity_verification",
        entityId: created.id,
      });
      res.status(201).json({
        identity: publicIdentityStatus(created),
        notice: BEAUTY_PRIVACY_NOTICE,
        priorIdentity: { ok: true, source: prior.source },
      });
      return;
    }

    const privacyOk =
      req.body?.privacyAccepted === "true"
      || req.body?.privacyAccepted === true
      || req.body?.privacyNoticeAccepted === true
      || req.body?.privacyNoticeAccepted === "true";
    if (!privacyOk) {
      res.status(400).json({ error: "Privacy notice must be accepted", notice: BEAUTY_PRIVACY_NOTICE });
      return;
    }

    const legalName = String(req.body?.legalName || "").trim();
    const countryOfResidence = String(req.body?.countryOfResidence || business.country || "").trim();
    const documentIssuingCountry = String(req.body?.documentIssuingCountry || business.country || "").trim();
    const documentType = String(req.body?.documentType || "").trim();
    if (
      !legalName
      || !countryOfResidence
      || !documentIssuingCountry
      || !["passport", "national_id", "driving_license", "other"].includes(documentType)
    ) {
      res.status(400).json({ error: "Invalid identity fields" });
      return;
    }

    const userId = req.userId!;
    let documentFrontKey: string | null = null;
    let documentBackKey: string | null = null;
    let selfieKey: string | null = null;
    let businessDocKey: string | null = null;

    const files = req.files as { [k: string]: Express.Multer.File[] } | undefined;
    const front = files?.documentFront?.[0];
    const selfie = files?.selfie?.[0];

    if (front || selfie) {
      if (!front || !selfie) {
        res.status(400).json({ error: "Document front and selfie are required" });
        return;
      }
      const [frontUp, selfieUp] = await Promise.all([
        uploadBeautyIdentityDoc(userId, front.buffer, front.mimetype),
        uploadBeautyIdentityDoc(userId, selfie.buffer, selfie.mimetype),
      ]);
      if (!frontUp.key || !selfieUp.key) {
        res.status(500).json({ error: "Could not store documents privately" });
        return;
      }
      documentFrontKey = frontUp.key;
      selfieKey = selfieUp.key;
      const back = files?.documentBack?.[0];
      if (back) {
        const backUp = await uploadBeautyIdentityDoc(userId, back.buffer, back.mimetype);
        documentBackKey = backUp.key;
      }
      const businessDoc = files?.businessDoc?.[0];
      if (businessDoc) {
        const bizUp = await uploadBeautyIdentityDoc(userId, businessDoc.buffer, businessDoc.mimetype);
        businessDocKey = bizUp.key;
      }
    } else {
      documentFrontKey = assertOwnedBeautyIdvKey(userId, req.body?.documentFrontKey);
      selfieKey = assertOwnedBeautyIdvKey(userId, req.body?.selfieKey);
      if (!documentFrontKey || !selfieKey) {
        res.status(400).json({
          error: "documentFrontKey and selfieKey must be private keys under your beauty-idv prefix",
        });
        return;
      }
      if (req.body?.documentBackKey) {
        documentBackKey = assertOwnedBeautyIdvKey(userId, req.body.documentBackKey);
        if (!documentBackKey) {
          res.status(400).json({ error: "Invalid documentBackKey" });
          return;
        }
      }
      if (req.body?.businessDocKey) {
        businessDocKey = assertOwnedBeautyIdvKey(userId, req.body.businessDocKey);
        if (!businessDocKey) {
          res.status(400).json({ error: "Invalid businessDocKey" });
          return;
        }
      }
    }

    const [created] = await db.insert(beautyIdentityVerificationsTable).values({
      businessId: id,
      userId,
      legalName,
      countryOfResidence,
      documentIssuingCountry,
      documentType,
      documentFrontKey,
      documentBackKey,
      selfieKey,
      businessDocKey,
      privacyNoticeAcceptedAt: new Date(),
      status: "pending_review",
      reusedMarketKyc: false,
    }).returning();

    await db.update(beautyBusinessesTable).set({
      identityStatus: "pending_review",
      identityRejectionReason: null,
      updatedAt: new Date(),
    }).where(eq(beautyBusinessesTable.id, id));

    await writeAudit({
      actorId: userId,
      businessId: id,
      action: "identity_submitted",
      entityType: "identity_verification",
      entityId: created.id,
    });

    res.status(201).json({ identity: publicIdentityStatus(created), notice: BEAUTY_PRIVACY_NOTICE });
  },
);

/* ─── BOOKING ────────────────────────────────────────────────────────────── */

async function createAppointmentCore(input: {
  customerId: number;
  businessId: number;
  serviceId: number;
  professionalId: number | null;
  serviceLocation: string;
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
}): Promise<{
  appointment: typeof beautyAppointmentsTable.$inferSelect;
  payment: { clientSecret: string | null; paymentIntentId: string | null; mode: string };
  deduped?: boolean;
}> {
  if (input.idempotencyKey) {
    const [existing] = await db.select().from(beautyAppointmentsTable)
      .where(eq(beautyAppointmentsTable.idempotencyKey, input.idempotencyKey)).limit(1);
    if (existing) {
      // Only reuse when the same authenticated customer retries the same booking shape.
      const sameCustomer = Number(existing.customerId) === Number(input.customerId);
      const sameBiz = Number(existing.businessId) === Number(input.businessId);
      const sameService = Number(existing.serviceId) === Number(input.serviceId);
      const sameStart = existing.startsAt.getTime() === input.startsAt.getTime();
      const sameMode = String(existing.paymentMode || "") === String(input.paymentMode);
      if (!sameCustomer || !sameBiz || !sameService || !sameStart || !sameMode) {
        throw Object.assign(new Error("IDEMPOTENCY_CONFLICT"), { http: 409 });
      }
      let clientSecret: string | null = null;
      if (
        (input.paymentMode === "full" || input.paymentMode === "deposit")
        && existing.paymentStatus !== "paid"
        && existing.paymentStatus !== "deposit_paid"
      ) {
        clientSecret = await retrieveBeautyPaymentClientSecret(existing.stripePaymentIntentId);
        if (!clientSecret && existing.stripePaymentIntentId == null) {
          const amountMinor = input.paymentMode === "deposit"
            ? existing.depositMinorSnapshot
            : existing.totalMinor;
          const pi = await createBeautyPaymentIntent({
            appointmentId: existing.id,
            amountMinor,
            currency: existing.currency,
            customerId: existing.customerId,
            businessId: existing.businessId,
            mode: input.paymentMode,
            idempotencyKey: input.idempotencyKey,
          });
          clientSecret = pi.clientSecret;
          return {
            appointment: existing,
            payment: { clientSecret, paymentIntentId: pi.paymentIntentId, mode: input.paymentMode },
            deduped: true,
          };
        }
      }
      return {
        appointment: existing,
        payment: {
          clientSecret,
          paymentIntentId: existing.stripePaymentIntentId,
          mode: input.paymentMode,
        },
        deduped: true,
      };
    }
  }

  const [biz] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, input.businessId)).limit(1);
  if (!biz || !isPubliclyVisibleModulePublication({ status: biz.status })) {
    throw Object.assign(new Error("BUSINESS_NOT_FOUND"), { http: 404 });
  }
  if (!input.manual && (biz.vacationMode || biz.temporarilyClosed)) {
    throw Object.assign(new Error("BUSINESS_CLOSED"), { http: 409 });
  }
  if (!input.manual && Number(biz.ownerId) === Number(input.customerId)) {
    throw Object.assign(new Error("OWN_BUSINESS"), { http: 400 });
  }

  const [service] = await db.select().from(beautyServicesTable).where(and(
    eq(beautyServicesTable.id, input.serviceId),
    eq(beautyServicesTable.businessId, input.businessId),
    eq(beautyServicesTable.status, "active"),
    eq(beautyServicesTable.reviewStatus, "approved"),
  )).limit(1);
  if (!service) throw Object.assign(new Error("SERVICE_NOT_FOUND"), { http: 404 });

  const loc = input.serviceLocation === "at_customer" ? "at_customer" : "at_business";
  if (service.serviceLocation !== "both" && service.serviceLocation !== loc) {
    throw Object.assign(new Error("LOCATION_UNSUPPORTED"), { http: 400 });
  }
  if (loc === "at_customer" && !input.customerAddress && !input.manual) {
    throw Object.assign(new Error("ADDRESS_REQUIRED"), { http: 400 });
  }

  // Enforce home-service radius when customer coordinates are present.
  if (
    loc === "at_customer"
    && !input.manual
    && input.customerLatitude != null
    && input.customerLongitude != null
    && Number.isFinite(input.customerLatitude)
    && Number.isFinite(input.customerLongitude)
    && biz.latitude != null
    && biz.longitude != null
  ) {
    const radiusKm = Math.max(0.5, Number(biz.serviceRadiusKm) || 10);
    const dist = haversineKm(
      Number(input.customerLatitude),
      Number(input.customerLongitude),
      Number(biz.latitude),
      Number(biz.longitude),
    );
    if (dist > radiusKm) {
      throw Object.assign(new Error("OUTSIDE_SERVICE_RADIUS"), { http: 400 });
    }
  }

  const travelMinutesForSlot = loc === "at_customer"
    ? (input.estimatedTravelMinutes ?? 15)
    : 0;

  let professionalId = input.professionalId;
  if (professionalId != null) {
    const [pro] = await db.select().from(beautyProfessionalsTable).where(and(
      eq(beautyProfessionalsTable.id, professionalId),
      eq(beautyProfessionalsTable.businessId, input.businessId),
      eq(beautyProfessionalsTable.isActive, true),
    )).limit(1);
    if (!pro) throw Object.assign(new Error("PRO_NOT_FOUND"), { http: 404 });
    // When the service has staff assignments, the chosen pro must be allowed for it.
    const assignments = await db.select().from(beautyServiceAssignmentsTable)
      .where(eq(beautyServiceAssignmentsTable.serviceId, service.id));
    if (assignments.length && !assignments.some((a) => a.professionalId === professionalId)) {
      throw Object.assign(new Error("PRO_NOT_ASSIGNED"), { http: 400 });
    }
    if (!input.manual) {
      await assertBeautyGeneratedSlot({
        businessId: input.businessId,
        professionalId,
        timezone: biz.timezone,
        startsAt: input.startsAt,
        durationMinutes: service.durationMinutes,
        prepMinutes: service.prepMinutes,
        cleanupMinutes: service.cleanupMinutes,
        travelMinutes: travelMinutesForSlot,
        bookingLeadMinutes: biz.bookingLeadMinutes,
        manual: false,
      });
    }
  } else {
    // Auto-assign first professional whose generated slots include the requested time.
    const assignments = await db.select().from(beautyServiceAssignmentsTable)
      .where(eq(beautyServiceAssignmentsTable.serviceId, service.id));
    const candidateIds = assignments.length
      ? assignments.map((a) => a.professionalId)
      : (await db.select({ id: beautyProfessionalsTable.id }).from(beautyProfessionalsTable).where(and(
        eq(beautyProfessionalsTable.businessId, input.businessId),
        eq(beautyProfessionalsTable.isActive, true),
      ))).map((p) => p.id);

    if (!candidateIds.length) {
      throw Object.assign(new Error("NO_PRO_AVAILABLE"), { http: 409 });
    }

    let chosen: number | null = null;
    for (const cand of candidateIds) {
      try {
        await assertBeautyGeneratedSlot({
          businessId: input.businessId,
          professionalId: cand,
          timezone: biz.timezone,
          startsAt: input.startsAt,
          durationMinutes: service.durationMinutes,
          prepMinutes: service.prepMinutes,
          cleanupMinutes: service.cleanupMinutes,
          travelMinutes: travelMinutesForSlot,
          bookingLeadMinutes: biz.bookingLeadMinutes,
          manual: !!input.manual,
        });
        chosen = cand;
        break;
      } catch (err: any) {
        if (String(err?.message) !== "SLOT_UNAVAILABLE") throw err;
      }
    }
    if (chosen == null) {
      throw Object.assign(new Error("SLOT_UNAVAILABLE"), { http: 409 });
    }
    professionalId = chosen;
  }

  const travelFeeMinor = loc === "at_customer"
    ? (service.travelFeeMinor || biz.travelFeeMinor || 0)
    : 0;
  const travelMinutes = travelMinutesForSlot;
  const totalBlock = service.durationMinutes + service.prepMinutes + service.cleanupMinutes + travelMinutes;
  const endsAt = new Date(input.startsAt.getTime() + totalBlock * 60_000);
  // Paying for the reservation is optional: the customer chooses pay at the
  // salon, a deposit, or the full amount, even if the saved service listed one mode.
  const customerPaymentModes = ["full", "deposit", "pay_at_location"];
  if (!customerPaymentModes.includes(input.paymentMode)) {
    throw Object.assign(new Error("PAYMENT_MODE_NOT_OFFERED"), { http: 400 });
  }

  const paymentQuote = calculateBeautyPayment(
    service.priceMinor + travelFeeMinor > 0
      ? service.priceMinor + (input.paymentMode === "pay_at_location" ? travelFeeMinor : 0)
      : service.priceMinor,
    input.paymentMode === "full" ? "full"
      : input.paymentMode === "deposit" ? "deposit"
        : "pay_at_location",
  );
  // Prefer service-configured deposit when explicitly set; else policy quote.
  const depositMinor = input.paymentMode === "deposit"
    ? (computeDepositMinor(service) || paymentQuote.onlinePaymentMinor)
    : computeDepositMinor(service);
  const totalMinor = service.priceMinor + travelFeeMinor;
  const currency = service.currency || biz.currency || "USD";
  const flexaFeeMinor = input.paymentMode === "full"
    ? calculateBeautyPayment(totalMinor, "full").flexaFeeMinor
    : input.paymentMode === "deposit"
      ? calculateBeautyPayment(service.priceMinor, "deposit").flexaFeeMinor
      : 0;
  const balanceAtLocationMinor = input.paymentMode === "deposit"
    ? Math.max(0, totalMinor - depositMinor)
    : input.paymentMode === "pay_at_location"
      ? totalMinor
      : 0;

  if (input.paymentMode === "deposit" && depositMinor <= 0) {
    throw Object.assign(new Error("DEPOSIT_NOT_OFFERED"), { http: 400 });
  }

  await expireAbandonedBeautyAppointments({
    businessId: input.businessId,
    professionalId: professionalId ?? undefined,
  });

  const appointment = await db.transaction(async (tx) => {
    await acquireBeautySlotLock(tx, {
      businessId: input.businessId,
      professionalId,
    });

    const blocking = beautyBlockingStatuses();
    const conflictConditions = [
      eq(beautyAppointmentsTable.businessId, input.businessId),
      inArray(beautyAppointmentsTable.status, blocking),
      sql`${beautyAppointmentsTable.startsAt} < ${endsAt}`,
      sql`${beautyAppointmentsTable.endsAt} > ${input.startsAt}`,
    ];
    if (professionalId != null) {
      conflictConditions.push(eq(beautyAppointmentsTable.professionalId, professionalId));
    } else {
      conflictConditions.push(isNull(beautyAppointmentsTable.professionalId));
    }
    const conflicts = await tx.select({ id: beautyAppointmentsTable.id })
      .from(beautyAppointmentsTable).where(and(...conflictConditions)).limit(1);
    if (conflicts.length) throw Object.assign(new Error("SLOT_TAKEN"), { http: 409 });

    if (professionalId != null) {
      const now = new Date();
      const resConflicts = await tx.select({ id: beautyAppointmentReservationsTable.id })
        .from(beautyAppointmentReservationsTable).where(and(
          eq(beautyAppointmentReservationsTable.businessId, input.businessId),
          eq(beautyAppointmentReservationsTable.professionalId, professionalId),
          gte(beautyAppointmentReservationsTable.expiresAt, now),
          sql`${beautyAppointmentReservationsTable.startsAt} < ${endsAt}`,
          sql`${beautyAppointmentReservationsTable.endsAt} > ${input.startsAt}`,
        )).limit(1);
      if (resConflicts.length) throw Object.assign(new Error("SLOT_TAKEN"), { http: 409 });
    }

    let paymentStatus = "unpaid";
    let status = "pending_confirmation";
    if (input.paymentMode === "pay_at_location") {
      paymentStatus = "pay_at_location";
      status = "confirmed";
    }

    const reservationExpiresAt = input.paymentMode === "pay_at_location"
      ? null
      : new Date(Date.now() + 15 * 60_000);

    const [created] = await tx.insert(beautyAppointmentsTable).values({
      businessId: input.businessId,
      customerId: input.customerId,
      professionalId,
      serviceId: service.id,
      status,
      paymentStatus,
      serviceLocation: loc,
      startsAt: input.startsAt,
      endsAt,
      timezone: biz.timezone,
      serviceNameSnapshot: service.name,
      durationMinutesSnapshot: service.durationMinutes,
      priceMinorSnapshot: service.priceMinor,
      travelFeeMinorSnapshot: travelFeeMinor,
      depositMinorSnapshot: depositMinor,
      flexaFeeMinorSnapshot: flexaFeeMinor,
      balanceAtLocationMinorSnapshot: balanceAtLocationMinor,
      commissionPolicySnapshot: paymentQuote.policySnapshot as unknown as Record<string, unknown>,
      paymentMode: input.paymentMode,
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
    }).returning();

    await tx.insert(beautyAppointmentHistoryTable).values({
      appointmentId: created.id,
      fromStatus: null,
      toStatus: status,
      actorId: input.actorId,
      note: input.manual ? "Manual booking by business" : "Customer booking",
    });

    // Soft-hold mirrors the appointment reservation window so availability readers
    // and concurrent bookers see the slot as taken until payment or expiry.
    if (reservationExpiresAt) {
      await tx.insert(beautyAppointmentReservationsTable).values({
        businessId: input.businessId,
        professionalId,
        serviceId: service.id,
        customerId: input.customerId,
        startsAt: input.startsAt,
        endsAt,
        expiresAt: reservationExpiresAt,
        idempotencyKey: input.idempotencyKey
          ? `hold-${input.idempotencyKey}`.slice(0, 80)
          : null,
      });
    }

    return created;
  }).catch((err: any) => {
    const msg = String(err?.message || err || "");
    const code = String(err?.code || err?.cause?.code || "");
    if (
      code === "23P01"
      || /beauty_appointments_pro_no_overlap|exclusion|overlap/i.test(msg)
    ) {
      throw Object.assign(new Error("SLOT_TAKEN"), { http: 409 });
    }
    throw err;
  });

  let payment: { clientSecret: string | null; paymentIntentId: string | null; mode: string } = {
    clientSecret: null,
    paymentIntentId: null,
    mode: input.paymentMode,
  };

  if (input.paymentMode === "full" || input.paymentMode === "deposit") {
    const amountMinor = input.paymentMode === "deposit" ? depositMinor : totalMinor;
    const pi = await createBeautyPaymentIntent({
      appointmentId: appointment.id,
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
    appointmentId: appointment.id,
    type: "new_appointment",
    title: "New beauty appointment",
    body: `${service.name} — ${input.startsAt.toISOString()}`,
    href: `/beauty/center/${biz.id}/appointments`,
  });
  await notify(input.customerId, {
    businessId: biz.id,
    appointmentId: appointment.id,
    type: "appointment_placed",
    title: `Appointment #${appointment.id}`,
    body: input.paymentMode === "pay_at_location"
      ? "Your appointment is confirmed. Pay at the location."
      : "Complete payment to confirm your appointment.",
    href: "/beauty/my-appointments",
  });

  const [fresh] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, appointment.id)).limit(1);
  return { appointment: fresh ?? appointment, payment };
}

router.post("/beauty/appointments", requireBeautyAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const businessId = Number(body.businessId);
  const serviceId = Number(body.serviceId);
  const startsAtRaw = String(body.startsAt || "");
  const startsAt = new Date(startsAtRaw);
  const paymentMode = String(body.paymentMode || "full") as "full" | "deposit" | "pay_at_location";
  if (!Number.isFinite(businessId) || !Number.isFinite(serviceId) || Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "businessId, serviceId, and startsAt are required" }); return;
  }
  if (!["full", "deposit", "pay_at_location"].includes(paymentMode)) {
    res.status(400).json({ error: "Invalid paymentMode" }); return;
  }
  const phone = body.customerPhone != null ? String(body.customerPhone).trim() : "";
  if (phone && !isValidBusinessPhone(phone)) {
    res.status(400).json({ error: "Invalid customer phone" }); return;
  }

  const requestedLocation = String(body.serviceLocation || "at_business");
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
  }

  try {
    const result = await createAppointmentCore({
      customerId: req.userId!,
      businessId,
      serviceId,
      professionalId: body.professionalId != null ? Number(body.professionalId) : null,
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
    });
    res.status(result.deduped ? 200 : 201).json({
      appointment: shapeAppointment(result.appointment, { includePrivateAddress: true }),
      payment: result.payment,
      deduped: result.deduped ?? false,
    });
  } catch (err: any) {
    const code = String(err?.message || err);
    const map: Record<string, [number, string]> = {
      BUSINESS_NOT_FOUND: [404, "Business not found"],
      BUSINESS_CLOSED: [409, "Business is not accepting appointments right now"],
      OWN_BUSINESS: [400, "Owners cannot book their own business"],
      SERVICE_NOT_FOUND: [404, "Service not found"],
      LOCATION_UNSUPPORTED: [400, "Service is not offered at that location"],
      ADDRESS_REQUIRED: [400, "Customer address is required for home service"],
      OUTSIDE_SERVICE_RADIUS: [400, "Customer is outside this business service radius"],
      PRO_NOT_FOUND: [404, "Professional not found"],
      NO_PRO_AVAILABLE: [409, "No professional available for this service"],
      DEPOSIT_NOT_OFFERED: [400, "This service does not require a deposit"],
      SLOT_TAKEN: [409, "Ce créneau n’est plus disponible. Veuillez choisir une autre heure."],
      SLOT_UNAVAILABLE: [409, "Ce créneau n’est plus disponible. Veuillez choisir une autre heure."],
      PRO_NOT_ASSIGNED: [400, "Professional is not assigned to this service"],
      PAYMENT_MODE_NOT_OFFERED: [400, "Payment mode is not offered for this service"],
      IDEMPOTENCY_CONFLICT: [409, "A different booking already uses this request key. Start a new booking."],
    };
    const hit = map[code];
    if (hit) { res.status(hit[0]).json({ error: hit[1], code }); return; }
    if (err?.http === 409) {
      res.status(409).json({
        error: "Ce créneau n’est plus disponible. Veuillez choisir une autre heure.",
        code,
      });
      return;
    }
    throw err;
  }
});

router.get("/beauty/my-appointments", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.customerId, req.userId!))
    .orderBy(desc(beautyAppointmentsTable.startsAt))
    .limit(100);
  res.json({
    appointments: rows.map((r) => shapeAppointment(r, { includePrivateAddress: true })),
  });
});

router.get("/beauty/appointments/:id", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessBeautyCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const includePrivate = isCustomer || access.ok;
  // Private customer address only for owner/assigned pro on confirmed+ appointments, or customer.
  let showAddress = isCustomer;
  if (!showAddress && access.ok) {
    const confirmedLike = ["confirmed", "checked_in", "in_progress", "completed"].includes(appt.status);
    if (confirmedLike) {
      if (Number(access.business?.ownerId) === Number(req.userId) || isStaff(req.user)) {
        showAddress = true;
      } else if (appt.professionalId != null) {
        const [pro] = await db.select().from(beautyProfessionalsTable).where(and(
          eq(beautyProfessionalsTable.id, appt.professionalId),
          eq(beautyProfessionalsTable.userId, req.userId!),
        )).limit(1);
        if (pro) showAddress = true;
      }
    }
  }

  res.json({
    appointment: shapeAppointment(appt, { includePrivateAddress: includePrivate && showAddress }),
  });
});

router.patch("/beauty/appointments/:id/status", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessBeautyCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const toStatus = String(req.body?.status || "").trim();
  if (!canTransitionBeautyAppointment(appt.status, toStatus)) {
    res.status(400).json({ error: `Cannot transition from ${appt.status} to ${toStatus}` }); return;
  }

  // Customer may only cancel; business may do other transitions.
  const customerAllowed = new Set(["cancelled_by_customer"]);
  if (isCustomer && !access.ok && !customerAllowed.has(toStatus)) {
    res.status(403).json({ error: "Customers can only cancel appointments via this endpoint" }); return;
  }
  if (toStatus === "cancelled_by_business" && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const patch: Partial<typeof beautyAppointmentsTable.$inferInsert> = {
    status: toStatus,
    updatedAt: new Date(),
  };
  if (toStatus.startsWith("cancelled")) {
    patch.cancelledAt = new Date();
    patch.cancellationReason = String(req.body?.reason || "").slice(0, 500);
  }
  if (toStatus === "completed") patch.completedAt = new Date();
  if (toStatus === "checked_in" || toStatus === "in_progress") {
    if (!appt.arrivedAt) patch.arrivedAt = new Date();
  }

  const [updated] = await db.update(beautyAppointmentsTable).set(patch)
    .where(eq(beautyAppointmentsTable.id, id)).returning();

  await appendAppointmentHistory({
    appointmentId: id,
    fromStatus: appt.status,
    toStatus,
    actorId: req.userId!,
    note: String(req.body?.note || req.body?.reason || ""),
  });

  const notifyUserId = isCustomer ? (access.business?.ownerId ?? appt.customerId) : appt.customerId;
  await notify(notifyUserId, {
    businessId: appt.businessId,
    appointmentId: id,
    type: "appointment_status",
    title: `Appointment #${id} → ${toStatus}`,
    body: String(req.body?.note || ""),
    href: isCustomer ? `/beauty/center/${appt.businessId}/appointments` : "/beauty/my-appointments",
  });

  res.json({ appointment: shapeAppointment(updated, { includePrivateAddress: access.ok || isCustomer }) });
});

router.post("/beauty/appointments/:id/reschedule", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessBeautyCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (!canTransitionBeautyAppointment(appt.status, "rescheduled")
    && !["confirmed", "pending_confirmation", "rescheduled"].includes(appt.status)) {
    res.status(400).json({ error: "Appointment cannot be rescheduled" }); return;
  }

  const startsAt = new Date(String(req.body?.startsAt || ""));
  if (Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "startsAt is required" }); return;
  }
  if (startsAt.getTime() < Date.now() - 60_000 && !access.ok) {
    res.status(400).json({ error: "Cannot reschedule to a past time" }); return;
  }
  const professionalId = req.body?.professionalId != null
    ? Number(req.body.professionalId)
    : appt.professionalId;
  const totalBlock = appt.durationMinutesSnapshot
    + (appt.estimatedTravelMinutes || 0);
  // Use snapshotted duration; prep/cleanup already baked into original endsAt delta when possible.
  const durationMs = appt.endsAt.getTime() - appt.startsAt.getTime();
  const endsAt = new Date(startsAt.getTime() + (durationMs > 0 ? durationMs : totalBlock * 60_000));

  // Preserve payment / approval state machine — do not force confirmed.
  let nextStatus = appt.status;
  if (appt.status === "pending_confirmation") {
    nextStatus = "pending_confirmation";
  } else if (appt.status === "confirmed" || appt.status === "rescheduled") {
    nextStatus = "confirmed";
  } else if (
    appt.paymentStatus === "unpaid"
    || appt.paymentStatus === "failed"
    || appt.paymentStatus === "requires_payment"
  ) {
    nextStatus = "pending_confirmation";
  }

  try {
    const [biz] = await db.select().from(beautyBusinessesTable)
      .where(eq(beautyBusinessesTable.id, appt.businessId)).limit(1);
    if (!biz) {
      res.status(404).json({ error: "Business not found" }); return;
    }
    if (professionalId != null) {
      const [pro] = await db.select().from(beautyProfessionalsTable).where(and(
        eq(beautyProfessionalsTable.id, professionalId),
        eq(beautyProfessionalsTable.businessId, appt.businessId),
        eq(beautyProfessionalsTable.isActive, true),
      )).limit(1);
      if (!pro) {
        res.status(404).json({ error: "Professional not found" }); return;
      }
      if (appt.serviceId) {
        const assignments = await db.select().from(beautyServiceAssignmentsTable)
          .where(eq(beautyServiceAssignmentsTable.serviceId, appt.serviceId));
        if (assignments.length && !assignments.some((a) => a.professionalId === professionalId)) {
          res.status(400).json({ error: "Professional not assigned to this service" }); return;
        }
      }
      // Customers must pick a generated slot; salon staff may place manually (still conflict-checked).
      await assertBeautyGeneratedSlot({
        businessId: appt.businessId,
        professionalId,
        timezone: biz.timezone,
        startsAt,
        durationMinutes: appt.durationMinutesSnapshot || Math.round(durationMs / 60_000),
        prepMinutes: 0,
        cleanupMinutes: 0,
        travelMinutes: appt.estimatedTravelMinutes || 0,
        bookingLeadMinutes: biz.bookingLeadMinutes,
        manual: access.ok && !isCustomer,
        excludeAppointmentId: id,
        excludeAppointmentIdempotencyKey: appt.idempotencyKey,
      });
    }

    await expireAbandonedBeautyAppointments({
      businessId: appt.businessId,
      professionalId: professionalId ?? undefined,
    });
    const updated = await db.transaction(async (tx) => {
      await acquireBeautySlotLock(tx, {
        businessId: appt.businessId,
        professionalId: professionalId ?? null,
      });

      const blocking = beautyBlockingStatuses();
      const conflictConditions = [
        eq(beautyAppointmentsTable.businessId, appt.businessId),
        inArray(beautyAppointmentsTable.status, blocking),
        sql`${beautyAppointmentsTable.id} <> ${id}`,
        sql`${beautyAppointmentsTable.startsAt} < ${endsAt}`,
        sql`${beautyAppointmentsTable.endsAt} > ${startsAt}`,
      ];
      if (professionalId != null) {
        conflictConditions.push(eq(beautyAppointmentsTable.professionalId, professionalId));
      } else {
        conflictConditions.push(isNull(beautyAppointmentsTable.professionalId));
      }
      const conflicts = await tx.select({ id: beautyAppointmentsTable.id })
        .from(beautyAppointmentsTable).where(and(...conflictConditions)).limit(1);
      if (conflicts.length) throw new Error("SLOT_TAKEN");

      // Active temporary holds (other customers) must also block reschedule.
      const holdConds = [
        eq(beautyAppointmentReservationsTable.businessId, appt.businessId),
        gte(beautyAppointmentReservationsTable.expiresAt, new Date()),
        sql`${beautyAppointmentReservationsTable.startsAt} < ${endsAt}`,
        sql`${beautyAppointmentReservationsTable.endsAt} > ${startsAt}`,
      ];
      if (professionalId != null) {
        holdConds.push(eq(beautyAppointmentReservationsTable.professionalId, professionalId));
      }
      if (appt.idempotencyKey) {
        const selfHold = `hold-${appt.idempotencyKey}`.slice(0, 80);
        holdConds.push(sql`${beautyAppointmentReservationsTable.idempotencyKey} IS DISTINCT FROM ${selfHold}`);
      }
      const holds = await tx.select({ id: beautyAppointmentReservationsTable.id })
        .from(beautyAppointmentReservationsTable).where(and(...holdConds)).limit(1);
      if (holds.length) throw new Error("SLOT_TAKEN");

      const [row] = await tx.update(beautyAppointmentsTable).set({
        startsAt,
        endsAt,
        professionalId,
        status: nextStatus,
        updatedAt: new Date(),
      }).where(eq(beautyAppointmentsTable.id, id)).returning();
      return row;
    });

    await appendAppointmentHistory({
      appointmentId: id,
      fromStatus: appt.status,
      toStatus: "rescheduled",
      actorId: req.userId!,
      note: `Rescheduled to ${startsAt.toISOString()}`,
    });
    if (nextStatus !== appt.status && nextStatus !== "rescheduled") {
      await appendAppointmentHistory({
        appointmentId: id,
        fromStatus: "rescheduled",
        toStatus: nextStatus,
        actorId: req.userId!,
        note: nextStatus === "confirmed"
          ? "Confirmed after reschedule"
          : `Status after reschedule: ${nextStatus}`,
      });
    }

    await notify(isCustomer ? (access.business?.ownerId ?? appt.customerId) : appt.customerId, {
      businessId: appt.businessId,
      appointmentId: id,
      type: "appointment_rescheduled",
      title: `Appointment #${id} rescheduled`,
      body: startsAt.toISOString(),
      href: "/beauty/my-appointments",
    });

    res.json({ appointment: shapeAppointment(updated, { includePrivateAddress: true }) });
  } catch (err: any) {
    if (String(err?.message) === "SLOT_TAKEN" || String(err?.message) === "SLOT_UNAVAILABLE") {
      res.status(409).json({
        error: "Ce créneau n’est plus disponible. Veuillez choisir une autre heure.",
        code: String(err?.message),
      });
      return;
    }
    throw err;
  }
});

router.post("/beauty/appointments/:id/cancel", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }

  const access = await canAccessBeautyCenter(req.userId!, appt.businessId, req.user);
  const isCustomer = appt.customerId === req.userId;
  if (!isCustomer && !access.ok) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const toStatus = isCustomer && !access.ok ? "cancelled_by_customer" : (
    access.ok && !isCustomer ? "cancelled_by_business" : (
      String(req.body?.by || "") === "business" ? "cancelled_by_business" : "cancelled_by_customer"
    )
  );
  if (!canTransitionBeautyAppointment(appt.status, toStatus)) {
    res.status(400).json({ error: `Cannot cancel from status ${appt.status}` }); return;
  }

  let refundStatus: string | null = null;
  if (toStatus === "cancelled_by_business" && beautyBusinessCancelRequiresRefund(appt.paymentStatus)) {
    const refund = await refundBeautyAppointment(id, req.userId!, String(req.body?.reason || "Professional cancelled"));
    if (!refund.ok) {
      res.status(502).json({ error: refund.error || "Refund failed", code: "REFUND_FAILED" });
      return;
    }
    refundStatus = refund.refundStatus ?? "pending";
  }

  const [updated] = await db.update(beautyAppointmentsTable).set({
    status: toStatus,
    cancelledAt: new Date(),
    cancellationReason: String(req.body?.reason || "").slice(0, 500),
    updatedAt: new Date(),
  }).where(eq(beautyAppointmentsTable.id, id)).returning();

  await appendAppointmentHistory({
    appointmentId: id,
    fromStatus: appt.status,
    toStatus,
    actorId: req.userId!,
    note: String(req.body?.reason || ""),
  });

  await notify(isCustomer ? (access.business?.ownerId ?? appt.customerId) : appt.customerId, {
    businessId: appt.businessId,
    appointmentId: id,
    type: "appointment_cancelled",
    title: `Appointment #${id} cancelled`,
    body: String(req.body?.reason || ""),
    href: "/beauty/my-appointments",
  });

  res.json({
    appointment: shapeAppointment(updated, { includePrivateAddress: true }),
    refundStatus,
  });
});

router.post("/beauty/appointments/:id/pay", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }
  if (appt.customerId !== req.userId && !isStaff(req.user)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (["paid", "refunded"].includes(appt.paymentStatus)) {
    res.status(400).json({ error: "Appointment is already paid" }); return;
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

  const payment = await createBeautyPaymentIntent({
    appointmentId: appt.id,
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

/** Authoritative payment status refresh — never trust paid=1 / browser dismiss. */
router.post("/beauty/appointments/:id/verify-payment", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }
  if (appt.customerId !== req.userId && !isStaff(req.user)) {
    const access = await canAccessBeautyCenter(req.userId!, appt.businessId, req.user);
    if (!access.ok) { res.status(403).json({ error: "Forbidden" }); return; }
  }

  try {
    const result = await reconcileBeautyAppointmentPayment(id);
    const [fresh] = await db.select().from(beautyAppointmentsTable)
      .where(eq(beautyAppointmentsTable.id, id)).limit(1);
    res.json({
      ...result,
      appointment: fresh
        ? shapeAppointment(fresh, { includePrivateAddress: true })
        : null,
    });
  } catch (err: any) {
    if (String(err?.message) === "NOT_FOUND") {
      res.status(404).json({ error: "Not found" }); return;
    }
    throw err;
  }
});

/** Expire abandoned payment-pending reservations (safe to call repeatedly). */
router.post("/beauty/appointments/expire-abandoned", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = req.body?.businessId != null ? Number(req.body.businessId) : undefined;
  if (businessId != null && Number.isFinite(businessId)) {
    const access = await canAccessBeautyCenter(req.userId!, businessId, req.user);
    if (!access.ok && !isStaff(req.user)) {
      res.status(403).json({ error: "Forbidden" }); return;
    }
  } else if (!isStaff(req.user)) {
    const now = new Date();
    const mine = await db.select({ id: beautyAppointmentsTable.id })
      .from(beautyAppointmentsTable).where(and(
        eq(beautyAppointmentsTable.customerId, req.userId!),
        eq(beautyAppointmentsTable.status, "pending_confirmation"),
        inArray(beautyAppointmentsTable.paymentStatus, ["unpaid", "failed"]),
        lte(beautyAppointmentsTable.reservationExpiresAt, now),
      )).limit(50);
    let expired = 0;
    for (const row of mine) {
      const [updated] = await db.update(beautyAppointmentsTable).set({
        status: "expired",
        paymentStatus: "expired",
        updatedAt: now,
      }).where(and(
        eq(beautyAppointmentsTable.id, row.id),
        eq(beautyAppointmentsTable.status, "pending_confirmation"),
      )).returning({ id: beautyAppointmentsTable.id });
      if (updated) expired += 1;
    }
    res.json({ expired });
    return;
  }

  const expired = await expireAbandonedBeautyAppointments({
    businessId: businessId != null && Number.isFinite(businessId) ? businessId : undefined,
  });
  res.json({ expired });
});

/* ─── OWNER DASHBOARD ────────────────────────────────────────────────────── */

router.get("/beauty/center/:businessId/overview", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessBeautyCenter(req.userId!, businessId, req.user);
  if (!access.ok || !access.business) { res.status(404).json({ error: "Not found" }); return; }

  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);

  const [todayCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(beautyAppointmentsTable).where(and(
      eq(beautyAppointmentsTable.businessId, businessId),
      gte(beautyAppointmentsTable.startsAt, startOfDay),
      inArray(beautyAppointmentsTable.status, [...BEAUTY_BLOCKING_APPOINTMENT_STATUSES, "completed"]),
    ));
  const [pendingCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(beautyAppointmentsTable).where(and(
      eq(beautyAppointmentsTable.businessId, businessId),
      eq(beautyAppointmentsTable.status, "pending_confirmation"),
    ));
  const [completedCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(beautyAppointmentsTable).where(and(
      eq(beautyAppointmentsTable.businessId, businessId),
      eq(beautyAppointmentsTable.status, "completed"),
    ));
  const [revenue] = await db.select({
    total: sql<number>`coalesce(sum(${beautyAppointmentsTable.totalMinor}), 0)::int`,
  }).from(beautyAppointmentsTable).where(and(
    eq(beautyAppointmentsTable.businessId, businessId),
    inArray(beautyAppointmentsTable.paymentStatus, ["paid", "deposit_paid"]),
  ));
  const [svcCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(beautyServicesTable).where(and(
      eq(beautyServicesTable.businessId, businessId),
      eq(beautyServicesTable.status, "active"),
    ));
  const [proCount] = await db.select({ c: sql<number>`count(*)::int` })
    .from(beautyProfessionalsTable).where(and(
      eq(beautyProfessionalsTable.businessId, businessId),
      eq(beautyProfessionalsTable.isActive, true),
    ));

  res.json({
    business: shapeOwnerBusiness(access.business),
    stats: {
      todayAppointments: todayCount?.c ?? 0,
      pendingConfirmation: pendingCount?.c ?? 0,
      completedAllTime: completedCount?.c ?? 0,
      revenueMinor: revenue?.total ?? 0,
      revenue: fromMinorUnits(revenue?.total ?? 0, access.business.currency),
      activeServices: svcCount?.c ?? 0,
      activeProfessionals: proCount?.c ?? 0,
      avgRating: access.business.avgRating,
      ratingCount: access.business.ratingCount,
      profileViews: access.business.profileViews,
    },
  });
});

router.get("/beauty/center/:businessId/appointments", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessBeautyCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const status = String(req.query.status || "").trim();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const conds = [eq(beautyAppointmentsTable.businessId, businessId)];
  if (status) conds.push(eq(beautyAppointmentsTable.status, status));
  if (req.query.professionalId) {
    conds.push(eq(beautyAppointmentsTable.professionalId, Number(req.query.professionalId)));
  }

  const rows = await db.select().from(beautyAppointmentsTable)
    .where(and(...conds))
    .orderBy(desc(beautyAppointmentsTable.startsAt))
    .limit(limit);

  res.json({
    appointments: rows.map((r) => shapeAppointment(r, { includePrivateAddress: true })),
  });
});

router.get("/beauty/center/:businessId/revenue", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessBeautyCenter(req.userId!, businessId, req.user);
  if (!access.ok || !access.business) { res.status(404).json({ error: "Not found" }); return; }
  const business = access.business;

  const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 30 * 86400_000);
  const to = req.query.to ? new Date(String(req.query.to)) : new Date();

  // Collected revenue = Stripe-confirmed paid / deposit_paid only.
  // Never treat unpaid pay_at_location reservations as collected cash.
  const rows = await db.select({
    day: sql<string>`to_char(${beautyAppointmentsTable.startsAt} AT TIME ZONE ${business.timezone}, 'YYYY-MM-DD')`,
    totalMinor: sql<number>`coalesce(sum(
      case
        when ${beautyAppointmentsTable.paymentStatus} = 'paid' then ${beautyAppointmentsTable.totalMinor}
        when ${beautyAppointmentsTable.paymentStatus} = 'deposit_paid' then ${beautyAppointmentsTable.depositMinorSnapshot}
        else 0
      end
    ), 0)::int`,
    count: sql<number>`count(*) filter (where ${beautyAppointmentsTable.paymentStatus} in ('paid', 'deposit_paid'))::int`,
  }).from(beautyAppointmentsTable).where(and(
    eq(beautyAppointmentsTable.businessId, businessId),
    inArray(beautyAppointmentsTable.paymentStatus, ["paid", "deposit_paid"]),
    gte(beautyAppointmentsTable.startsAt, from),
    lte(beautyAppointmentsTable.startsAt, to),
  )).groupBy(sql`1`).orderBy(sql`1`);

  const [breakdown] = await db.select({
    collectedMinor: sql<number>`coalesce(sum(case when ${beautyAppointmentsTable.paymentStatus} = 'paid' then ${beautyAppointmentsTable.totalMinor} else 0 end), 0)::int`,
    depositsMinor: sql<number>`coalesce(sum(case when ${beautyAppointmentsTable.paymentStatus} = 'deposit_paid' then ${beautyAppointmentsTable.depositMinorSnapshot} else 0 end), 0)::int`,
    outstandingMinor: sql<number>`coalesce(sum(case
      when ${beautyAppointmentsTable.paymentStatus} = 'deposit_paid' then greatest(${beautyAppointmentsTable.totalMinor} - ${beautyAppointmentsTable.depositMinorSnapshot}, 0)
      when ${beautyAppointmentsTable.paymentStatus} in ('unpaid', 'failed') then ${beautyAppointmentsTable.totalMinor}
      else 0
    end), 0)::int`,
    payAtLocationMinor: sql<number>`coalesce(sum(case when ${beautyAppointmentsTable.paymentStatus} = 'pay_at_location' then ${beautyAppointmentsTable.totalMinor} else 0 end), 0)::int`,
    refundedMinor: sql<number>`coalesce(sum(case when ${beautyAppointmentsTable.paymentStatus} = 'refunded' then ${beautyAppointmentsTable.totalMinor} else 0 end), 0)::int`,
  }).from(beautyAppointmentsTable).where(and(
    eq(beautyAppointmentsTable.businessId, businessId),
    gte(beautyAppointmentsTable.startsAt, from),
    lte(beautyAppointmentsTable.startsAt, to),
  ));

  const collectedMinor = (breakdown?.collectedMinor ?? 0) + (breakdown?.depositsMinor ?? 0);
  const grand = rows.reduce((s, r) => s + (r.totalMinor || 0), 0);
  res.json({
    currency: business.currency,
    from: from.toISOString(),
    to: to.toISOString(),
    totalMinor: grand,
    total: fromMinorUnits(grand, business.currency),
    breakdown: {
      collectedMinor,
      collected: fromMinorUnits(collectedMinor, business.currency),
      depositsMinor: breakdown?.depositsMinor ?? 0,
      deposits: fromMinorUnits(breakdown?.depositsMinor ?? 0, business.currency),
      outstandingMinor: breakdown?.outstandingMinor ?? 0,
      outstanding: fromMinorUnits(breakdown?.outstandingMinor ?? 0, business.currency),
      payAtLocationMinor: breakdown?.payAtLocationMinor ?? 0,
      payAtLocation: fromMinorUnits(breakdown?.payAtLocationMinor ?? 0, business.currency),
      refundedMinor: breakdown?.refundedMinor ?? 0,
      refunded: fromMinorUnits(breakdown?.refundedMinor ?? 0, business.currency),
    },
    series: rows.map((r) => ({
      day: r.day,
      totalMinor: r.totalMinor,
      total: fromMinorUnits(r.totalMinor, business.currency),
      count: r.count,
    })),
  });
});

router.get("/beauty/center/:businessId/calendar", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessBeautyCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const from = new Date(String(req.query.from || ""));
  const to = new Date(String(req.query.to || ""));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    res.status(400).json({ error: "from and to are required ISO dates" }); return;
  }

  const conds = [
    eq(beautyAppointmentsTable.businessId, businessId),
    gte(beautyAppointmentsTable.startsAt, from),
    lte(beautyAppointmentsTable.startsAt, to),
  ];
  if (req.query.professionalId) {
    conds.push(eq(beautyAppointmentsTable.professionalId, Number(req.query.professionalId)));
  }

  const appointments = await db.select().from(beautyAppointmentsTable)
    .where(and(...conds))
    .orderBy(asc(beautyAppointmentsTable.startsAt));

  const excConds = [
    eq(beautyAvailabilityExceptionsTable.businessId, businessId),
    gte(beautyAvailabilityExceptionsTable.endAt, from),
    lte(beautyAvailabilityExceptionsTable.startAt, to),
  ];
  if (req.query.professionalId) {
    excConds.push(or(
      isNull(beautyAvailabilityExceptionsTable.professionalId),
      eq(beautyAvailabilityExceptionsTable.professionalId, Number(req.query.professionalId)),
    )!);
  }
  const blocks = await db.select().from(beautyAvailabilityExceptionsTable).where(and(...excConds));

  res.json({
    appointments: appointments.map((r) => shapeAppointment(r, { includePrivateAddress: true })),
    blocks,
  });
});

router.post("/beauty/center/:businessId/appointments/manual", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessBeautyCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const body = req.body ?? {};
  const serviceId = Number(body.serviceId);
  const startsAt = new Date(String(body.startsAt || ""));
  if (!Number.isFinite(serviceId) || Number.isNaN(startsAt.getTime())) {
    res.status(400).json({ error: "serviceId and startsAt are required" }); return;
  }

  // Manual bookings may target an existing customer userId or create under owner as placeholder.
  const customerId = body.customerId != null ? Number(body.customerId) : req.userId!;
  const paymentMode = String(body.paymentMode || "pay_at_location") as "full" | "deposit" | "pay_at_location";

  try {
    const result = await createAppointmentCore({
      customerId,
      businessId,
      serviceId,
      professionalId: body.professionalId != null ? Number(body.professionalId) : null,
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
    });
    res.status(201).json({
      appointment: shapeAppointment(result.appointment, { includePrivateAddress: true }),
      payment: result.payment,
    });
  } catch (err: any) {
    const code = String(err?.message || err);
    const map: Record<string, [number, string]> = {
      BUSINESS_NOT_FOUND: [404, "Business not found"],
      SERVICE_NOT_FOUND: [404, "Service not found"],
      LOCATION_UNSUPPORTED: [400, "Service is not offered at that location"],
      PRO_NOT_FOUND: [404, "Professional not found"],
      SLOT_TAKEN: [409, "That time slot is no longer available"],
      DEPOSIT_NOT_OFFERED: [400, "This service does not require a deposit"],
    };
    const hit = map[code];
    if (hit) { res.status(hit[0]).json({ error: hit[1] }); return; }
    throw err;
  }
});

router.post("/beauty/center/:businessId/blocks", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const access = await canAccessBeautyCenter(req.userId!, businessId, req.user);
  if (!access.ok) { res.status(404).json({ error: "Not found" }); return; }

  const body = req.body ?? {};
  const startAt = new Date(String(body.startAt || ""));
  const endAt = new Date(String(body.endAt || ""));
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
    res.status(400).json({ error: "Valid startAt and endAt are required" }); return;
  }

  const [created] = await db.insert(beautyAvailabilityExceptionsTable).values({
    businessId,
    professionalId: body.professionalId != null ? Number(body.professionalId) : null,
    exceptionType: String(body.exceptionType || "block"),
    startAt,
    endAt,
    note: String(body.note || "").slice(0, 500),
    createdBy: req.userId!,
  }).returning();

  res.status(201).json({ block: created });
});

/* ─── FAVORITES / RECENT ─────────────────────────────────────────────────── */

router.post("/beauty/favorites/businesses/:id", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [biz] = await db.select().from(beautyBusinessesTable).where(eq(beautyBusinessesTable.id, id)).limit(1);
  if (!biz || !isPubliclyVisibleModulePublication({ status: biz.status })) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  try {
    await db.insert(beautyFavoritesTable).values({
      userId: req.userId!,
      businessId: id,
    });
  } catch {
    // unique — already favorited
  }
  res.status(201).json({ ok: true });
});

router.delete("/beauty/favorites/businesses/:id", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  await db.delete(beautyFavoritesTable).where(and(
    eq(beautyFavoritesTable.userId, req.userId!),
    eq(beautyFavoritesTable.businessId, id),
  ));
  res.json({ ok: true });
});

router.get("/beauty/favorites", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const favs = await db.select().from(beautyFavoritesTable)
    .where(eq(beautyFavoritesTable.userId, req.userId!))
    .orderBy(desc(beautyFavoritesTable.createdAt))
    .limit(100);
  const bizIds = favs.map((f) => f.businessId).filter((x): x is number => x != null);
  let businesses: Array<ReturnType<typeof shapePublicBusiness>> = [];
  if (bizIds.length) {
    const rows = await db.select().from(beautyBusinessesTable)
      .where(inArray(beautyBusinessesTable.id, bizIds));
    businesses = rows.map((r) => shapePublicBusiness(r));
  }
  res.json({ favorites: favs, businesses });
});

router.post("/beauty/recently-viewed/:businessId", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const businessId = Number(req.params.businessId);
  const [biz] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, businessId)).limit(1);
  if (!biz) { res.status(404).json({ error: "Business not found" }); return; }

  await db.execute(sql`
    INSERT INTO beauty_recently_viewed (user_id, business_id, viewed_at)
    VALUES (${req.userId!}, ${businessId}, NOW())
    ON CONFLICT (user_id, business_id)
    DO UPDATE SET viewed_at = NOW()
  `);
  res.json({ ok: true });
});

router.get("/beauty/recently-viewed", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(beautyRecentlyViewedTable)
    .where(eq(beautyRecentlyViewedTable.userId, req.userId!))
    .orderBy(desc(beautyRecentlyViewedTable.viewedAt))
    .limit(30);
  const bizIds = rows.map((r) => r.businessId);
  let businesses: Array<ReturnType<typeof shapePublicBusiness>> = [];
  if (bizIds.length) {
    const bizRows = await db.select().from(beautyBusinessesTable)
      .where(inArray(beautyBusinessesTable.id, bizIds));
    const map = new Map(bizRows.map((b) => [b.id, b]));
    businesses = bizIds
      .map((id) => map.get(id))
      .filter(Boolean)
      .map((b) => shapePublicBusiness(b!));
  }
  res.json({ recentlyViewed: businesses });
});

/* ─── REVIEWS ────────────────────────────────────────────────────────────── */

router.post("/beauty/appointments/:id/review", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [appt] = await db.select().from(beautyAppointmentsTable)
    .where(eq(beautyAppointmentsTable.id, id)).limit(1);
  if (!appt) { res.status(404).json({ error: "Not found" }); return; }
  if (appt.customerId !== req.userId) {
    res.status(403).json({ error: "Only the customer can review this appointment" }); return;
  }
  if (appt.status !== "completed") {
    res.status(400).json({ error: "Only completed appointments can be reviewed" }); return;
  }

  const [existing] = await db.select().from(beautyReviewsTable)
    .where(eq(beautyReviewsTable.appointmentId, id)).limit(1);
  if (existing) {
    res.status(409).json({ error: "This appointment already has a review" }); return;
  }

  const body = req.body ?? {};
  const overallRating = Math.min(5, Math.max(1, Math.floor(Number(body.overallRating) || 0)));
  if (!overallRating) {
    res.status(400).json({ error: "overallRating (1-5) is required" }); return;
  }

  const [created] = await db.insert(beautyReviewsTable).values({
    appointmentId: id,
    businessId: appt.businessId,
    professionalId: appt.professionalId,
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
    avg: sql<number>`coalesce(avg(${beautyReviewsTable.overallRating}), 0)::float`,
    count: sql<number>`count(*)::int`,
  }).from(beautyReviewsTable).where(and(
    eq(beautyReviewsTable.businessId, appt.businessId),
    eq(beautyReviewsTable.status, "published"),
  ));
  await db.update(beautyBusinessesTable).set({
    avgRating: Number(agg?.avg || 0),
    ratingCount: agg?.count || 0,
    updatedAt: new Date(),
  }).where(eq(beautyBusinessesTable.id, appt.businessId));

  if (appt.professionalId != null) {
    const [proAgg] = await db.select({
      avg: sql<number>`coalesce(avg(${beautyReviewsTable.overallRating}), 0)::float`,
      count: sql<number>`count(*)::int`,
    }).from(beautyReviewsTable).where(and(
      eq(beautyReviewsTable.professionalId, appt.professionalId),
      eq(beautyReviewsTable.status, "published"),
    ));
    await db.update(beautyProfessionalsTable).set({
      avgRating: Number(proAgg?.avg || 0),
      ratingCount: proAgg?.count || 0,
      updatedAt: new Date(),
    }).where(eq(beautyProfessionalsTable.id, appt.professionalId));
  }

  const [biz] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, appt.businessId)).limit(1);
  if (biz) {
    await notify(biz.ownerId, {
      businessId: biz.id,
      appointmentId: id,
      type: "new_review",
      title: "New review received",
      body: `${overallRating}/5 — ${String(body.comment || "").slice(0, 120)}`,
      href: `/beauty/center/${biz.id}`,
    });
  }

  res.status(201).json({ review: created });
});

router.post("/beauty/reviews/:id/reply", requireBeautyAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [review] = await db.select().from(beautyReviewsTable)
    .where(eq(beautyReviewsTable.id, id)).limit(1);
  if (!review) { res.status(404).json({ error: "Not found" }); return; }
  const business = await loadOwnerBusiness(req.userId!, review.businessId);
  if (!business && !isStaff(req.user)) {
    res.status(403).json({ error: "Only the business owner can reply" }); return;
  }
  const reply = String(req.body?.reply || req.body?.ownerReply || "").trim().slice(0, 2000);
  if (!reply) { res.status(400).json({ error: "reply is required" }); return; }

  const [updated] = await db.update(beautyReviewsTable).set({
    ownerReply: reply,
    ownerRepliedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(beautyReviewsTable.id, id)).returning();

  await notify(review.customerId, {
    businessId: review.businessId,
    type: "review_reply",
    title: "Business replied to your review",
    body: reply.slice(0, 160),
    href: `/beauty/businesses/${review.businessId}`,
  });

  res.json({ review: updated });
});

/* ─── MESSAGING ──────────────────────────────────────────────────────────── */

router.post("/beauty/conversations", requireBeautyAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const businessId = Number(body.businessId);
  if (!Number.isFinite(businessId)) {
    res.status(400).json({ error: "businessId is required" }); return;
  }
  const [business] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, businessId)).limit(1);
  if (!business) { res.status(404).json({ error: "Business not found" }); return; }
  const isOwner = Number(req.userId) === Number(business.ownerId);
  if (!canViewUnpublishedBeautyBusiness(business, req.userId, req.user)) {
    res.status(404).json({ error: "Business not found" }); return;
  }
  if (Number(req.userId) === Number(business.ownerId)) {
    res.status(400).json({ error: "Cannot message your own business", code: "SELF_INTERACTION_NOT_ALLOWED" }); return;
  }

  const sellerId = business.ownerId;
  // The service-card insert below bypasses the regular message POST, so enforce
  // the same bidirectional block rule before creating or changing a conversation.
  const blocked = await db.execute(sql`SELECT 1 FROM user_blocks WHERE
    (blocker_id = ${req.userId!} AND blocked_id = ${sellerId}) OR
    (blocker_id = ${sellerId} AND blocked_id = ${req.userId!}) LIMIT 1`);
  if (blocked.rows.length) {
    res.status(403).json({ error: "Messaging unavailable" }); return;
  }
  const appointmentId = body.appointmentId != null ? Number(body.appointmentId) : null;
  const serviceId = body.serviceId != null ? Number(body.serviceId) : null;
  const professionalId = body.professionalId != null ? Number(body.professionalId) : null;
  const selectedLocation = body.serviceLocation != null ? String(body.serviceLocation) : null;

  let beautyServiceLocation: string | null = null;
  if (serviceId != null && Number.isFinite(serviceId) && serviceId > 0) {
    const [svc] = await db.select().from(beautyServicesTable).where(and(
      eq(beautyServicesTable.id, serviceId),
      eq(beautyServicesTable.businessId, businessId),
    )).limit(1);
    beautyServiceLocation = svc?.serviceLocation ?? null;
  }

  const needsHomeCheck =
    isHomeServiceLocation(selectedLocation)
    || isHomeServiceLocation(beautyServiceLocation)
    || (
      !beautyServiceLocation
      && isHomeServiceLocation(business.serviceLocationMode)
      && String(business.serviceLocationMode || "").toLowerCase() !== "both"
    );
  if (needsHomeCheck) {
    const access = await evaluateCustomerHomeServiceAccess({
      userId: req.userId!,
      storedLocation: beautyServiceLocation || business.serviceLocationMode,
      selectedLocation: selectedLocation || beautyServiceLocation || "at_customer",
    });
    if (!access.allowed) {
      res.status(403).json(customerIdentityRequiredPayload(access));
      return;
    }
  }

  // Serialize concurrent opens of the same buyer/business/seller thread. Without
  // the lock, two requests can both see no conversation and insert separate IDs.
  const { conversationId, createdConversation } = await db.transaction(async (tx) => {
    const lockKey = `beauty-chat-${businessId}-${req.userId!}-${sellerId}`;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
    const [existing] = await tx.select().from(conversationsTable).where(and(
      eq(conversationsTable.beautyBusinessId, businessId),
      eq(conversationsTable.buyerId, req.userId!),
      eq(conversationsTable.sellerId, sellerId),
      eq(conversationsTable.conversationType, "beauty"),
    )).limit(1);
    if (existing) return { conversationId: existing.id, createdConversation: false };

    const [conv] = await tx.insert(conversationsTable).values({
      listingId: null,
      restaurantId: null,
      beautyBusinessId: businessId,
      buyerId: req.userId!,
      sellerId,
      conversationType: "beauty",
    }).returning();
    return { conversationId: conv.id, createdConversation: true };
  });

  const [otherUser] = await db.select().from(usersTable).where(eq(usersTable.id, sellerId)).limit(1);
  const preview = {
    listingTitle: BEAUTY_SOURCE_LABEL,
    listingImage: business.logoUrl || business.coverUrl || null,
    listingPrice: 0,
    listingIsVideoOnly: false,
    beautyBusinessId: business.id,
    conversationType: "beauty" as const,
    sourceLabel: BEAUTY_SOURCE_LABEL,
  };

  // Persist lightweight conversation link metadata (server-side, non-destructive).
  try {
    await db.execute(sql`
      INSERT INTO beauty_conversation_links (conversation_id, business_id, appointment_id, created_at)
      VALUES (${conversationId}, ${businessId}, ${appointmentId}, NOW())
      ON CONFLICT (conversation_id) DO UPDATE SET
        business_id = EXCLUDED.business_id,
        appointment_id = COALESCE(EXCLUDED.appointment_id, beauty_conversation_links.appointment_id)
    `);
  } catch {
    /* table may still be migrating; conversation row remains authoritative */
  }

  let cardInserted = false;
  if (serviceId != null && Number.isFinite(serviceId) && serviceId > 0) {
    const [service] = await db.select().from(beautyServicesTable).where(and(
      eq(beautyServicesTable.id, serviceId),
      eq(beautyServicesTable.businessId, businessId),
    )).limit(1);

    if (service) {
      let professionalName: string | null = null;
      if (professionalId != null && Number.isFinite(professionalId)) {
        const [pro] = await db.select().from(beautyProfessionalsTable).where(and(
          eq(beautyProfessionalsTable.id, professionalId),
          eq(beautyProfessionalsTable.businessId, businessId),
        )).limit(1);
        professionalName = pro?.fullName ?? null;
      }

      const card = buildBeautyCardPayload({
        serviceId: service.id,
        businessId: business.id,
        title: service.name,
        image: service.imageUrl,
        businessName: business.name,
        professionalName,
        priceMinor: service.priceMinor,
        currency: service.currency || business.currency,
        durationMinutes: service.durationMinutes,
      });
      const cardContent = serializeBeautyCard(card);
      const cardPreview = beautyCardPreview(card);
      const clientMessageId = beautyCardClientMessageId(service.id);
      const legacyMarker = `[beauty-service:${service.id}]`;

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
              ${messagesTable.messageType} = ${BEAUTY_CARD_MESSAGE_TYPE}
              AND ${messagesTable.content} ILIKE ${`%"serviceId":${service.id}%`}
            )
          )`,
        ))
        .limit(1);

      if (!existingCard) {
        const [msg] = await db.insert(messagesTable).values({
          conversationId,
          senderId: req.userId!,
          content: cardContent,
          messageType: BEAUTY_CARD_MESSAGE_TYPE,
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
        }
      }
    }
  }

  const [fresh] = await db.select().from(conversationsTable)
    .where(eq(conversationsTable.id, conversationId)).limit(1);

  res.status(createdConversation ? 201 : 200).json({
    id: conversationId,
    listingId: null,
    restaurantId: null,
    appointmentId,
    serviceId,
    cardInserted,
    ...preview,
    otherUserId: sellerId,
    otherUserName: publicDisplayName(otherUser?.name, ""),
    otherUserAvatar: otherUser?.avatar ?? null,
    lastMessage: fresh?.lastMessage ?? null,
    lastMessageAt: fresh?.lastMessageAt?.toISOString() ?? null,
    unreadCount: 0,
  });
});

/* ─── REPORTS ────────────────────────────────────────────────────────────── */

router.post("/beauty/reports", requireBeautyAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const reason = String(body.reason || "").trim().slice(0, 200);
  if (!reason) { res.status(400).json({ error: "reason is required" }); return; }

  const [created] = await db.insert(beautyReportsTable).values({
    reporterId: req.userId!,
    businessId: body.businessId != null ? Number(body.businessId) : null,
    professionalId: body.professionalId != null ? Number(body.professionalId) : null,
    reviewId: body.reviewId != null ? Number(body.reviewId) : null,
    portfolioItemId: body.portfolioItemId != null ? Number(body.portfolioItemId) : null,
    appointmentId: body.appointmentId != null ? Number(body.appointmentId) : null,
    reason,
    details: String(body.details || "").slice(0, 4000),
    status: "open",
  }).returning();

  res.status(201).json({ report: created });
});

/* ─── ADMIN ──────────────────────────────────────────────────────────────── */

router.get("/beauty/admin/identity/pending", requireAuth, requireSuperAdmin, async (req, res) => {
  const countries = selectedCatalogCountries(req.user!, req.query.country);
  const scope = countries ? sql`exists (select 1 from beauty_businesses where id = beauty_identity_verifications.business_id and ${catalogFilter("beauty_businesses", countries)})` : undefined;
  const rows = await db.select().from(beautyIdentityVerificationsTable)
    .where(and(scope, eq(beautyIdentityVerificationsTable.status, "pending_review")))
    .orderBy(desc(beautyIdentityVerificationsTable.createdAt))
    .limit(100);
  const businessIds = [...new Set(rows.map((r) => r.businessId))];
  const businesses = businessIds.length
    ? await db.select({ id: beautyBusinessesTable.id, name: beautyBusinessesTable.name })
      .from(beautyBusinessesTable)
      .where(inArray(beautyBusinessesTable.id, businessIds))
    : [];
  const nameById = Object.fromEntries(businesses.map((b) => [b.id, b.name]));
  res.json({
    submissions: rows.map((r) => ({
      ...publicIdentityStatus(r),
      businessName: nameById[r.businessId] ?? null,
      documentFrontUrl: `/api/beauty/identity/document?key=${encodeURIComponent(r.documentFrontKey)}`,
      documentBackUrl: r.documentBackKey
        ? `/api/beauty/identity/document?key=${encodeURIComponent(r.documentBackKey)}`
        : null,
      selfieUrl: `/api/beauty/identity/document?key=${encodeURIComponent(r.selfieKey)}`,
      businessDocUrl: r.businessDocKey
        ? `/api/beauty/identity/document?key=${encodeURIComponent(r.businessDocKey)}`
        : null,
    })),
  });
});

router.patch("/beauty/admin/identity/:idvId/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const idvId = Number(req.params.idvId);
  const decision = String(req.body?.decision || "");
  if (!["verified", "rejected"].includes(decision)) {
    res.status(400).json({ error: "decision must be verified or rejected" });
    return;
  }
  const [row] = await db.select().from(beautyIdentityVerificationsTable)
    .where(eq(beautyIdentityVerificationsTable.id, idvId)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  const rejectionReason = decision === "rejected"
    ? String(req.body?.rejectionReason || "Documents unclear").slice(0, 500)
    : null;
  await db.update(beautyIdentityVerificationsTable).set({
    status: decision,
    rejectionReason,
    reviewedBy: req.userId!,
    reviewedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(beautyIdentityVerificationsTable.id, idvId));
  await db.update(beautyBusinessesTable).set({
    identityStatus: decision,
    identityRejectionReason: rejectionReason,
    updatedAt: new Date(),
  }).where(eq(beautyBusinessesTable.id, row.businessId));
  await writeAudit({
    actorId: req.userId!,
    businessId: row.businessId,
    action: `identity_${decision}`,
    entityType: "identity_verification",
    entityId: idvId,
    meta: { rejectionReason },
  });
  await logAdminAction(req, {
    actionType: `beauty_identity_${decision}`,
    actionCategory: "moderation",
    description: `Beauty business #${row.businessId} identity #${idvId} -> ${decision}`,
    targetType: "beauty_business",
    targetId: row.businessId,
    afterState: { identityStatus: decision },
    riskLevel: decision === "verified" ? "high" : "medium",
  });
  await notify(row.userId, {
    businessId: row.businessId,
    type: "identity_decision",
    title: decision === "verified" ? "Séduire Beauty identity verified" : "Séduire Beauty identity rejected",
    body: rejectionReason || "You can continue onboarding once your documents are approved.",
    href: "/beauty/my-businesses",
  });
  res.json({ ok: true, identityStatus: decision });
});

router.get("/beauty/admin/overview", requireAuth, requireModerator, async (req, res) => {
  const countries = selectedCatalogCountries(req.user!, req.query.country);
  const [bizCounts] = await db.select({
    total: sql<number>`count(*)::int`,
    approved: sql<number>`count(*) FILTER (WHERE status = 'approved')::int`,
    submitted: sql<number>`count(*) FILTER (WHERE status IN ('submitted', 'under_review'))::int`,
    suspended: sql<number>`count(*) FILTER (WHERE status = 'suspended')::int`,
  }).from(beautyBusinessesTable).where(catalogFilter("beauty_businesses", countries));

  const [apptCounts] = await db.select({
    total: sql<number>`count(*)::int`,
    completed: sql<number>`count(*) FILTER (WHERE status = 'completed')::int`,
    pending: sql<number>`count(*) FILTER (WHERE status = 'pending_confirmation')::int`,
  }).from(beautyAppointmentsTable).where(countries ? sql`exists (
    select 1 from beauty_businesses where id = beauty_appointments.business_id
      and ${catalogFilter("beauty_businesses", countries)}
  )` : undefined);

  const [reportCounts] = await db.select({
    open: sql<number>`count(*) FILTER (WHERE status = 'open')::int`,
  }).from(beautyReportsTable).where(beautyReportFilter(countries));

  res.json({
    businesses: bizCounts,
    appointments: apptCounts,
    openReports: reportCounts?.open ?? 0,
    publicLaunch: BEAUTY_PUBLIC_LAUNCH,
  });
});

// Read-only appointment summary: no address, phone, payment details or identity documents.
router.get("/beauty/admin/appointments", requireAuth, requireSuperAdmin, async (req, res) => {
  const countries = selectedCatalogCountries(req.user!, req.query.country);
  const scope = countries ? sql`exists (select 1 from beauty_businesses
    where id = beauty_appointments.business_id and ${catalogFilter("beauty_businesses", countries)})` : undefined;
  const appointments = await db.select({ id: beautyAppointmentsTable.id,
    businessId: beautyAppointmentsTable.businessId, name: beautyAppointmentsTable.serviceNameSnapshot,
    status: beautyAppointmentsTable.status, createdAt: beautyAppointmentsTable.startsAt, customerId: beautyAppointmentsTable.customerId })
    .from(beautyAppointmentsTable).where(scope).orderBy(desc(beautyAppointmentsTable.startsAt)).limit(200);
  const { withCustomerPreviews } = await import("../lib/adminPreviews");
  res.json({ appointments: await withCustomerPreviews(appointments) });
});

router.get("/beauty/admin/businesses", requireAuth, requireModerator, async (req, res): Promise<void> => {
  const status = String(req.query.status || "").trim();
  const countryRaw = String(req.query.country || "").trim();
  const conds = [];
  if (status) conds.push(eq(beautyBusinessesTable.status, status));
  if (countryRaw && countryRaw !== "all") {
    const canonical = canonicalizeMarketplaceCountry(countryRaw) || countryRaw;
    conds.push(marketplaceCountrySqlCondition(beautyBusinessesTable.country, canonical));
  }
  const rows = await db.select().from(beautyBusinessesTable)
    .where(and(catalogFilter("beauty_businesses", catalogCountries(req.user!)), ...conds))
    .orderBy(desc(beautyBusinessesTable.updatedAt))
    .limit(200);
  const { withOwnerPreviews } = await import("../lib/adminPreviews");
  res.json({ businesses: await withOwnerPreviews(rows.map((row) => ({ ...shapeOwnerBusiness(row), ownerId: row.ownerId }))) });
});

router.post("/beauty/admin/businesses/:id/decide", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!await mayManageCatalog(req.user!, "beauty", "beauty_businesses", id)) {
    res.status(403).json({error:"Outside authorized catalog"}); return;
  }
  const [biz] = await db.select().from(beautyBusinessesTable)
    .where(eq(beautyBusinessesTable.id, id)).limit(1);
  if (!biz) { res.status(404).json({ error: "Not found" }); return; }

  const decision = String(req.body?.decision || req.body?.action || "").trim().toLowerCase();
  const notes = String(req.body?.notes || req.body?.reason || "").slice(0, 2000);
  const patch: Partial<typeof beautyBusinessesTable.$inferInsert> = {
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

  const [updated] = await db.update(beautyBusinessesTable).set(patch)
    .where(and(eq(beautyBusinessesTable.id, id), catalogFilter("beauty_businesses", catalogCountries(req.user!)))).returning();
  if (!updated) { res.status(403).json({ error: "Outside authorized catalog" }); return; }
  await writeAudit({
    actorId: req.userId!,
    businessId: id,
    action: `admin_${decision}`,
    entityType: "business",
    entityId: id,
    meta: { notes },
  });
  await logAdminAction(req, {
    actionType: `beauty_business_${decision}`,
    actionCategory: "moderation",
    description: `Beauty business #${id} (${updated.name}) -> ${decision}`,
    targetType: "beauty_business",
    targetId: id,
    targetName: updated.name,
    beforeState: { status: biz.status },
    afterState: { status: updated.status },
    riskLevel: decision === "suspend" ? "high" : "medium",
  });

  await notify(biz.ownerId, {
    businessId: id,
    type: "admin_decision",
    title: `Séduire Beauty application: ${decision}`,
    body: notes || `Your business status is now ${patch.status}`,
    href: "/beauty/my-businesses",
  });

  res.json({ business: shapeOwnerBusiness(updated) });
});

/**
 * Admin model/service queue — list, reject, soft-delete (and bulk).
 * Models are beauty_services rows with photos; admins may reject or erase any.
 * Bulk routes MUST be registered before :id routes so Express does not treat
 * "reject-all" / "delete-all" as ids.
 */
router.get("/beauty/admin/services", requireAuth, requireModerator, async (req, res): Promise<void> => {
  const reviewStatus = String(req.query.reviewStatus || req.query.status || "").trim().toLowerCase();
  const includeDeleted = String(req.query.includeDeleted || "") === "1";
  const conds = [];
  if (!includeDeleted) {
    conds.push(sql`${beautyServicesTable.status} <> 'deleted'`);
  }
  if (reviewStatus === "under_review" || reviewStatus === "approved" || reviewStatus === "rejected") {
    conds.push(eq(beautyServicesTable.reviewStatus, reviewStatus));
  } else if (reviewStatus === "deleted") {
    conds.push(eq(beautyServicesTable.status, "deleted"));
  }
  const rows = await db.select().from(beautyServicesTable)
    .where(and(catalogFilter("beauty_services", selectedCatalogCountries(req.user!, req.query.country)), ...conds))
    .orderBy(desc(beautyServicesTable.updatedAt))
    .limit(300);
  res.json({
    services: rows.map((row) => shapePublicService(row)),
  });
});

router.post("/beauty/admin/services/reject-all", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 2000) : "";
  const scope = "under_review";
  if (!reason || req.body?.scope !== scope) {
    res.status(400).json({ error: "Reason and explicit under_review scope required" });
    return;
  }
  const statuses = ["under_review"] as const;
  const targets = await db.select({ id: beautyServicesTable.id })
    .from(beautyServicesTable)
    .where(and(
      inArray(beautyServicesTable.reviewStatus, [...statuses]),
      sql`${beautyServicesTable.status} <> 'deleted'`,
    ))
    .limit(500);
  let rejected = 0;
  const errors: Array<{ id: number; error: string }> = [];
  for (const t of targets) {
    const result = await rejectModulePublicationEntity({
      entityTable: "beauty_services",
      entityId: t.id,
      reason,
      rejectedBy: req.userId!,
    });
    if (result.ok) rejected += 1;
    else errors.push({ id: t.id, error: result.error });
  }
  await writeAudit({
    actorId: req.userId!,
    businessId: null,
    action: "admin_reject_all_services",
    entityType: "service",
    meta: { reason, scope, rejected, attempted: targets.length },
  });
  await logAdminAction(req, {
    actionType: "beauty_services_reject_all",
    actionCategory: "moderation",
    description: `Bulk rejected ${rejected}/${targets.length} beauty models/services (scope=${scope})`,
    targetType: "beauty_service",
    metadata: { reason, scope, rejected, attempted: targets.length },
    riskLevel: "high",
  });
  res.json({ ok: true, rejected, attempted: targets.length, errors });
});

router.post("/beauty/admin/services/delete-all", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 2000) : "";
  const scope = "rejected";
  if (!reason || req.body?.scope !== scope) {
    res.status(400).json({ error: "Reason and explicit rejected scope required" });
    return;
  }
  const conds = [sql`${beautyServicesTable.status} <> 'deleted'`, eq(beautyServicesTable.reviewStatus, "rejected")];
  const targets = await db.select({ id: beautyServicesTable.id })
    .from(beautyServicesTable)
    .where(and(...conds))
    .limit(500);
  let deleted = 0;
  for (const t of targets) {
    const changed = await db.update(beautyServicesTable)
      .set({
        status: "deleted",
        updatedAt: new Date(),
        rejectionReason: reason,
        rejectedAt: new Date(),
        rejectedBy: req.userId!,
        autoApproveAt: null,
      } as any)
      .where(and(eq(beautyServicesTable.id, t.id), ...conds))
      .returning({id: beautyServicesTable.id});
    deleted += changed.length;
  }
  await writeAudit({
    actorId: req.userId!,
    businessId: null,
    action: "admin_delete_all_services",
    entityType: "service",
    meta: { reason, scope, deleted, attempted: targets.length },
  });
  await logAdminAction(req, {
    actionType: "beauty_services_delete_all",
    actionCategory: "moderation",
    description: `Bulk soft-deleted ${deleted}/${targets.length} beauty models/services (scope=${scope})`,
    targetType: "beauty_service",
    metadata: { reason, scope, deleted, attempted: targets.length },
    riskLevel: "critical",
  });
  res.json({ ok: true, deleted, attempted: targets.length });
});

router.post("/beauty/admin/services/:id/reject", requireAuth, requireModerator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!await mayManageCatalog(req.user!, "beauty", "beauty_services", id)) {
    res.status(403).json({error:"Outside authorized catalog"}); return;
  }
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" }); return;
  }
  const reason = String(req.body?.reason || req.body?.notes || "").trim().slice(0, 2000);
  if (!reason) {
    res.status(400).json({ error: "Rejection reason is required" }); return;
  }
  const result = await rejectModulePublicationEntity({
    entityTable: "beauty_services",
    entityId: id,
    reason,
    rejectedBy: req.userId!,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error }); return;
  }
  const [row] = await db.select().from(beautyServicesTable)
    .where(eq(beautyServicesTable.id, id)).limit(1);
  if (row) {
    await writeAudit({
      actorId: req.userId!,
      businessId: row.businessId,
      action: "admin_reject_service",
      entityType: "service",
      entityId: id,
      meta: { reason },
    });
    await logAdminAction(req, {
      actionType: "beauty_service_reject",
      actionCategory: "moderation",
      description: `Rejected beauty service #${id} (${row.name}): ${reason}`,
      targetType: "beauty_service",
      targetId: id,
      targetName: row.name,
      riskLevel: "medium",
    });
  }
  res.json({ ok: true, service: row ? shapePublicService(row) : null });
});

router.post("/beauty/admin/services/:id/delete", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!await mayManageCatalog(req.user!, "beauty", "beauty_services", id)) {
    res.status(403).json({error:"Outside authorized catalog"}); return;
  }
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" }); return;
  }
  const reason = String(req.body?.reason || req.body?.notes || "Deleted by admin").trim().slice(0, 2000);
  const [existing] = await db.select().from(beautyServicesTable)
    .where(eq(beautyServicesTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Not found" }); return;
  }
  if (String(existing.status) === "deleted") {
    res.json({ ok: true, service: shapePublicService(existing) }); return;
  }
  const [updated] = await db.update(beautyServicesTable)
    .set({
      status: "deleted",
      updatedAt: new Date(),
      rejectionReason: existing.rejectionReason || reason,
      rejectedAt: existing.rejectedAt || new Date(),
      rejectedBy: existing.rejectedBy || req.userId!,
      autoApproveAt: null,
    } as any)
    .where(and(eq(beautyServicesTable.id, id), catalogFilter("beauty_services", catalogCountries(req.user!))))
    .returning();
  if (!updated) { res.status(403).json({ error: "Outside authorized catalog" }); return; }
  await writeAudit({
    actorId: req.userId!,
    businessId: existing.businessId,
    action: "admin_delete_service",
    entityType: "service",
    entityId: id,
    meta: { reason },
  });
  await logAdminAction(req, {
    actionType: "beauty_service_delete",
    actionCategory: "moderation",
    description: `Soft-deleted beauty service #${id} (${existing.name}): ${reason}`,
    targetType: "beauty_service",
    targetId: id,
    targetName: existing.name,
    beforeState: { status: existing.status },
    afterState: { status: "deleted" },
    riskLevel: "medium",
  });
  res.json({ ok: true, service: shapePublicService(updated) });
});

router.get("/beauty/admin/categories", requireAuth, requireSuperAdmin, async (_req, res) => {
  await ensureDefaultCategories();
  const rows = await db.select().from(beautyCategoriesTable)
    .orderBy(asc(beautyCategoriesTable.sortOrder), asc(beautyCategoriesTable.id));
  res.json({ categories: rows });
});

router.put("/beauty/admin/categories", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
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
      const [row] = await db.update(beautyCategoriesTable).set(payload)
        .where(eq(beautyCategoriesTable.id, id)).returning();
      if (row) saved.push(row);
    } else {
      const [row] = await db.insert(beautyCategoriesTable).values(payload).returning();
      saved.push(row);
    }
  }
  await logAdminAction(req, {
    actionType: "beauty_categories_update",
    actionCategory: "system",
    description: `Updated ${saved.length} Beauty categories`,
    targetType: "beauty_category",
    riskLevel: "low",
  });
  res.json({ categories: saved });
});

router.get("/beauty/admin/countries", requireAuth, requireSuperAdmin, async (_req, res) => {
  const rows = await db.select().from(beautyCountryAvailabilityTable)
    .orderBy(asc(beautyCountryAvailabilityTable.countryCode));
  res.json({ countries: rows });
});

router.put("/beauty/admin/countries", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const items = Array.isArray(req.body?.countries) ? req.body.countries : (
    req.body?.countryCode ? [req.body] : []
  );
  if (!items.length) { res.status(400).json({ error: "countries array or countryCode required" }); return; }

  const saved = [];
  for (const item of items.slice(0, 100)) {
    const countryCode = String(item.countryCode || "").trim().toUpperCase();
    if (!countryCode) continue;
    const [existing] = await db.select().from(beautyCountryAvailabilityTable)
      .where(eq(beautyCountryAvailabilityTable.countryCode, countryCode)).limit(1);
    const payload = {
      enabled: typeof item.enabled === "boolean" ? item.enabled : (existing?.enabled ?? false),
      status: String(item.status || existing?.status || "under_review"),
      notes: item.notes != null ? String(item.notes) : (existing?.notes ?? ""),
      updatedBy: req.userId!,
      updatedAt: new Date(),
    };
    if (existing) {
      const [row] = await db.update(beautyCountryAvailabilityTable).set(payload)
        .where(eq(beautyCountryAvailabilityTable.id, existing.id)).returning();
      saved.push(row);
    } else {
      const [row] = await db.insert(beautyCountryAvailabilityTable).values({
        countryCode,
        ...payload,
      }).returning();
      saved.push(row);
    }
  }
  await logAdminAction(req, {
    actionType: "beauty_countries_update",
    actionCategory: "system",
    description: `Updated ${saved.length} Beauty country rules`,
    targetType: "beauty_country",
    metadata: { codes: saved.map((c) => c.countryCode) },
    riskLevel: "medium",
  });
  res.json({ countries: saved });
});

router.get("/beauty/admin/reports", requireAuth, requireModerator, async (req, res) => {
  const status = String(req.query.status || "").trim();
  const conds = status ? [eq(beautyReportsTable.status, status)] : [];
  const rows = await db.select().from(beautyReportsTable)
    .where(and(beautyReportFilter(selectedCatalogCountries(req.user!, req.query.country)), ...conds))
    .orderBy(desc(beautyReportsTable.createdAt))
    .limit(200);
  const { withPersonPreviews } = await import("../lib/adminPreviews");
  res.json({ reports: await withPersonPreviews(rows, "reporterId") });
});

router.patch("/beauty/admin/reports/:id/decide", requireAuth, requireModerator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || req.body?.status || "").trim().toLowerCase();
  if (!["resolved", "dismissed", "reviewing", "open"].includes(decision)) {
    res.status(400).json({ error: "decision must be resolved|dismissed|reviewing|open" });
    return;
  }
  const scope = beautyReportFilter(catalogCountries(req.user!));
  const [updated] = await db.update(beautyReportsTable).set({
    status: decision,
    resolvedBy: ["resolved", "dismissed"].includes(decision) ? req.userId! : null,
    resolvedAt: ["resolved", "dismissed"].includes(decision) ? new Date() : null,
  }).where(and(eq(beautyReportsTable.id, id), scope)).returning();
  if (!updated && scope) { res.status(403).json({ error: "Forbidden" }); return; }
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
    actionType: "beauty_report_decided",
    actionCategory: "report",
    description: `Beauty report #${id} -> ${decision}`,
    targetType: "beauty_report",
    targetId: id,
    afterState: { status: decision },
    riskLevel: "low",
  });
  res.json({ report: updated });
});

router.get("/beauty/admin/audit", requireAuth, requireModerator, async (req, res) => {
  const businessId = req.query.businessId != null ? Number(req.query.businessId) : null;
  const conds = businessId != null && Number.isFinite(businessId)
    ? [eq(beautyAuditLogsTable.businessId, businessId)]
    : [];
  const countries = catalogCountries(req.user!);
  if (countries) conds.push(sql`exists (select 1 from beauty_businesses where id = beauty_audit_logs.business_id and ${catalogFilter("beauty_businesses", countries)})`);
  const rows = await db.select().from(beautyAuditLogsTable)
    .where(conds.length ? and(...conds) : sql`true`)
    .orderBy(desc(beautyAuditLogsTable.createdAt))
    .limit(200);
  res.json({ logs: rows });
});

export default router;
