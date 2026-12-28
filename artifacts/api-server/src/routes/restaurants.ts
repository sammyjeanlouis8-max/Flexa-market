import { canonicalizeMarketplaceCountry } from "../lib/marketplaceCountryEligibility";
import { canMoveReservation } from "../lib/restaurantReservationFlow";
import { reservationCharge } from "../lib/restaurantReservationPayment";
/**
 * Flexa Restaurant API — free launch (no commission / no mandatory subscription).
 * Restaurant delivery is owner-managed — never Flexa Market drivers.
 */
import { matchesRestaurantCheckout } from "../lib/restaurantCheckoutScope";
import { restaurantCountryEqualsSql, sameRestaurantCountryValue } from "../lib/restaurantCountryMatch";
import {
  canonicalizeCuisineTags,
  cuisineSearchLikePatterns,
  dishMatchesCuisineQuery,
  restaurantMatchesCuisineQuery,
} from "../lib/restaurantCuisineMatch";
import {
  countryCuisineCatalog,
  dishNameCategorySlug,
  resolvePublicDishCategory,
} from "../lib/restaurantCountryCuisines";
import { shapeRestaurantOrderForViewer } from "../lib/restaurantOrderView";
import { releaseRestaurantOrderStock } from "../lib/restaurantOrderStock";
import { Router } from "express";
import { limitModuleWrites } from "../lib/moduleWriteRateLimit";
import { logAdminAction } from "../lib/auditLogger";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  restaurantsTable,
  restaurantIdentityVerificationsTable,
  restaurantOpeningHoursTable,
  restaurantDeliverySettingsTable,
  restaurantFoodSafetyAssessmentsTable,
  restaurantDishModelsTable,
  restaurantDishOptionGroupsTable,
  restaurantDishOptionsTable,
  restaurantDailyMenusTable,
  restaurantDailyMenuItemsTable,
  restaurantOrdersTable,
  restaurantOrderItemsTable,
  restaurantReservationsTable,
  restaurantRatingsTable,
  restaurantDishCommentsTable,
  restaurantDishLikesTable,
  restaurantReportsTable,
  restaurantModerationLogsTable,
  restaurantNotificationsTable,
  restaurantDeliveryStaffTable,
  conversationsTable,
  messagesTable,
} from "@workspace/db";
import { hasRole, optionalAuth, requireAuth, requireNotRestricted, requireSuperAdmin } from "../middlewares/auth";
import { requireSellerModule } from "../middlewares/sellerModules";
import { publicDisplayName } from "../lib/publicDisplayName";
import { isValidBusinessPhone, normalizeDialablePhone } from "../lib/restaurantPhone";
import {
  assertCountryAllowsPublicOps,
  isCountryPubliclyActive,
  isBusinessCategoryEnabled,
  isHomeKitchenBusinessType,
  isHomeKitchenMarketAllowed,
  isRestaurantMarketCleared,
  normalizeRestaurantCountryCode,
} from "../lib/restaurantCountryPolicy";
import {
  dishCanonicalId,
  restaurantCanonicalId,
  uniqueByCanonicalId,
} from "../lib/restaurantHomeDedupe";
import {
  getRestaurantCountry,
  hasBlockingExpiredOrMissingPermits,
  listComplianceRequirements,
  listJurisdictions,
  listRegulatoryAuditLogs,
  listRestaurantCountries,
  upsertComplianceRequirement,
  upsertJurisdiction,
  upsertRestaurantCountry,
} from "../lib/restaurantCountryStore";
import {
  FOOD_SAFETY_ARTICLE_VERSION,
  gradeFoodSafetyQuiz,
  publicQuizPayload,
} from "../lib/restaurantFoodSafety";
import {
  addDaysYmd,
  dishAvailabilityLabel,
  dishIsOrderableNow,
  getRestaurantAvailabilityStatus,
  isRestaurantOpenNow,
  localYmd,
  parseHm,
} from "../lib/restaurantSchedule";
import {
  restaurantDocUpload,
  uploadRestaurantIdentityDoc,
  serveRestaurantIdentityDocument,
  publicIdentityStatus,
  latestIdentityForRestaurant,
} from "../lib/restaurantDocAccess";
import {
  IDENTITY_DOC_TYPES,
  assertIdentityImageBuffer,
  requiresDocumentBack,
  resolveIdentityStatus,
  runTrustedIdentityChecks,
  toDbIdentityStatus,
} from "../lib/restaurantIdentityVerification";
import {
  isLocalIdentityVerified,
  userHasVerifiedIdentity,
} from "../lib/userIdentityEligibility";
import {
  RESTAURANT_PUBLIC_LAUNCH,
  RESTAURANT_PUBLIC_LISTING_STATUSES,
  RESTAURANT_FULFILLMENT_DISCLAIMER,
  RESTAURANT_DRIVER_POLICY,
  canAccessRestaurantModule,
  canAccessRestaurantStaff,
  canTransitionRestaurantOrder,
  normalizeRestaurantOrderStatus,
  isQaIsoRestaurantName,
  parseRestaurantAdminStatusFilter,
  staffBypassesCustomerGeoFilters,
} from "../lib/restaurantAccess";
import {
  RESTAURANT_FLEXA_DELIVERY_ENABLED,
  computeMerchantDeliveryFeeMinor,
  deliveryMethodLabel,
  isDeliveryWindowOpen,
  isWithinDeliveryRadius,
  normalizeDeliveryMethod,
  resolveEnabledMethods,
  zoneAllowsAddress,
  type RestaurantDeliveryMethod,
} from "../lib/restaurantDelivery";
import { ensureTodayMenuFromAvailableDishes } from "../lib/restaurantDailyMenuFill";
import {
  toMinorUnits,
  fromMinorUnits,
  validateSellerCurrency,
  defaultCurrencyForCountry,
  FlexaCurrencyError,
  resolveCurrencyUpdate,
} from "../lib/restaurantMoney"
import { validateMarketplaceCategoryForm } from "../lib/marketplaceFormSchemas";
import { isOfficialRestaurantMenuCategory } from "../lib/restaurantMenuCategoriesCatalog";;
import {
  createRestaurantPaymentIntent,
  createRestaurantReservationPaymentIntent,
  refundCancelledRestaurantReservation,
  refundRestaurantOrder,
} from "../lib/restaurantStripe";
import {
  approveModuleReviewFields,
  isPubliclyVisibleModulePublication,
  moduleReviewApiFields,
  rejectModuleReviewFields,
  startModuleReviewClock,
} from "../lib/modulePublicationReview";
import { notifyRestaurantReview } from "../lib/restaurantReviewNotify";
import {
  RESTAURANT_CARD_MESSAGE_TYPE,
  buildRestaurantCardPayload,
  restaurantCardClientMessageId,
  restaurantCardPreview,
  serializeRestaurantCard,
} from "../lib/restaurantChatCard";

const router = Router();
router.use(limitModuleWrites);

const RESTAURANT_BLOCKED_MENU_PARENT_STATUSES = new Set([
  "under_review",
  "submitted",
  "rejected",
]);

function startRestaurantItemReviewClockFields() {
  const { status: _status, ...fields } = startModuleReviewClock();
  return fields;
}

function restaurantReviewApiFields(row: typeof restaurantsTable.$inferSelect) {
  return moduleReviewApiFields({
    reviewStatus: row.status,
    status: row.status,
    reviewSubmittedAt: row.reviewSubmittedAt,
    autoApproveAt: row.autoApproveAt,
    rejectionReason: row.rejectionReason,
    rejectedAt: row.rejectedAt,
    rejectedBy: row.rejectedBy,
  });
}

function applyRestaurantSubmitReviewClock(patch: Record<string, unknown>) {
  const clock = startModuleReviewClock();
  Object.assign(patch, {
    status: clock.status,
    reviewSubmittedAt: clock.reviewSubmittedAt,
    autoApproveAt: clock.autoApproveAt,
    rejectionReason: clock.rejectionReason,
    rejectedAt: clock.rejectedAt,
    rejectedBy: clock.rejectedBy,
    publishedAt: null,
  });
}

function maybeRestartRestaurantItemReview(
  existing: { reviewStatus: string; defaultAvailable?: boolean },
  patch: Record<string, unknown>,
  becomingCustomerVisible: boolean,
) {
  if (!becomingCustomerVisible) return;
  const status = String(existing.reviewStatus || "approved").toLowerCase();
  if (status === "under_review") return;
  if (status === "approved" && existing.defaultAvailable) return;
  Object.assign(patch, startRestaurantItemReviewClockFields());
}

function shapeDishModel(row: typeof restaurantDishModelsTable.$inferSelect) {
  return {
    ...row,
    ...moduleReviewApiFields({
      reviewStatus: row.reviewStatus,
      reviewSubmittedAt: row.reviewSubmittedAt,
      autoApproveAt: row.autoApproveAt,
      rejectionReason: row.rejectionReason,
      rejectedAt: row.rejectedAt,
      rejectedBy: row.rejectedBy,
    }),
  };
}

function publicMayViewRestaurantMenuItem(
  restaurant: typeof restaurantsTable.$inferSelect,
  item: typeof restaurantDailyMenuItemsTable.$inferSelect,
): boolean {
  const parentStatus = String(restaurant.status || "").toLowerCase();
  if (RESTAURANT_BLOCKED_MENU_PARENT_STATUSES.has(parentStatus)) return false;
  if (!RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status)) return false;
  return isPubliclyVisibleModulePublication({ reviewStatus: item.reviewStatus });
}

const PRIVACY_NOTICE =
  "Your identification documents and selfie are strictly confidential. They are used to verify your identity and protect the Flexa Market community. Only authorized Flexa Market security and verification personnel can access this information. Your documents and selfie will never appear on your public restaurant profile.";

/** Accept absolute https(s) or same-origin Wasabi proxy paths; reject data/blob/file. */
function sanitizeRestaurantMediaUrl(raw: unknown): string | null {
  const [url] = sanitizeRestaurantMediaUrls(raw == null || raw === "" ? [] : [raw], 1);
  return url ?? null;
}

function sanitizeRestaurantMediaUrls(raw: unknown, max = 8): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(String)
    .map((u) => u.trim())
    .filter((u) => {
      if (!u || /^(data:|blob:|file:)/i.test(u)) return false;
      if (/^https?:\/\//i.test(u)) return true;
      return /^\/api\/storage\//i.test(u);
    })
    .slice(0, max);
}

function isStaff(user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined) {
  return canAccessRestaurantStaff(user);
}

/** While public launch is false, require authenticated staff (or public launch). */
async function requireRestaurantAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  if (RESTAURANT_PUBLIC_LAUNCH) {
    next();
    return;
  }
  await requireAuth(req, res, async () => {
    if (canAccessRestaurantModule(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Flexa Restaurant preview is Super Admin only" });
  });
}

async function requireRestaurantAuthAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (canAccessRestaurantModule(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Flexa Restaurant preview is Super Admin only" });
  });
}

async function appendOrderStatusHistory(input: {
  orderId: number;
  fromStatus: string | null;
  toStatus: string;
  actorId: number;
  note?: string;
}) {
  try {
    await db.execute(sql`
      INSERT INTO restaurant_order_status_history (order_id, from_status, to_status, actor_id, note)
      VALUES (${input.orderId}, ${input.fromStatus}, ${input.toStatus}, ${input.actorId}, ${input.note ?? ""})
    `);
  } catch (err) {
    // Table may not exist yet on a mid-deploy process; do not fail the status update.
    console.warn("restaurant order status history insert skipped", err);
  }
}

async function notify(userId: number, input: {
  restaurantId?: number | null;
  type: string;
  title: string;
  body?: string;
  href?: string;
}) {
  await db.insert(restaurantNotificationsTable).values({
    userId,
    restaurantId: input.restaurantId ?? null,
    type: input.type,
    title: input.title,
    body: input.body ?? "",
    href: input.href ?? null,
  });
}

const isHomeKitchenType = isHomeKitchenBusinessType;

function normalizeBusinessType(raw: string | null | undefined) {
  if (isHomeKitchenType(raw)) return "home_kitchen";
  const v = String(raw || "traditional").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const aliases: Record<string, string> = {
    restaurant: "traditional",
    restaurants: "traditional",
    traditional_restaurant: "traditional",
    home: "home_kitchen",
    homekitchen: "home_kitchen",
    truck: "food_truck",
    foodtruck: "food_truck",
    bakeries: "bakery",
    catering_service: "catering",
  };
  return aliases[v] || v;
}

function cuisineBrowseSql(cuisine: string) {
  const patterns = cuisineSearchLikePatterns(cuisine);
  if (!patterns.length) return null;
  const clauses = patterns.flatMap((like) => [
    sql`EXISTS (
      SELECT 1 FROM unnest(${restaurantsTable.cuisineTags}) AS tag
      WHERE tag ILIKE ${like}
    )`,
    ilike(restaurantsTable.name, like),
    ilike(restaurantsTable.description, like),
    sql`EXISTS (
      SELECT 1 FROM restaurant_daily_menu_items dmi
      WHERE dmi.restaurant_id = ${restaurantsTable.id}
        AND dmi.review_status = 'approved'
        AND (
          dmi.name ILIKE ${like}
          OR coalesce(dmi.category, '') ILIKE ${like}
        )
    )`,
  ]);
  return clauses.length ? or(...clauses) : null;
}

type MenuPreviewShape = {
  id: number;
  name: string;
  photos: string[];
  price: number;
  currency: string;
  availableFrom: string;
  availableUntil: string;
  soldOut: boolean;
  availability: string;
  orderableNow: boolean;
  acceptsReservations: boolean;
};

function shapePublicRestaurant(
  row: typeof restaurantsTable.$inferSelect,
  extras?: {
    openNow?: boolean;
    availabilityStatus?: string;
    delivery?: typeof restaurantDeliverySettingsTable.$inferSelect | null;
    hours?: Array<typeof restaurantOpeningHoursTable.$inferSelect>;
    menuPreview?: MenuPreviewShape[];
    distanceKm?: number | null;
  },
) {
  const homeKitchen = isHomeKitchenType(row.businessType);
  // Never expose private residential addresses for home kitchens.
  const allowPublicAddress = !homeKitchen && row.showPublicAddress;
  const serviceArea =
    homeKitchen
      ? `Serving ${[row.city, row.region || row.country].filter(Boolean).join(", ")}`
      : null;
  const publicAddress = allowPublicAddress
    ? (row.publicPickupAddress || row.streetAddress || null)
    : (homeKitchen ? null : (row.publicPickupAddress || null));
  const prepMinutes = extras?.delivery?.estimatedDeliveryMinutes ?? 30;

  return {
    id: row.id,
    ownerId: row.ownerId,
    businessType: normalizeBusinessType(row.businessType),
    name: row.name,
    slug: row.slug,
    description: row.description,
    logoUrl: row.logoUrl,
    coverUrl: row.coverUrl,
    galleryPhotos: row.galleryPhotos ?? [],
    cuisineTags: row.cuisineTags ?? [],
    phone: row.phone,
    whatsapp: row.whatsapp,
    country: row.country,
    region: row.region,
    city: row.city,
    streetAddress: allowPublicAddress ? row.streetAddress : null,
    publicPickupAddress: publicAddress,
    showPublicAddress: allowPublicAddress,
    postalCode: allowPublicAddress ? row.postalCode : null,
    serviceArea,
    addressPrivacyNote: homeKitchen
      ? "Home Kitchen — Fresh, homemade meals prepared in a clean and safe kitchen. Address kept private for your safety."
      : null,
    latitude: allowPublicAddress || row.businessType === "food_truck" ? row.latitude : null,
    longitude: allowPublicAddress || row.businessType === "food_truck" ? row.longitude : null,
    timezone: row.timezone,
    status: row.status,
    identityStatus: row.identityStatus,
    identityVerifiedBadge: row.identityStatus === "verified",
    identityBadgeMeaning: "Identity verified only — not a food-safety inspection by Flexa Market.",
    foodSafetyCompleted: row.foodSafetyCompleted,
    acceptsReservations: row.acceptsReservations,
    acceptsNextDayReservations: row.acceptsNextDayReservations,
    reservationFee: Number(row.reservationFee) || 0,
    reservationFeeMinor: Number(row.reservationFeeMinor) || 0,
    vacationMode: row.vacationMode,
    temporarilyClosed: row.temporarilyClosed,
    avgRating: row.avgRating,
    ratingCount: row.ratingCount,
    profileViews: row.profileViews,
    subscriptionPlan: "free",
    subscriptionEnforced: false,
    platformFees: { commission: 0, registrationFee: 0, monthlySubscription: 0 },
    openNow: extras?.openNow ?? false,
    isOpenNow: extras?.openNow ?? false,
    availabilityStatus: extras?.availabilityStatus
      ?? (extras?.openNow ? "open" : "closed"),
    fulfillment: extras?.delivery?.fulfillment ?? "pickup",
    ownerManagedDelivery: extras?.delivery?.ownerManagedDelivery ?? true,
    deliveryManagedByRestaurant: true,
    deliveryDisclaimer: RESTAURANT_FULFILLMENT_DISCLAIMER,
    driverPolicy: RESTAURANT_DRIVER_POLICY,
    usesFlexaDrivers: false,
    deliveryFee: extras?.delivery
      ? fromMinorUnits(extras.delivery.deliveryFeeMinor || toMinorUnits(extras.delivery.deliveryFee || 0))
      : 0,
    deliveryFeeMinor: extras?.delivery?.deliveryFeeMinor ?? toMinorUnits(extras?.delivery?.deliveryFee ?? 0),
    minOrderAmount: extras?.delivery
      ? fromMinorUnits(extras.delivery.minOrderAmountMinor || toMinorUnits(extras.delivery.minOrderAmount || 0))
      : 0,
    minOrderAmountMinor: extras?.delivery?.minOrderAmountMinor ?? 0,
    deliveryRadiusKm: extras?.delivery?.deliveryRadiusKm ?? null,
    freeDeliveryMin: extras?.delivery?.freeDeliveryMin ?? null,
    freeDeliveryMinMinor: extras?.delivery?.freeDeliveryMinMinor ?? null,
    pickupAvailable: extras?.delivery?.pickupAvailable ?? true,
    deliveryAvailable: extras?.delivery
      ? !!(extras.delivery.deliveryAvailable && !extras.delivery.deliverySuspended)
      : false,
    deliverySuspended: extras?.delivery?.deliverySuspended ?? false,
    merchantDeliveryEnabled: extras?.delivery?.merchantDeliveryEnabled
      ?? !!(extras?.delivery?.deliveryAvailable && !extras?.delivery?.deliverySuspended),
    flexaDeliveryEnabled: !!(extras?.delivery?.flexaDeliveryEnabled && RESTAURANT_FLEXA_DELIVERY_ENABLED),
    flexaDeliveryFeatureEnabled: RESTAURANT_FLEXA_DELIVERY_ENABLED,
    feeMode: extras?.delivery?.feeMode ?? "fixed",
    feePerKmMinor: extras?.delivery?.feePerKmMinor ?? 0,
    feePerKm: fromMinorUnits(extras?.delivery?.feePerKmMinor ?? 0),
    deliveryHours: extras?.delivery?.deliveryHours ?? [],
    deliveryMethods: resolveEnabledMethods(extras?.delivery),
    estimatedPrepMinutes: extras?.delivery?.estimatedPrepMinutes ?? prepMinutes,
    estimatedDeliveryMinutes: extras?.delivery?.estimatedDeliveryMinutes ?? null,
    deliveryZones: extras?.delivery?.deliveryZones ?? [],
    hours: (extras?.hours ?? []).map((h) => ({
      weekday: h.weekday,
      isClosed: h.isClosed,
      openTime: h.openTime,
      closeTime: h.closeTime,
      overnight: h.overnight,
    })),
    menuPreview: extras?.menuPreview ?? undefined,
    distanceKm: extras?.distanceKm ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...restaurantReviewApiFields(row),
  };
}

async function loadOwnerRestaurant(ownerId: number, restaurantId?: number) {
  const cond = restaurantId
    ? and(eq(restaurantsTable.id, restaurantId), eq(restaurantsTable.ownerId, ownerId))
    : eq(restaurantsTable.ownerId, ownerId);
  const [row] = await db.select().from(restaurantsTable).where(cond!).limit(1);
  return row ?? null;
}

function shapeMenuItem(
  item: typeof restaurantDailyMenuItemsTable.$inferSelect,
  restaurant: typeof restaurantsTable.$inferSelect,
  menuDate: string,
) {
  const label = dishAvailabilityLabel(
    item,
    restaurant.timezone,
    {
      menuDate,
      acceptsReservations: restaurant.acceptsReservations && restaurant.acceptsNextDayReservations && item.acceptsReservations,
    },
  );
  return {
    id: item.id,
    dailyMenuId: item.dailyMenuId,
    restaurantId: item.restaurantId,
    dishModelId: item.dishModelId,
    name: item.name,
    description: item.description,
    photos: item.photos ?? [],
    price: item.price,
    currency: item.currency,
    category: resolvePublicDishCategory(item.category, item.name, restaurant.country),
    ingredients: item.ingredients,
    allergens: item.allergens,
    availablePortions: item.availablePortions,
    soldCount: item.soldCount,
    soldOut: item.soldOut,
    paused: !!item.paused,
    availableFrom: item.availableFrom,
    availableUntil: item.availableUntil,
    recurringWeekdays: item.recurringWeekdays ?? [],
    availableWeekdays: (item.recurringWeekdays && item.recurringWeekdays.length)
      ? item.recurringWeekdays
      : [],
    acceptsReservations: item.acceptsReservations,
    availability: label,
    orderableNow: dishIsOrderableNow(item, restaurant.timezone, menuDate),
    ...moduleReviewApiFields({
      reviewStatus: item.reviewStatus,
      reviewSubmittedAt: item.reviewSubmittedAt,
      autoApproveAt: item.autoApproveAt,
      rejectionReason: item.rejectionReason,
      rejectedAt: item.rejectedAt,
      rejectedBy: item.rejectedBy,
    }),
  };
}

function withRestaurantOpenDays<T extends { recurringWeekdays?: number[] | null; availableWeekdays?: number[] }>(
  shaped: T,
  hours: Array<{ weekday: number; isClosed: boolean }>,
): T {
  if (shaped.recurringWeekdays?.length) {
    return { ...shaped, availableWeekdays: shaped.recurringWeekdays };
  }
  const open = hours.filter((row) => !row.isClosed).map((row) => row.weekday);
  return { ...shaped, availableWeekdays: open.length ? open : [0, 1, 2, 3, 4, 5, 6] };
}

function dishLikeKey(item: { id: number; dishModelId: number | null }): string {
  return item.dishModelId ? `model:${item.dishModelId}` : `item:${item.id}`;
}

async function dishLikeState(dishKey: string, userId?: number | null) {
  const [{ count }] = await db.select({
    count: sql<number>`count(*)::int`,
  }).from(restaurantDishLikesTable).where(eq(restaurantDishLikesTable.dishKey, dishKey));
  let liked = false;
  if (userId) {
    const [row] = await db.select({ id: restaurantDishLikesTable.id }).from(restaurantDishLikesTable)
      .where(and(eq(restaurantDishLikesTable.userId, userId), eq(restaurantDishLikesTable.dishKey, dishKey)))
      .limit(1);
    liked = !!row;
  }
  return { likeCount: Number(count) || 0, liked };
}

async function loadVisibleMenuItem(
  req: Parameters<typeof optionalAuth>[0],
  res: Parameters<typeof optionalAuth>[1],
  restaurantId: number,
  itemId: number,
) {
  if (!Number.isFinite(restaurantId) || !Number.isFinite(itemId)) {
    res.status(400).json({ error: "Invalid id" });
    return null;
  }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, restaurantId)).limit(1);
  if (!restaurant) {
    res.status(404).json({ error: "Restaurant not found" });
    return null;
  }
  const isOwner = Number(req.userId) === Number(restaurant.ownerId);
  const publiclyListed = RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status);
  if (!publiclyListed && !isOwner && !isStaff(req.user)) {
    res.status(404).json({ error: "Restaurant not found" });
    return null;
  }
  if (!isOwner && !isStaff(req.user)) {
    const profileCountry = String(req.user?.country || "").trim();
    const queryCountry = String(req.query.country || "").trim();
    const effective = profileCountry || queryCountry;
    if (!effective) {
      res.status(400).json({
        code: "COUNTRY_REQUIRED",
        error: req.userId
          ? "Your account country is required to view this restaurant."
          : "Select a marketplace country.",
      });
      return null;
    }
    if (profileCountry && queryCountry && !sameRestaurantCountry(profileCountry, queryCountry)) {
      res.status(403).json({ error: "Cannot browse restaurants outside your selected country" });
      return null;
    }
    if (restaurant.country && !sameRestaurantCountry(String(restaurant.country), effective)) {
      res.status(404).json({ error: "Restaurant not found" });
      return null;
    }
    const countryRow = await getRestaurantCountry(restaurant.country);
    const gate = assertCountryAllowsPublicOps(countryRow, { businessType: restaurant.businessType });
    if (!gate.ok) {
      res.status(403).json({ error: gate.error, code: gate.code });
      return null;
    }
  }
  const date = localYmd(restaurant.timezone);
  if (publiclyListed) {
    await ensureTodayMenuFromAvailableDishes(restaurant, date);
  }
  const [item] = await db.select().from(restaurantDailyMenuItemsTable)
    .where(and(eq(restaurantDailyMenuItemsTable.id, itemId), eq(restaurantDailyMenuItemsTable.restaurantId, restaurantId)))
    .limit(1);
  if (!item) {
    res.status(404).json({ error: "Dish not found" });
    return null;
  }
  const [menu] = await db.select().from(restaurantDailyMenusTable)
    .where(eq(restaurantDailyMenusTable.id, item.dailyMenuId))
    .limit(1);
  if (!menu || menu.menuDate !== date) {
    res.status(404).json({ error: "Dish not found" });
    return null;
  }
  if (!isOwner && !isStaff(req.user)) {
    if (!publicMayViewRestaurantMenuItem(restaurant, item)) {
      res.status(404).json({ error: "Dish not found" });
      return null;
    }
    const photos = item.photos ?? [];
    if (!Array.isArray(photos) || photos.length < 1 || item.soldOut) {
      res.status(404).json({ error: "Dish not found" });
      return null;
    }
  }
  const hours = await db.select().from(restaurantOpeningHoursTable)
    .where(eq(restaurantOpeningHoursTable.restaurantId, restaurantId));
  const shaped = withRestaurantOpenDays(shapeMenuItem(item, restaurant, date), hours);
  if (!isOwner && !isStaff(req.user)) {
    const visible = shaped.orderableNow
      || shaped.availability === "available_later_today"
      || (shaped.availability === "reserve_tomorrow" && shaped.acceptsReservations);
    if (!visible) {
      res.status(404).json({ error: "Dish not found" });
      return null;
    }
  }
  return { restaurant, item: shaped, menuDate: date };
}

/* ─── Launch / privacy ───────────────────────────────────────────────────── */

router.get("/restaurants/launch", async (_req, res) => {
  const countries = await listRestaurantCountries();
  res.json({
    native: true,
    freeLaunch: true,
    publicLaunch: RESTAURANT_PUBLIC_LAUNCH,
    commission: 0,
    registrationFee: 0,
    monthlySubscriptionRequired: false,
    subscriptionEnforcementEnabled: false,
    ownerManagedDeliveryOnly: true,
    usesFlexaDrivers: false,
    flexaDriverForbidden: true,
    fulfillmentDisclaimer: RESTAURANT_FULFILLMENT_DISCLAIMER,
    driverPolicy: RESTAURANT_DRIVER_POLICY,
    privacyNotice: PRIVACY_NOTICE,
    access: RESTAURANT_PUBLIC_LAUNCH ? "public" : "super_admin_preview",
    countryPolicy: {
      defaultDeny: true,
      legalDisclaimer:
        "Country availability reflects Flexa operational authorization only and does not eliminate legal responsibilities of Flexa Technology LLC or food businesses.",
      countries: countries.map((c) => ({
        countryCode: c.countryCode,
        countryName: c.countryName,
        status: c.status,
        enabled: c.enabled,
        publiclyActive: isCountryPubliclyActive(c),
        restaurantsEnabled: c.restaurantsEnabled,
        foodTrucksEnabled: c.foodTrucksEnabled,
        homeKitchensEnabled: c.homeKitchensEnabled,
      })),
    },
  });
});

router.get("/restaurants/food-safety/quiz", requireRestaurantAuthAccess, (_req, res) => {
  res.json(publicQuizPayload());
});

router.get("/restaurants/identity/privacy-notice", requireRestaurantAccess, (_req, res) => {
  res.json({ notice: PRIVACY_NOTICE });
});

router.get("/restaurants/identity/document", requireAuth, serveRestaurantIdentityDocument);

/* ─── Discover ───────────────────────────────────────────────────────────── */

router.get("/restaurants/browse-categories", optionalAuth, requireRestaurantAccess, async (req, res): Promise<void> => {
  try {
    const queryCountry = String(req.query.country || "").trim();
    const profileCountry = String(req.user?.country || "").trim();
    const staff = isStaff(req.user);
    const staffBrowse = staff || hasRole(req.user, "moderator");
    const country = staffBrowse ? (queryCountry || profileCountry) : (profileCountry || queryCountry);
    if (!country && !staffBrowse) {
      res.json({ country: "", categories: countryCuisineCatalog("Haiti") });
      return;
    }

    const catalog = countryCuisineCatalog(country || "Haiti");
    const conds = [
      sql`lower(${restaurantsTable.status}) IN ('published', 'approved')`,
      sql`trim(${restaurantsTable.name}) !~* '^QA-ISO-[0-9]+([[:space:]]|$)'`,
    ];
    if (country) conds.push(restaurantCountryEqualsSql(restaurantsTable.country, country));
    if (queryCountry && profileCountry && !staffBrowse && !sameRestaurantCountryValue(queryCountry, profileCountry)) {
      res.status(403).json({ error: "Cannot browse restaurants outside your selected country" }); return;
    }
    const countryPolicy = country ? await getRestaurantCountry(country) : null;
    if (!staffBrowse && !isCountryPubliclyActive(countryPolicy)) {
      res.status(403).json({ code: "COUNTRY_DISABLED", categories: [] }); return;
    }
    const candidateRestaurants = await db.select().from(restaurantsTable).where(and(...conds)).limit(80);
    const restaurants = staffBrowse ? candidateRestaurants : candidateRestaurants.filter((r) =>
      isBusinessCategoryEnabled(countryPolicy, r.businessType));
    const restaurantIds = restaurants.map((row) => row.id);
    const dishes = restaurantIds.length
      ? await db.select().from(restaurantDailyMenuItemsTable)
        .where(and(
          inArray(restaurantDailyMenuItemsTable.restaurantId, restaurantIds),
          eq(restaurantDailyMenuItemsTable.reviewStatus, "approved"),
        ))
        .limit(200)
      : [];

    const liveDishes = dishes
      .filter((dish) => Array.isArray(dish.photos) && dish.photos.length > 0 && !dish.soldOut && !dish.paused)
      .map((dish) => {
        const restaurant = restaurants.find((row) => row.id === dish.restaurantId);
        return {
          name: dish.name,
          category: resolvePublicDishCategory(dish.category, dish.name, restaurant?.country || country),
          photo: dish.photos?.[0] || catalog[1]?.image || catalog[0].image,
        };
      });

    const categories = catalog
      .filter((category) => {
        if (category.kind === "all" || category.kind === "cuisine") return true;
        return restaurants.some((row) =>
          restaurantMatchesCuisineQuery({
            query: category.query,
            cuisineTags: row.cuisineTags,
            name: row.name,
            description: row.description,
            dishes: liveDishes,
          }),
        ) || liveDishes.some((dish) =>
          restaurantMatchesCuisineQuery({
            query: category.query,
            dishes: [dish],
          }),
        );
      })
      .map((category) => ({
        slug: category.slug,
        query: category.query,
        kind: category.kind,
        labelEn: category.labelEn,
        labelFr: category.labelFr,
        labelHt: category.labelHt,
        labelEs: category.labelEs,
        image: category.image,
      }));

    const seenDishNames = new Set(categories.map((category) => category.labelFr.toLowerCase()));
    for (const dish of liveDishes) {
      const key = dish.name.trim().toLowerCase();
      if (!key || seenDishNames.has(key)) continue;
      seenDishNames.add(key);
      categories.push({
        slug: dishNameCategorySlug(dish.name),
        query: dish.name,
        kind: "dish",
        labelEn: dish.name,
        labelFr: dish.name,
        labelHt: dish.name,
        labelEs: dish.name,
        image: dish.photo,
      });
    }

    res.json({ country: country || "", categories });
  } catch (err) {
    req.log?.error?.({ err }, "GET /restaurants/browse-categories failed");
    res.status(500).json({ error: "Unable to load restaurant categories.", categories: [] });
  }
});


/**
 * Customer Accueil feed — unique nearby restaurants + unique daily dishes.
 * Mounted before `/restaurants/:id` so `:id` never captures "home-feed".
 */
router.get("/restaurants/home-feed", optionalAuth, requireRestaurantAccess, async (req, res): Promise<void> => {
  try {
    const q = String(req.query.q || "").trim();
    const cuisine = String(req.query.cuisine || "").trim();
    const fulfillment = String(req.query.fulfillment || "").trim();
    const openNowOnly = req.query.openNow === "1" || req.query.openNow === "true";
    const lat = req.query.lat != null ? Number(req.query.lat) : null;
    const lng = req.query.lng != null ? Number(req.query.lng) : null;
    const nearby = req.query.nearby === "1" || req.query.nearby === "true" || (lat != null && lng != null);
    const radiusKmRaw = req.query.radiusKm != null ? Number(req.query.radiusKm) : (nearby ? 40 : null);
    const radiusKm = radiusKmRaw != null && Number.isFinite(radiusKmRaw) ? Math.min(200, Math.max(1, radiusKmRaw)) : null;
    const restaurantLimit = Math.min(40, Math.max(1, Number(req.query.restaurantLimit) || 16));
    const dishLimit = Math.min(40, Math.max(1, Number(req.query.dishLimit) || 16));

    const queryCountry = String(req.query.country || "").trim();
    const profileCountry = String(req.user?.country || "").trim();
    const staff = isStaff(req.user);
    const staffBrowse = staff || hasRole(req.user, "moderator");
    const forceAllCountries = staffBrowse && ["1", "true", "yes"].includes(
      String(req.query.allCountries || "").trim().toLowerCase(),
    );
    const country = forceAllCountries
      ? ""
      : staffBrowse
        ? (queryCountry || "")
        : (profileCountry || queryCountry);

    if (!country && !staffBrowse) {
      res.json({
        restaurants: [],
        dailyMenu: [],
        totalRestaurants: 0,
        totalDishes: 0,
        freeLaunch: true,
        code: "COUNTRY_REQUIRED",
      });
      return;
    }
    if (queryCountry && profileCountry && !staffBrowse && !sameRestaurantCountryValue(queryCountry, profileCountry)) {
      res.status(403).json({ error: "Cannot browse restaurants outside your selected country" });
      return;
    }
    if (country && !staffBrowse) {
      const countryRow = await getRestaurantCountry(country);
      const gate = assertCountryAllowsPublicOps(countryRow);
      if (!gate.ok) {
        res.status(403).json({
          error: gate.error,
          code: gate.code,
          restaurants: [],
          dailyMenu: [],
        });
        return;
      }
    }

    const conds = [
      sql`lower(${restaurantsTable.status}) IN ('published', 'approved')`,
      sql`trim(${restaurantsTable.name}) !~* '^QA-ISO-[0-9]+([[:space:]]|$)'`,
      sql`coalesce(${restaurantsTable.temporarilyClosed}, false) = false`,
      sql`coalesce(${restaurantsTable.vacationMode}, false) = false`,
    ];
    if (country) conds.push(restaurantCountryEqualsSql(restaurantsTable.country, country));
    if (cuisine) {
      const cuisineMatch = cuisineBrowseSql(cuisine);
      if (cuisineMatch) conds.push(cuisineMatch);
    }
    if (q) {
      conds.push(or(
        ilike(restaurantsTable.name, `%${q}%`),
        ilike(restaurantsTable.description, `%${q}%`),
        ilike(restaurantsTable.city, `%${q}%`),
        sql`EXISTS (
          SELECT 1 FROM unnest(${restaurantsTable.cuisineTags}) AS tag
          WHERE tag ILIKE ${`%${q}%`}
        )`,
        sql`EXISTS (
          SELECT 1 FROM restaurant_daily_menu_items dmi
          WHERE dmi.restaurant_id = ${restaurantsTable.id}
            AND dmi.review_status = 'approved'
            AND coalesce(dmi.sold_out, false) = false
            AND coalesce(dmi.paused, false) = false
            AND dmi.name ILIKE ${`%${q}%`}
        )`,
      )!);
    }

    const rows = await db
      .select()
      .from(restaurantsTable)
      .where(and(...conds))
      .orderBy(desc(restaurantsTable.avgRating), desc(restaurantsTable.publishedAt))
      .limit(120);

    const restaurantOut: Array<ReturnType<typeof shapePublicRestaurant>> = [];
    const dishOut: Array<ReturnType<typeof shapeMenuItem> & { restaurantName: string }> = [];
    const dishConflicts: Array<{ restaurantId: number; dishKey: string; keptId: number; droppedId: number }> = [];
    const seenRestaurants = new Set<string>();
    const seenDishes = new Map<string, number>();

    const categoryPolicy = country && !staffBrowse ? await getRestaurantCountry(country) : null;
    for (const row of rows) {
      if (!staffBrowse && !isBusinessCategoryEnabled(categoryPolicy, row.businessType)) continue;
      if (isQaIsoRestaurantName(row.name)) continue;
      const ridKey = restaurantCanonicalId(row);
      if (seenRestaurants.has(ridKey)) continue;

      const hours = await db.select().from(restaurantOpeningHoursTable).where(eq(restaurantOpeningHoursTable.restaurantId, row.id));
      const [delivery] = await db.select().from(restaurantDeliverySettingsTable).where(eq(restaurantDeliverySettingsTable.restaurantId, row.id)).limit(1);
      const availabilityStatus = getRestaurantAvailabilityStatus(hours, row.timezone, new Date(), {
        vacationMode: row.vacationMode,
        temporarilyClosed: row.temporarilyClosed,
      });
      const openNow = availabilityStatus === "open" || availabilityStatus === "closing_soon";
      if (openNowOnly && !openNow) continue;
      if (fulfillment === "pickup" && delivery && delivery.fulfillment === "delivery") continue;
      if (fulfillment === "delivery" && delivery && delivery.fulfillment === "pickup") continue;

      let distanceKm: number | null = null;
      if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && row.latitude != null && row.longitude != null) {
        const R = 6371;
        const dLat = ((row.latitude - lat) * Math.PI) / 180;
        const dLng = ((row.longitude - lng) * Math.PI) / 180;
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos((lat * Math.PI) / 180) * Math.cos((row.latitude * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
        distanceKm = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
      }
      if (radiusKm != null && lat != null && lng != null && !staffBrowse) {
        if (distanceKm != null && distanceKm > radiusKm) continue;
      }

      const today = localYmd(row.timezone);
      await ensureTodayMenuFromAvailableDishes(row, today);
      const [menu] = await db.select().from(restaurantDailyMenusTable)
        .where(and(eq(restaurantDailyMenusTable.restaurantId, row.id), eq(restaurantDailyMenusTable.menuDate, today)))
        .limit(1);
      const items = menu
        ? await db.select().from(restaurantDailyMenuItemsTable)
          .where(and(
            eq(restaurantDailyMenuItemsTable.dailyMenuId, menu.id),
            eq(restaurantDailyMenuItemsTable.reviewStatus, "approved"),
          ))
          .orderBy(desc(restaurantDailyMenuItemsTable.id))
          .limit(24)
        : [];

      const restaurantCuisineHit = cuisine
        ? restaurantMatchesCuisineQuery({
            query: cuisine,
            cuisineTags: row.cuisineTags,
            name: row.name,
            description: row.description,
            dishes: [],
          })
        : true;
      const cuisineMatched = !cuisine || restaurantMatchesCuisineQuery({
        query: cuisine,
        cuisineTags: row.cuisineTags,
        name: row.name,
        description: row.description,
        dishes: items.map((item) => ({
          name: item.name,
          category: resolvePublicDishCategory(item.category, item.name, row.country),
        })),
      });
      if (!cuisineMatched) continue;

      seenRestaurants.add(ridKey);
      if (restaurantOut.length < restaurantLimit) {
        restaurantOut.push(shapePublicRestaurant(row, {
          openNow,
          availabilityStatus,
          delivery: delivery ?? null,
          hours,
          distanceKm,
        }));
      }

      if (!menu || dishOut.length >= dishLimit) continue;

      for (const item of items) {
        if (dishOut.length >= dishLimit) break;
        if (!publicMayViewRestaurantMenuItem(row, item)) continue;
        if (item.soldOut || item.paused) continue;
        const photos = item.photos ?? [];
        if (!Array.isArray(photos) || photos.length < 1) continue;
        const shaped = withRestaurantOpenDays(shapeMenuItem(item, row, today), hours);
        if (cuisine && !dishMatchesCuisineQuery(shaped, cuisine, restaurantCuisineHit)) continue;
        if (
          !shaped.orderableNow
          && shaped.availability !== "available_later_today"
          && !(shaped.availability === "reserve_tomorrow" && shaped.acceptsReservations)
        ) {
          continue;
        }
        const key = dishCanonicalId(shaped);
        const prior = seenDishes.get(key);
        if (prior != null) {
          dishConflicts.push({
            restaurantId: row.id,
            dishKey: key,
            keptId: prior,
            droppedId: shaped.id,
          });
          continue;
        }
        seenDishes.set(key, shaped.id);
        dishOut.push({ ...shaped, restaurantName: row.name });
      }
    }

    if (nearby && lat != null && lng != null) {
      restaurantOut.sort((a, b) => {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const dbv = b.distanceKm ?? Number.POSITIVE_INFINITY;
        return da - dbv;
      });
    }

    res.json({
      restaurants: uniqueByCanonicalId(restaurantOut, restaurantCanonicalId),
      dailyMenu: uniqueByCanonicalId(dishOut, dishCanonicalId),
      totalRestaurants: seenRestaurants.size,
      totalDishes: seenDishes.size,
      conflicts: dishConflicts.length ? dishConflicts.slice(0, 20) : undefined,
      freeLaunch: true,
    });
  } catch (err) {
    req.log?.error?.({ err }, "GET /restaurants/home-feed failed");
    res.status(500).json({
      error: "Unable to load restaurant home feed. Please try again.",
      code: "RESTAURANT_HOME_FEED_FAILED",
    });
  }
});

router.get("/restaurants", optionalAuth, requireRestaurantAccess, async (req, res): Promise<void> => {
  try {
    const q = String(req.query.q || "").trim();
    const cuisine = String(req.query.cuisine || "").trim();
    const fulfillment = String(req.query.fulfillment || "").trim();
    const businessTypeRaw = String(req.query.businessType || req.query.type || "").trim();
    const businessType = businessTypeRaw ? normalizeBusinessType(businessTypeRaw) : "";
    const openNowOnly = req.query.openNow === "1" || req.query.openNow === "true";
    const topRatedOnly = req.query.topRated === "1" || req.query.topRated === "true";
    const featuredOnly = req.query.featured === "1" || req.query.featured === "true";
    const includeMenuPreview = req.query.menuPreview === "1" || req.query.menuPreview === "true";
    const lat = req.query.lat != null ? Number(req.query.lat) : null;
    const lng = req.query.lng != null ? Number(req.query.lng) : null;
    const nearby = req.query.nearby === "1" || req.query.nearby === "true";
    const radiusKmRaw = req.query.radiusKm != null ? Number(req.query.radiusKm) : (nearby ? 25 : null);
    const radiusKm = radiusKmRaw != null && Number.isFinite(radiusKmRaw) ? Math.min(200, Math.max(1, radiusKmRaw)) : null;
    const sortBy = String(req.query.sortBy || ((nearby || (lat != null && lng != null)) ? "distance" : "rating"));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const adminView = ["1", "true", "yes"].includes(String(req.query.adminView || "").trim().toLowerCase());
    const skipDistance = ["1", "true", "yes"].includes(String(req.query.skipDistance || "").trim().toLowerCase());
    const includeAllStatuses = ["1", "true", "yes"].includes(
      String(req.query.includeAllStatuses || "").trim().toLowerCase(),
    );
    const enforceRadius = ["1", "true", "yes"].includes(
      String(req.query.enforceRadius || "").trim().toLowerCase(),
    );
    const previewAsCustomer = ["1", "true", "yes"].includes(
      String(req.query.previewAsCustomer || "").trim().toLowerCase(),
    );
    const statusFilterRaw = String(req.query.status || "").trim();

    // Country: authenticated profile wins over query (no spoof). Guests may select via query.
    // Staff may pass ?country= or allCountries=1 for ops preview.
    const queryCountry = String(req.query.country || "").trim();
    const profileCountry = String(req.user?.country || "").trim();
    const staff = isStaff(req.user);
    const staffBrowse = staff || hasRole(req.user, "moderator");
    // Customer Preview mode: Super Admin sees the public catalog rules (radius + published).
    const staffOps = staffBrowse && !previewAsCustomer;
    const bypassCustomerGeo = staffBypassesCustomerGeoFilters({
      staff: staffOps,
      adminView,
      skipDistance,
      includeAllStatuses,
      enforceRadius: enforceRadius || previewAsCustomer,
    });
    const forceAllCountries = staffOps && ["1", "true", "yes"].includes(
      String(req.query.allCountries || "").trim().toLowerCase(),
    );
    // Super Admin ops: optional country filter; never force profile-country isolation.
    // Customer Preview restores normal country isolation.
    const country = forceAllCountries
      ? ""
      : staffOps
        ? (queryCountry || "")
        : (profileCountry || queryCountry);
    // Guests without a country: return empty success (not a hard error) so the UI
    // can show "choose location" instead of a red failure banner.
    if (!country && !staffBrowse) {
      res.json({
        restaurants: [],
        total: 0,
        freeLaunch: true,
        code: "COUNTRY_REQUIRED",
        message: "Select a country or city to browse nearby businesses.",
        platformFees: { commission: 0, registrationFee: 0, monthlySubscription: 0 },
      });
      return;
    }
    if (queryCountry && profileCountry && !staffOps && !sameRestaurantCountryValue(queryCountry, profileCountry)) {
      res.status(403).json({ error: "Cannot browse restaurants outside your selected country" });
      return;
    }
    if (country && !staffOps) {
      const countryRow = await getRestaurantCountry(country);
      const gate = assertCountryAllowsPublicOps(countryRow);
      if (!gate.ok) {
        res.status(403).json({ error: gate.error, code: gate.code, countryPolicy: countryRow, restaurants: [] });
        return;
      }
    }

    const conds = [];
    // Customers / Preview: published/approved only.
    // Super Admin ops: all statuses by default (ignore client status=published default).
    // Pass status=<specific> or statusFilter via admin UI to narrow.
    if (staffOps) {
      const wantsSpecific =
        statusFilterRaw
        && !["published", "all", "*"].includes(statusFilterRaw.toLowerCase());
      const adminStatus = wantsSpecific
        ? parseRestaurantAdminStatusFilter(statusFilterRaw)
        : (includeAllStatuses || adminView || !statusFilterRaw || statusFilterRaw.toLowerCase() === "all"
          ? null
          // status=published alone from customer discover UI → still show ALL for staff ops
          : null);
      if (adminStatus) {
        conds.push(sql`lower(${restaurantsTable.status}) = ${adminStatus}`);
      }
    } else {
      conds.push(sql`lower(${restaurantsTable.status}) IN ('published', 'approved')`);
    }
    // QA-ISO seed fixtures never appear on Accueil / Découvrir (admin list keeps them).
    const allowQaIso = staffOps && /^qa(-iso)?$/i.test(q.trim());
    if (!allowQaIso) {
      conds.push(sql`trim(${restaurantsTable.name}) !~* '^QA-ISO-[0-9]+([[:space:]]|$)'`);
    }
    if (country) conds.push(restaurantCountryEqualsSql(restaurantsTable.country, country));
    if (businessType && businessType !== "all") {
      conds.push(sql`lower(replace(${restaurantsTable.businessType}, '-', '_')) = ${businessType}`);
    }
    if (q) {
      conds.push(or(
        ilike(restaurantsTable.name, `%${q}%`),
        ilike(restaurantsTable.description, `%${q}%`),
        ilike(restaurantsTable.city, `%${q}%`),
        sql`EXISTS (
          SELECT 1 FROM unnest(${restaurantsTable.cuisineTags}) AS tag
          WHERE tag ILIKE ${`%${q}%`}
        )`,
        sql`EXISTS (
          SELECT 1 FROM restaurant_daily_menu_items dmi
          WHERE dmi.restaurant_id = ${restaurantsTable.id}
            AND dmi.review_status = 'approved'
            AND dmi.name ILIKE ${`%${q}%`}
        )`,
      )!);
    }
    if (cuisine) {
      const cuisineMatch = cuisineBrowseSql(cuisine);
      if (cuisineMatch) conds.push(cuisineMatch);
    }
    if (topRatedOnly || featuredOnly) conds.push(sql`${restaurantsTable.avgRating} >= 4.5`);

    const rows = await db
      .select()
      .from(restaurantsTable)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(restaurantsTable.avgRating), desc(restaurantsTable.publishedAt))
      .limit(Math.min(200, limit + offset + 40))
      .offset(0);

    const out = [];
    const categoryPolicy = country && !staffOps ? await getRestaurantCountry(country) : null;
    for (const row of rows) {
      try {
        if (!staffOps && !isBusinessCategoryEnabled(categoryPolicy, row.businessType)) continue;
        if (!allowQaIso && isQaIsoRestaurantName(row.name)) continue;
        const hours = await db.select().from(restaurantOpeningHoursTable).where(eq(restaurantOpeningHoursTable.restaurantId, row.id));
        const [delivery] = await db.select().from(restaurantDeliverySettingsTable).where(eq(restaurantDeliverySettingsTable.restaurantId, row.id)).limit(1);
        const availabilityStatus = getRestaurantAvailabilityStatus(hours, row.timezone, new Date(), {
          vacationMode: row.vacationMode,
          temporarilyClosed: row.temporarilyClosed,
        });
        const openNow = availabilityStatus === "open" || availabilityStatus === "closing_soon";
        if (openNowOnly && !openNow) continue;
        if (fulfillment === "pickup" && delivery && delivery.fulfillment === "delivery") continue;
        if (fulfillment === "delivery" && delivery && delivery.fulfillment === "pickup") continue;

        let distanceKm: number | null = null;
        if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && row.latitude != null && row.longitude != null) {
          const R = 6371;
          const dLat = ((row.latitude - lat) * Math.PI) / 180;
          const dLng = ((row.longitude - lng) * Math.PI) / 180;
          const a =
            Math.sin(dLat / 2) ** 2 +
            Math.cos((lat * Math.PI) / 180) * Math.cos((row.latitude * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
          distanceKm = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
        }
        // Super Admin ops never inherit the customer 40 km / nearby radius filter.
        // Missing GPS must remain visible to staff. Customers keep radius isolation.
        if (!bypassCustomerGeo && radiusKm != null && lat != null && lng != null) {
          // Nearby filter: keep businesses without coords after geo-capable ones, but never invent distance.
          if (distanceKm != null && distanceKm > radiusKm) continue;
        }

        let menuPreview: Array<ReturnType<typeof shapeMenuItem>> | undefined;
        if (includeMenuPreview) {
          const today = localYmd(row.timezone);
          const [menu] = await db.select().from(restaurantDailyMenusTable)
            .where(and(eq(restaurantDailyMenusTable.restaurantId, row.id), eq(restaurantDailyMenusTable.menuDate, today)))
            .limit(1);
          if (menu) {
            const items = await db.select().from(restaurantDailyMenuItemsTable)
              .where(and(
                eq(restaurantDailyMenuItemsTable.dailyMenuId, menu.id),
                eq(restaurantDailyMenuItemsTable.reviewStatus, "approved"),
              ))
              .limit(12);
            const shapedPreview = items
              .filter((i) => publicMayViewRestaurantMenuItem(row, i))
              .map((i) => shapeMenuItem(i, row, today));
            // Collapse duplicate publications of the same template/name for one restaurant.
            menuPreview = uniqueByCanonicalId(shapedPreview, dishCanonicalId).slice(0, 4);
          } else {
            menuPreview = [];
          }
        }

        out.push(shapePublicRestaurant(row, {
          openNow,
          availabilityStatus,
          delivery: delivery ?? null,
          hours,
          menuPreview,
          distanceKm,
        }));
      } catch (rowErr) {
        // Skip a corrupt/partial row — do not fail the whole discover response.
        req.log?.warn?.({ err: rowErr, restaurantId: row.id }, "GET /restaurants skipped restaurant row");
      }
    }

    // Canonical restaurant identity — never return the same id twice (join/pagination overlap).
    const uniqueOut = uniqueByCanonicalId(out, restaurantCanonicalId);

    if (sortBy === "distance" && lat != null && lng != null) {
      uniqueOut.sort((a, b) => {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const dbv = b.distanceKm ?? Number.POSITIVE_INFINITY;
        return da - dbv;
      });
    } else if (sortBy === "name") {
      uniqueOut.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }

    // Successful query with zero eligible restaurants → 200 + empty array (never mask a DB failure).
    res.json({
      restaurants: uniqueOut.slice(offset, offset + limit),
      total: uniqueOut.length,
      freeLaunch: true,
      platformFees: { commission: 0, registrationFee: 0, monthlySubscription: 0 },
    });
  } catch (err) {
    req.log?.error?.({ err }, "GET /restaurants failed");
    const msg = err instanceof Error ? err.message : String(err);
    const missingRelation = /relation .* does not exist|undefined_table/i.test(msg);
    // Never expose SQL / stack traces to customers.
    res.status(500).json({
      error: "Unable to load nearby businesses. Please try again.",
      code: missingRelation ? "RESTAURANT_SCHEMA_MISSING" : "RESTAURANT_DISCOVER_FAILED",
      hint: missingRelation
        ? "Restaurant schema is not ready — run startup migrations (restaurants.create) before serving traffic."
        : undefined,
    });
  }
});

router.get("/restaurants/mine", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(restaurantsTable).where(eq(restaurantsTable.ownerId, req.userId!)).orderBy(desc(restaurantsTable.updatedAt));
  res.json({
    restaurants: rows.map((r: typeof restaurantsTable.$inferSelect) => ({
      ...shapePublicRestaurant(r),
      privateResidentialAddress: r.privateResidentialAddress,
    })),
  });
});

router.get("/restaurants/me/orders", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const orders = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.customerId, req.userId!))
    .orderBy(desc(restaurantOrdersTable.createdAt))
    .limit(100);
  res.json({ orders: orders.map((order) => shapeRestaurantOrderForViewer(order, "customer")) });
});

router.patch("/restaurants/me/orders/:orderId", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const orderId = Number(req.params.orderId);
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, order.restaurantId)).limit(1);
  const isOwner = Number(restaurant?.ownerId) === Number(req.userId);
  const isCustomer = Number(order.customerId) === Number(req.userId);
  if (!isOwner && !isCustomer && !isStaff(req.user)) { res.status(403).json({ error: "Forbidden" }); return; }

  const status = normalizeRestaurantOrderStatus(String(req.body?.status || ""));
  if (req.body?.assignFlexaDriver || req.body?.driverId) {
    res.status(400).json({ error: "Flexa Driver cannot transport Flexa Restaurant food orders", policy: RESTAURANT_DRIVER_POLICY });
    return;
  }
  // Idempotent status PATCH — skip history + notify when nothing changed.
  if (status && status === normalizeRestaurantOrderStatus(order.status)) {
    res.json({ order, deduped: true });
    return;
  }
  const ownerStatuses = [
    "confirmed", "rejected", "preparing",
    "ready_for_pickup", "out_for_delivery", "delivered", "completed", "refund_pending",
  ];
  const customerStatuses = ["canceled", "cancelled"];
  if (isOwner && !ownerStatuses.includes(status) && !isStaff(req.user)) {
    res.status(400).json({ error: "Invalid status" }); return;
  }
  if (isCustomer && !isOwner && !customerStatuses.includes(status)) {
    res.status(400).json({ error: "Customers may only cancel when permitted" }); return;
  }
  if (status === "out_for_delivery" && order.fulfillment === "pickup" && order.deliveryMethod !== "merchant") {
    res.status(400).json({ error: "Pickup orders cannot be marked out for delivery" });
    return;
  }
  if (!isStaff(req.user) && !canTransitionRestaurantOrder(order.status, status)) {
    res.status(409).json({ error: `Invalid status transition ${order.status} → ${status}` }); return;
  }
  // Delivery completion requires PIN confirmation (prevents unauthorized complete).
  if (
    (status === "delivered" || status === "completed")
    && (order.fulfillment === "delivery" || order.deliveryMethod === "merchant" || order.deliveryMethod === "flexa")
    && !order.pinConfirmedAt
    && !isStaff(req.user)
  ) {
    res.status(409).json({
      error: "PIN_REQUIRED",
      message: "Enter the customer confirmation PIN to complete delivery.",
    });
    return;
  }

  const [updated] = await db.update(restaurantOrdersTable).set({
    status,
    usesFlexaDrivers: false,
    rejectionReason: status === "rejected" ? String(req.body?.rejectionReason || "") : order.rejectionReason,
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, orderId)).returning();
  if (status === "canceled" || status === "cancelled" || status === "rejected") {
    await releaseRestaurantOrderStock(orderId);
    if (order.paymentStatus === "paid" || order.paymentStatus === "partially_refunded") {
      const refund = await refundRestaurantOrder(orderId, req.userId!, status === "rejected" ? "Order rejected" : "Order canceled");
      if (!refund.ok) {
        res.status(502).json({ error: refund.error || "Refund failed", order: updated });
        return;
      }
      const [refunded] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
      res.json({ order: shapeRestaurantOrderForViewer(refunded ?? updated, isCustomer && !isOwner ? "customer" : "owner") });
      return;
    }
  }
  await appendOrderStatusHistory({
    orderId,
    fromStatus: order.status,
    toStatus: status,
    actorId: req.userId!,
    note: status === "rejected" ? String(req.body?.rejectionReason || "") : "",
  });
  // Notify the other party once on every status change.
  const notifyUserId = isOwner ? order.customerId : restaurant?.ownerId;
  if (notifyUserId) {
    await notify(notifyUserId, {
      restaurantId: order.restaurantId,
      type: "order_status",
      title: `Order #${orderId} → ${status}`,
      body: `Status updated to ${status}. ${RESTAURANT_FULFILLMENT_DISCLAIMER}`,
      href: isOwner ? "/restaurant/my-orders" : "/restaurant/owner/orders",
    });
  }
  res.json({
    order: shapeRestaurantOrderForViewer(updated, isCustomer && !isOwner ? "customer" : isStaff(req.user) ? "staff" : "owner"),
  });
});

router.get("/restaurants/orders/:orderId/status-history", requireAuth, async (req, res): Promise<void> => {
  const orderId = Number(req.params.orderId);
  if (!Number.isFinite(orderId)) { res.status(400).json({ error: "Invalid order id" }); return; }
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Order not found" }); return; }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, order.restaurantId)).limit(1);
  const isOwner = Number(restaurant?.ownerId) === Number(req.userId);
  const isCustomer = Number(order.customerId) === Number(req.userId);
  if (!isOwner && !isCustomer && !isStaff(req.user)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  try {
    const { rows } = await db.execute(sql`
      SELECT id, order_id, from_status, to_status, actor_id, note, created_at
      FROM restaurant_order_status_history
      WHERE order_id = ${orderId}
      ORDER BY created_at ASC, id ASC
      LIMIT 100
    `);
    res.json({
      orderId,
      history: (rows as any[]).map((r) => ({
        id: Number(r.id),
        orderId: Number(r.order_id),
        fromStatus: r.from_status ?? null,
        toStatus: r.to_status,
        actorId: r.actor_id != null ? Number(r.actor_id) : null,
        note: r.note || "",
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    console.warn("restaurant order status history read failed", err);
    res.json({ orderId, history: [] });
  }
});

router.get("/restaurants/me/reservations", requireAuth, async (req, res): Promise<void> => {
  const rows = await db.select().from(restaurantReservationsTable)
    .where(eq(restaurantReservationsTable.customerId, req.userId!))
    .orderBy(desc(restaurantReservationsTable.createdAt))
    .limit(100);
  res.json({ reservations: rows });
});

router.patch("/restaurants/me/reservations/:reservationId", requireAuth, async (req, res): Promise<void> => {
  const reservationId = Number(req.params.reservationId);
  const [row] = await db.select().from(restaurantReservationsTable).where(eq(restaurantReservationsTable.id, reservationId)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, row.restaurantId)).limit(1);
  const isOwner = Number(restaurant?.ownerId) === Number(req.userId);
  const isCustomer = Number(row.customerId) === Number(req.userId);
  if (!isOwner && !isCustomer && !isStaff(req.user)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  const status = req.body?.status === "canceled" ? "cancelled" : String(req.body?.status || "");
  if ((isOwner || isStaff(req.user)) && status === "confirmed" && !["paid", "not_required"].includes(String(row.paymentStatus || "not_required"))) {
    res.status(409).json({ error: "Reservation payment is not complete", code: "RESERVATION_UNPAID" });
    return;
  }
  const cancellation = status === "cancelled" || status === "rejected";
  const replay = cancellation && row.status === status && ["paid", "partially_refunded", "refund_pending", "processing"].includes(row.paymentStatus) && (status !== "rejected" || isOwner || isStaff(req.user));
  if (!replay && !canMoveReservation(row.status, status, isOwner || isStaff(req.user))) {
    res.status(409).json({ error: "Invalid reservation transition", code: "RESERVATION_STATE_CONFLICT" });
    return;
  }
  // Claim the cancellation and persist the refund obligation in the same write.
  // Compare payment status too, so a simultaneous Stripe webhook cannot be lost.
  const [updated] = replay ? [row] : await db.update(restaurantReservationsTable).set({
    status,
    ...(cancellation && !["not_required", "refunded", "canceled"].includes(row.paymentStatus)
      ? { paymentStatus: row.stripePaymentIntentId || ["paid", "partially_refunded", "refund_pending", "processing"].includes(row.paymentStatus) ? "refund_pending" : "canceled" } : {}),
    updatedAt: new Date(),
  }).where(and(
    eq(restaurantReservationsTable.id, reservationId),
    eq(restaurantReservationsTable.status, row.status),
    eq(restaurantReservationsTable.paymentStatus, row.paymentStatus),
  )).returning();
  if (!updated) { res.status(409).json({ error: "Reservation already updated" }); return; }
  if (!replay) {
    const notifyUser = isOwner || isStaff(req.user) ? row.customerId : restaurant?.ownerId;
    if (notifyUser) await notify(notifyUser, {
      restaurantId: row.restaurantId,
      type: "reservation_status",
      title: `Reservation #${reservationId} → ${status}`,
      body: `${row.dishName} on ${row.reservationDate}`,
    });
  }
  if (cancellation) {
    try {
      await refundCancelledRestaurantReservation(reservationId);
    } catch (err) {
      req.log?.error?.({ err, reservationId }, "Reservation refund will be retried");
    }
    const [fresh] = await db.select().from(restaurantReservationsTable)
      .where(eq(restaurantReservationsTable.id, reservationId)).limit(1);
    res.json({ reservation: fresh ?? updated });
    return;
  }
  res.json({ reservation: updated });
});

router.get("/restaurants/me/notifications", requireAuth, async (req, res) => {
  const rows = await db.select().from(restaurantNotificationsTable)
    .where(eq(restaurantNotificationsTable.userId, req.userId!))
    .orderBy(desc(restaurantNotificationsTable.createdAt))
    .limit(50);
  res.json({ notifications: rows });
});


function sameRestaurantCountry(left: string, right: string): boolean {
  const a = normalizeRestaurantCountryCode(left);
  const b = normalizeRestaurantCountryCode(right);
  if (a && b && a === b) return true;
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

router.get("/restaurants/:id", optionalAuth, requireRestaurantAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [row] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Restaurant not found" }); return; }
  // Compare as numbers — JWT userId and DB ownerId types can differ (string vs number).
  const isOwner = Number(req.userId) === Number(row.ownerId);
  if (!RESTAURANT_PUBLIC_LISTING_STATUSES.has(row.status) && !isOwner && !isStaff(req.user)) {
    res.status(404).json({ error: "Restaurant not found" }); return;
  }
  if (!isOwner && !isStaff(req.user)) {
    const profileCountry = String(req.user?.country || "").trim();
    const queryCountry = String(req.query.country || "").trim();
    const effective = profileCountry || queryCountry;
    if (!effective) {
      res.status(400).json({
        code: "COUNTRY_REQUIRED",
        error: req.userId
          ? "Your account country is required to view this restaurant."
          : "Select a marketplace country.",
      });
      return;
    }
    if (profileCountry && queryCountry && !sameRestaurantCountry(profileCountry, queryCountry)) {
      res.status(403).json({ error: "Cannot browse restaurants outside your selected country" });
      return;
    }
    if (row.country && !sameRestaurantCountry(String(row.country), effective)) {
      res.status(404).json({ error: "Restaurant not found" });
      return;
    }
    const countryRow = await getRestaurantCountry(row.country);
    const gate = assertCountryAllowsPublicOps(countryRow, { businessType: row.businessType });
    if (!gate.ok) {
      res.status(403).json({ error: gate.error, code: gate.code });
      return;
    }
  }
  await db.update(restaurantsTable).set({ profileViews: sql`${restaurantsTable.profileViews} + 1` }).where(eq(restaurantsTable.id, id));
  const hours = await db.select().from(restaurantOpeningHoursTable).where(eq(restaurantOpeningHoursTable.restaurantId, id));
  const [delivery] = await db.select().from(restaurantDeliverySettingsTable).where(eq(restaurantDeliverySettingsTable.restaurantId, id)).limit(1);
  const availabilityStatus = getRestaurantAvailabilityStatus(hours, row.timezone, new Date(), {
    vacationMode: row.vacationMode,
    temporarilyClosed: row.temporarilyClosed,
  });
  const openNow = availabilityStatus === "open" || availabilityStatus === "closing_soon";
  const payload: Record<string, unknown> = shapePublicRestaurant(row, {
    openNow,
    availabilityStatus,
    delivery: delivery ?? null,
    hours,
  });
  if (isOwner || isStaff(req.user)) {
    payload.privateResidentialAddress = row.privateResidentialAddress;
    payload.streetAddress = row.streetAddress;
    payload.identity = publicIdentityStatus(await latestIdentityForRestaurant(id));
  }
  res.json({ restaurant: payload });
});

async function ensureRestaurantChatCard(
  conversationId: number,
  restaurant: typeof restaurantsTable.$inferSelect,
  senderId: number,
): Promise<{ cardInserted: boolean; preview: string | null }> {
  const card = buildRestaurantCardPayload({
    restaurantId: restaurant.id,
    title: restaurant.name,
    image: restaurant.logoUrl || restaurant.coverUrl || null,
    price: 0,
    currency: defaultCurrencyForCountry(restaurant.country),
    restaurantName: restaurant.name,
    city: restaurant.city,
  });
  const cardContent = serializeRestaurantCard(card);
  const preview = restaurantCardPreview(card);
  const clientMessageId = restaurantCardClientMessageId(restaurant.id);

  const [existingCard] = await db
    .select({ id: messagesTable.id })
    .from(messagesTable)
    .where(
      and(
        eq(messagesTable.conversationId, conversationId),
        eq(messagesTable.isDeleted, false),
        sql`(
          ${messagesTable.clientMessageId} = ${clientMessageId}
          OR (
            ${messagesTable.messageType} = ${RESTAURANT_CARD_MESSAGE_TYPE}
            AND ${messagesTable.content} ILIKE ${`%"restaurantId":${restaurant.id}%`}
          )
        )`,
      ),
    )
    .limit(1);

  if (existingCard) {
    return { cardInserted: false, preview: null };
  }

  await db.insert(messagesTable).values({
    conversationId,
    senderId,
    content: cardContent,
    messageType: RESTAURANT_CARD_MESSAGE_TYPE,
    imageUrl: card.image,
    clientMessageId,
    isRead: false,
  } as any);

  await db
    .update(conversationsTable)
    .set({ lastMessage: preview, lastMessageAt: new Date() })
    .where(eq(conversationsTable.id, conversationId));

  return { cardInserted: true, preview };
}

/** Start (or resume) a Flexa Market chat with the restaurant owner — listingId stays null. */
router.post("/restaurants/:id/conversations", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!restaurant) { res.status(404).json({ error: "Restaurant not found" }); return; }
  const isOwner = Number(req.userId) === Number(restaurant.ownerId);
  if (!RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status) && !isOwner && !isStaff(req.user)) {
    res.status(404).json({ error: "Restaurant not found" }); return;
  }
  if (!isBusinessCategoryEnabled(await getRestaurantCountry(restaurant.country), restaurant.businessType)) {
    res.status(403).json({ code: "CATEGORY_DISABLED", error: "Restaurant unavailable in this marketplace." }); return;
  }
  const sellerId = restaurant.ownerId;
  if (Number(req.userId) === Number(sellerId)) {
    res.status(400).json({ error: "Cannot message your own business", code: "SELF_INTERACTION_NOT_ALLOWED" }); return;
  }
  const [existing] = await db.select().from(conversationsTable).where(and(
    eq(conversationsTable.restaurantId, id),
    eq(conversationsTable.buyerId, req.userId!),
    eq(conversationsTable.sellerId, sellerId),
  )).limit(1);
  const [otherUser] = await db.select().from(usersTable).where(eq(usersTable.id, sellerId)).limit(1);
  const preview = {
    listingTitle: restaurant.name,
    listingImage: restaurant.logoUrl || restaurant.coverUrl || null,
    listingPrice: 0,
    listingIsVideoOnly: false,
    restaurantId: restaurant.id,
    conversationType: "restaurant" as const,
  };
  if (existing) {
    const seeded = await ensureRestaurantChatCard(existing.id, restaurant, req.userId!);
    res.json({
      id: existing.id,
      listingId: existing.listingId,
      ...preview,
      restaurantId: existing.restaurantId ?? id,
      otherUserId: sellerId,
      otherUserName: publicDisplayName(otherUser?.name, ""),
      otherUserAvatar: otherUser?.avatar ?? null,
      lastMessage: seeded.cardInserted ? seeded.preview : (existing.lastMessage ?? null),
      lastMessageAt: seeded.cardInserted ? new Date().toISOString() : (existing.lastMessageAt?.toISOString() ?? null),
      unreadCount: 0,
      cardInserted: seeded.cardInserted,
    });
    return;
  }
  const [conv] = await db.insert(conversationsTable).values({
    listingId: null,
    restaurantId: id,
    buyerId: req.userId!,
    sellerId,
    conversationType: "restaurant",
  }).returning();
  const seeded = await ensureRestaurantChatCard(conv.id, restaurant, req.userId!);
  res.status(201).json({
    id: conv.id,
    listingId: null,
    ...preview,
    restaurantId: id,
    otherUserId: sellerId,
    otherUserName: publicDisplayName(otherUser?.name, ""),
    otherUserAvatar: otherUser?.avatar ?? null,
    lastMessage: seeded.preview,
    lastMessageAt: seeded.cardInserted ? new Date().toISOString() : null,
    unreadCount: 0,
    cardInserted: seeded.cardInserted,
  });
});

router.get("/restaurants/:id/daily-menu", optionalAuth, requireRestaurantAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!restaurant) {
    res.status(404).json({ error: "Restaurant not found" }); return;
  }
  const isOwner = Number(req.userId) === Number(restaurant.ownerId);
  const publiclyListed = RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status);
  if (!publiclyListed && !isOwner && !isStaff(req.user)) {
    res.status(404).json({ error: "Restaurant not found" }); return;
  }
  if (!isOwner && !isStaff(req.user)) {
    const profileCountry = String(req.user?.country || "").trim();
    const queryCountry = String(req.query.country || "").trim();
    const effective = profileCountry || queryCountry;
    if (!effective) {
      res.status(400).json({
        code: "COUNTRY_REQUIRED",
        error: req.userId
          ? "Your account country is required to view this restaurant."
          : "Select a marketplace country.",
      });
      return;
    }
    if (profileCountry && queryCountry && !sameRestaurantCountry(profileCountry, queryCountry)) {
      res.status(403).json({ error: "Cannot browse restaurants outside your selected country" });
      return;
    }
    if (restaurant.country && !sameRestaurantCountry(String(restaurant.country), effective)) {
      res.status(404).json({ error: "Restaurant not found" });
      return;
    }
    const countryRow = await getRestaurantCountry(restaurant.country);
    const gate = assertCountryAllowsPublicOps(countryRow, { businessType: restaurant.businessType });
    if (!gate.ok) {
      res.status(403).json({ error: gate.error, code: gate.code });
      return;
    }
  }
  const date = String(req.query.date || localYmd(restaurant.timezone));
  if (publiclyListed) {
    await ensureTodayMenuFromAvailableDishes(restaurant, date);
  }
  const [menu] = await db.select().from(restaurantDailyMenusTable)
    .where(and(eq(restaurantDailyMenusTable.restaurantId, id), eq(restaurantDailyMenusTable.menuDate, date)))
    .limit(1);
  if (!menu) { res.json({ menuDate: date, items: [] }); return; }
  const items = await db.select().from(restaurantDailyMenuItemsTable)
    .where(eq(restaurantDailyMenuItemsTable.dailyMenuId, menu.id));
  const hours = await db.select().from(restaurantOpeningHoursTable)
    .where(eq(restaurantOpeningHoursTable.restaurantId, id));
  const shaped = uniqueByCanonicalId(
    items
      .filter((i: typeof restaurantDailyMenuItemsTable.$inferSelect) => {
        if (isOwner || isStaff(req.user)) return true;
        if (!publicMayViewRestaurantMenuItem(restaurant, i)) return false;
        const photos = i.photos ?? [];
        if (!Array.isArray(photos) || photos.length < 1 || i.soldOut) return false;
        const shapedItem = shapeMenuItem(i, restaurant, date);
        // Currently-available browse hides paused / finished windows; reservation-capable
        // dishes remain visible when they can still be reserved for another slot.
        if (shapedItem.orderableNow) return true;
        if (shapedItem.availability === "available_later_today") return true;
        if (shapedItem.availability === "reserve_tomorrow" && shapedItem.acceptsReservations) return true;
        return false;
      })
      .map((i: typeof restaurantDailyMenuItemsTable.$inferSelect) =>
        withRestaurantOpenDays(shapeMenuItem(i, restaurant, date), hours),
      ),
    dishCanonicalId,
  );
  res.json({
    menuDate: date,
    title: menu.title,
    items: shaped,
    serverTime: new Date().toISOString(),
    restaurantTimezone: restaurant.timezone,
  });
});

router.get("/restaurants/:id/menu-items/:itemId", optionalAuth, requireRestaurantAccess, async (req, res): Promise<void> => {
  const loaded = await loadVisibleMenuItem(req, res, Number(req.params.id), Number(req.params.itemId));
  if (!loaded) return;
  const likes = await dishLikeState(dishLikeKey(loaded.item), req.userId);
  res.json({
    item: loaded.item,
    menuDate: loaded.menuDate,
    restaurant: {
      id: loaded.restaurant.id,
      name: loaded.restaurant.name,
      ownerId: loaded.restaurant.ownerId,
      status: loaded.restaurant.status,
      temporarilyClosed: loaded.restaurant.temporarilyClosed,
      openNow: undefined,
      currency: loaded.item.currency,
      acceptsReservations: loaded.restaurant.acceptsReservations,
    },
    likeCount: likes.likeCount,
    liked: likes.liked,
  });
});

router.post("/restaurants/:id/menu-items/:itemId/like", requireAuth, requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const loaded = await loadVisibleMenuItem(req, res, Number(req.params.id), Number(req.params.itemId));
  if (!loaded) return;
  const dishKey = dishLikeKey(loaded.item);
  const [existing] = await db.select().from(restaurantDishLikesTable)
    .where(and(eq(restaurantDishLikesTable.userId, req.userId!), eq(restaurantDishLikesTable.dishKey, dishKey)))
    .limit(1);
  if (existing) {
    await db.delete(restaurantDishLikesTable).where(eq(restaurantDishLikesTable.id, existing.id));
  } else {
    try {
      await db.insert(restaurantDishLikesTable).values({
        userId: req.userId!,
        restaurantId: loaded.restaurant.id,
        dishKey,
        dishModelId: loaded.item.dishModelId,
        dailyMenuItemId: loaded.item.id,
      });
    } catch {
      // Unique race: another request already liked this dish.
    }
  }
  const likes = await dishLikeState(dishKey, req.userId);
  res.json(likes);
});

/* ─── Create / update restaurant ─────────────────────────────────────────── */

const ALLOWED_BUSINESS_TYPES = new Set([
  "traditional",
  "home_kitchen",
  "food_truck",
  "bakery",
  "catering",
]);

router.post("/restaurants", requireRestaurantAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const name = String(body.name || "").trim().slice(0, 120);
  const country = canonicalizeMarketplaceCountry(body.country) || "";
  const city = String(body.city || "").trim();
  const region = body.region != null ? String(body.region).trim() : "";
  const streetAddress = String(body.streetAddress || "").trim();
  const phone = body.phone != null ? String(body.phone).trim().slice(0, 40) : "";
  const description = String(body.description || "").trim().slice(0, 4000);
  const cuisineTags = Array.isArray(body.cuisineTags)
    ? canonicalizeCuisineTags(body.cuisineTags.map(String).map((s: string) => s.trim()).filter(Boolean))
    : [];
  const businessType = normalizeBusinessType(String(body.businessType || "traditional"));
  if (name.length < 2 || !country || !city) {
    res.status(400).json({ error: "Name, country, and city are required" }); return;
  }
  if (!ALLOWED_BUSINESS_TYPES.has(businessType)) {
    res.status(400).json({
      error: "Invalid business category",
      code: "INVALID_BUSINESS_TYPE",
      allowed: [...ALLOWED_BUSINESS_TYPES],
    });
    return;
  }
  if (!region || !streetAddress || !phone || !description || cuisineTags.length === 0) {
    res.status(400).json({
      error: "Region, address, phone, description, and cuisine are required",
      code: "INCOMPLETE_BUSINESS_INFO",
    });
    return;
  }
  if (!isValidBusinessPhone(phone)) {
    res.status(400).json({ error: "Invalid business phone number", code: "INVALID_PHONE" }); return;
  }
  const whatsappRaw = body.whatsapp != null ? String(body.whatsapp).trim() : "";
  if (whatsappRaw && !isValidBusinessPhone(whatsappRaw)) {
    res.status(400).json({ error: "Invalid WhatsApp number", code: "INVALID_WHATSAPP" }); return;
  }
  const contactEmailRaw = body.contactEmail != null ? String(body.contactEmail).trim().slice(0, 160) : "";
  if (contactEmailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmailRaw)) {
    res.status(400).json({ error: "Invalid business email", code: "INVALID_EMAIL" }); return;
  }
  const countryRow = await getRestaurantCountry(country);
  const code = normalizeRestaurantCountryCode(country);
  if (isHomeKitchenType(businessType) && (!isHomeKitchenMarketAllowed(country)
      || !isHomeKitchenMarketAllowed(req.user?.country)
      || !isBusinessCategoryEnabled(countryRow, businessType))) {
    res.status(403).json({ code: "CATEGORY_DISABLED", error: "Home Kitchen is unavailable in this marketplace." }); return;
  }
  // United States and Canada remain blocked until a separately reviewed compliance release.
  if (code === "US" || code === "CA") {
    if (!isCountryPubliclyActive(countryRow)) {
      res.status(403).json({
        error: `Flexa Restaurant is disabled in ${countryRow.countryName}.`,
        code: "COUNTRY_DISABLED",
        countryPolicy: countryRow,
      });
      return;
    }
  }
  // Draft registration is allowed in under_review jurisdictions for authorized preview/staff.
  // Public publish still requires approved + enabled. US/CA remain hard-blocked above.
  if (!isStaff(req.user)) {
    if (countryRow.status === "suspended" || countryRow.status === "not_reviewed") {
      res.status(403).json({
        error: `Flexa Restaurant is not available in ${countryRow.countryName}.`,
        code: countryRow.status === "not_reviewed" ? "COUNTRY_NOT_REVIEWED" : "COUNTRY_DISABLED",
        countryPolicy: countryRow,
      });
      return;
    }
    if (isCountryPubliclyActive(countryRow)) {
      const gate = assertCountryAllowsPublicOps(countryRow, { businessType });
      if (!gate.ok) {
        res.status(403).json({ error: gate.error, code: gate.code, countryPolicy: countryRow });
        return;
      }
    }
    // under_review / restricted: allow draft creation so owners can submit for admin review.
  } else if (countryRow.status === "not_reviewed" && !isCountryPubliclyActive(countryRow)) {
    // Super Admin must open a regulatory review record before seeding test businesses.
    res.status(403).json({
      error: `No regulatory review record for ${countryRow.countryName}. Configure Country Availability first.`,
      code: "COUNTRY_NOT_REVIEWED",
      countryPolicy: countryRow,
    });
    return;
  }
  const homeKitchen = isHomeKitchenType(businessType);
  const permitsNoteParts = [
    body.permitsNote ? String(body.permitsNote) : "",
    contactEmailRaw ? `contactEmail:${contactEmailRaw}` : "",
  ].filter(Boolean);
  const [created] = await db.insert(restaurantsTable).values({
    ownerId: req.userId!,
    businessType,
    name,
    description,
    logoUrl: sanitizeRestaurantMediaUrl(body.logoUrl),
    coverUrl: sanitizeRestaurantMediaUrl(body.coverUrl),
    galleryPhotos: sanitizeRestaurantMediaUrls(body.galleryPhotos, 20),
    cuisineTags,
    phone: normalizeDialablePhone(phone).slice(0, 40) || null,
    whatsapp: whatsappRaw ? normalizeDialablePhone(whatsappRaw).slice(0, 40) : null,
    country,
    region: region || null,
    city,
    streetAddress,
    postalCode: body.postalCode ? String(body.postalCode) : null,
    latitude: body.latitude != null ? Number(body.latitude) : null,
    longitude: body.longitude != null ? Number(body.longitude) : null,
    timezone: String(body.timezone || "America/Port-au-Prince"),
    privateResidentialAddress: body.privateResidentialAddress
      ? String(body.privateResidentialAddress)
      : (homeKitchen ? streetAddress : null),
    publicPickupAddress: body.publicPickupAddress ? String(body.publicPickupAddress) : null,
    // Home kitchens never publish residential street addresses.
    showPublicAddress: homeKitchen ? false : body.showPublicAddress !== false,
    permitsNote: permitsNoteParts.length ? permitsNoteParts.join("\n") : null,
    status: "draft",
  }).returning();

  const defaultHours = Array.from({ length: 7 }, (_, weekday) => ({
    restaurantId: created.id,
    weekday,
    isClosed: weekday === 0,
    openTime: "08:00",
    closeTime: "20:00",
    overnight: false,
  }));
  await db.insert(restaurantOpeningHoursTable).values(defaultHours);
  await db.insert(restaurantDeliverySettingsTable).values({
    restaurantId: created.id,
    fulfillment: String(body.fulfillment || "pickup"),
    ownerManagedDelivery: true,
  });

  // Reuse any prior verified identity (Market KYC / seller / other modules)
  const prior = await userHasVerifiedIdentity(req.userId!);
  if (prior.ok) {
    await db.update(restaurantsTable).set({ identityStatus: "verified" }).where(eq(restaurantsTable.id, created.id));
  }

  res.status(201).json({ restaurant: shapePublicRestaurant(created) });
});

router.patch("/restaurants/:id", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const existing = await loadOwnerRestaurant(req.userId!, id);
  if (!existing && !isStaff(req.user)) { res.status(404).json({ error: "Not found" }); return; }
  const row = existing ?? (await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1))[0];
  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const body = req.body ?? {};
  const patch: Partial<typeof restaurantsTable.$inferInsert> = { updatedAt: new Date() };
  for (const key of [
    "name", "description", "logoUrl", "coverUrl", "region", "city",
    "streetAddress", "postalCode", "timezone", "privateResidentialAddress", "publicPickupAddress",
    "permitsNote",
  ] as const) {
    if (body[key] != null) (patch as any)[key] = String(body[key]);
  }
  if (body.logoUrl != null) patch.logoUrl = sanitizeRestaurantMediaUrl(body.logoUrl);
  if (body.coverUrl != null) patch.coverUrl = sanitizeRestaurantMediaUrl(body.coverUrl);
  if (Array.isArray(body.galleryPhotos)) {
    (patch as any).galleryPhotos = sanitizeRestaurantMediaUrls(body.galleryPhotos, 20);
  }
  if (Object.prototype.hasOwnProperty.call(body, "phone")) {
    const phone = body.phone == null ? "" : String(body.phone).trim();
    if (phone && !isValidBusinessPhone(phone)) {
      res.status(400).json({ error: "Invalid business phone number", code: "INVALID_PHONE" }); return;
    }
    patch.phone = phone ? normalizeDialablePhone(phone).slice(0, 40) : null;
  }
  if (Object.prototype.hasOwnProperty.call(body, "whatsapp")) {
    const wa = body.whatsapp == null ? "" : String(body.whatsapp).trim();
    if (wa && !isValidBusinessPhone(wa)) {
      res.status(400).json({ error: "Invalid WhatsApp number", code: "INVALID_WHATSAPP" }); return;
    }
    patch.whatsapp = wa ? normalizeDialablePhone(wa).slice(0, 40) : null;
  }
  if (Array.isArray(body.cuisineTags)) {
    patch.cuisineTags = canonicalizeCuisineTags(body.cuisineTags.map(String).map((s: string) => s.trim()).filter(Boolean));
  }
  if (typeof body.showPublicAddress === "boolean") {
    const nextType = normalizeBusinessType(String(body.businessType || row.businessType));
    patch.showPublicAddress = isHomeKitchenType(nextType) ? false : body.showPublicAddress;
  }
  if (typeof body.vacationMode === "boolean") patch.vacationMode = body.vacationMode;
  if (typeof body.temporarilyClosed === "boolean") patch.temporarilyClosed = body.temporarilyClosed;
  if (typeof body.acceptsReservations === "boolean") patch.acceptsReservations = body.acceptsReservations;
  if (typeof body.acceptsNextDayReservations === "boolean") patch.acceptsNextDayReservations = body.acceptsNextDayReservations;
  if (body.reservationFee != null) {
    const fee = Number(body.reservationFee);
    if (!Number.isFinite(fee) || fee < 0) {
      res.status(400).json({ error: "Reservation fee must be zero or more", code: "INVALID_RESERVATION_FEE" }); return;
    }
    patch.reservationFee = Math.round(fee * 100) / 100;
    patch.reservationFeeMinor = toMinorUnits(patch.reservationFee, defaultCurrencyForCountry(row.country) || "USD");
  }
  if (body.foodResponsibilityAccepted === true && !row.foodResponsibilityAcceptedAt) {
    patch.foodResponsibilityAcceptedAt = new Date();
  }
  if (body.contactEmail != null) {
    const email = String(body.contactEmail).trim().slice(0, 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "Invalid business email", code: "INVALID_EMAIL" }); return;
    }
    const prior = String(row.permitsNote || "").split("\n").filter((line) => !line.startsWith("contactEmail:"));
    if (email) prior.unshift(`contactEmail:${email}`);
    patch.permitsNote = prior.filter(Boolean).join("\n") || null;
  }
  if (body.latitude != null) patch.latitude = Number(body.latitude);
  if (body.longitude != null) patch.longitude = Number(body.longitude);
  if (body.businessType != null) {
    const nextType = normalizeBusinessType(String(body.businessType));
    if (!ALLOWED_BUSINESS_TYPES.has(nextType)) {
      res.status(400).json({ code: "INVALID_BUSINESS_TYPE", error: "Invalid business category" }); return;
    }
    const policy = await getRestaurantCountry(row.country);
    if ((isHomeKitchenType(nextType) || isHomeKitchenType(row.businessType))
        && (!isHomeKitchenMarketAllowed(row.country) || !isHomeKitchenMarketAllowed(req.user?.country))) {
      res.status(403).json({ code: "CATEGORY_DISABLED", error: "Home Kitchen is unavailable in this marketplace." }); return;
    }
    if (!isBusinessCategoryEnabled(policy, nextType)) {
      res.status(403).json({ code: "CATEGORY_DISABLED", error: "Business category is unavailable in this marketplace." }); return;
    }
    patch.businessType = nextType;
    if (isHomeKitchenType(patch.businessType)) patch.showPublicAddress = false;
  }

  // Owners submit for review — only staff can force-publish after country approval.
  if (body.publish === true || body.submit === true) {
    const effectiveLogo = (patch.logoUrl as string | null | undefined) ?? row.logoUrl;
    const effectiveCover = (patch.coverUrl as string | null | undefined) ?? row.coverUrl;
    if (!effectiveLogo && !effectiveCover) {
      res.status(400).json({
        error: "At least one business image (logo or cover) is required before review",
        code: "IMAGE_REQUIRED",
      });
      return;
    }
    const effectivePhone = Object.prototype.hasOwnProperty.call(patch, "phone")
      ? (patch.phone as string | null)
      : row.phone;
    if (!isValidBusinessPhone(effectivePhone)) {
      res.status(400).json({
        error: "A valid public business phone number is required before approval",
        code: "BUSINESS_PHONE_REQUIRED",
      });
      return;
    }
    if (!row.name || String(row.name).trim().length < 2 || !row.city || !row.country) {
      res.status(400).json({ error: "Incomplete business profile", code: "INCOMPLETE_PROFILE" }); return;
    }
    // Soft gate for submit-for-review: identity / food-safety may still be in progress.
    // Hard publish still requires verified + food safety complete.
    if (body.publish === true) {
      let identityOk = isLocalIdentityVerified(row.identityStatus);
      if (!identityOk) {
        const prior = await userHasVerifiedIdentity(row.ownerId);
        if (prior.ok) {
          await db.update(restaurantsTable).set({
            identityStatus: "verified",
            identityRejectionReason: null,
          }).where(eq(restaurantsTable.id, id));
          identityOk = true;
        }
      }
      if (!identityOk) {
        res.status(400).json({ error: "Identity verification required before publishing" }); return;
      }
      if (!row.foodSafetyCompleted) {
        res.status(400).json({ error: "Food safety onboarding required before publishing" }); return;
      }
      if (!row.foodResponsibilityAcceptedAt && body.foodResponsibilityAccepted !== true) {
        res.status(400).json({ error: "Food business responsibility acknowledgment required before publishing" }); return;
      }
    } else if (body.submit === true) {
      if (body.foodResponsibilityAccepted === true && !row.foodResponsibilityAcceptedAt) {
        patch.foodResponsibilityAcceptedAt = new Date();
      }
    }
    const publishCountry = await getRestaurantCountry(row.country);
    const effectiveType = patch.businessType ?? row.businessType;
    if (isHomeKitchenType(effectiveType) && !isBusinessCategoryEnabled(publishCountry, effectiveType)) {
      res.status(403).json({ code: "CATEGORY_DISABLED", error: "Home Kitchen is unavailable in this marketplace." }); return;
    }
    if (isStaff(req.user) && body.publish === true && body.forcePublish === true) {
      if (!isBusinessCategoryEnabled(publishCountry, effectiveType)) {
        res.status(403).json({
          error: "Cannot publish publicly until the country is Approved and enabled in Country Availability.",
          code: "COUNTRY_NOT_APPROVED",
          countryPolicy: publishCountry,
        });
        return;
      }
      if (await hasBlockingExpiredOrMissingPermits(id, row.country, effectiveType)) {
        res.status(403).json({ code: "PERMIT_EXPIRED", error: "Mandatory verified permit missing or expired." }); return;
      }
      patch.status = "published";
      patch.publishedAt = new Date();
    } else if (body.submit === true) {
      // Draft → Under Review is allowed in preview/pending jurisdictions so admins can approve.
      // Public publish still requires an approved + enabled country.
      if (!isStaff(req.user)) {
        const code = normalizeRestaurantCountryCode(row.country);
        if (code === "US" || code === "CA") {
          if (!isCountryPubliclyActive(publishCountry)) {
            res.status(403).json({
              error: `Flexa Restaurant is disabled in ${publishCountry.countryName}.`,
              code: "COUNTRY_DISABLED",
              countryPolicy: publishCountry,
            });
            return;
          }
        }
        if (publishCountry.status === "suspended") {
          res.status(403).json({
            error: `Flexa Restaurant is not available in ${publishCountry.countryName}.`,
            code: "COUNTRY_DISABLED",
            countryPolicy: publishCountry,
          });
          return;
        }
      }
      applyRestaurantSubmitReviewClock(patch);
    } else {
      const gate = assertCountryAllowsPublicOps(publishCountry, { businessType: effectiveType });
      if (!gate.ok) {
        res.status(403).json({ error: gate.error, code: gate.code, countryPolicy: publishCountry });
        return;
      }
      applyRestaurantSubmitReviewClock(patch);
    }
  }
  if (body.requestAdditionalInfo === true && isStaff(req.user)) {
    patch.status = "additional_info_required";
  }

  const [updated] = await db.update(restaurantsTable).set(patch).where(eq(restaurantsTable.id, id)).returning();
  if (
    (body.submit === true || body.publish === true) &&
    updated &&
    ["under_review", "submitted"].includes(String(updated.status))
  ) {
    void notifyRestaurantReview({
      ownerId: updated.ownerId,
      restaurantId: updated.id,
      businessName: updated.name,
      kind: "publication",
      event: "pending",
    });
  }
  res.json({ restaurant: shapePublicRestaurant(updated) });
});

/* ─── Hours + delivery ───────────────────────────────────────────────────── */

router.put("/restaurants/:id/hours", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const hours = Array.isArray(req.body?.hours) ? req.body.hours : [];
  const rows = hours.slice(0, 7).map((h: any) => ({
    restaurantId: id,
    weekday: Number(h.weekday),
    isClosed: !!h.isClosed,
    openTime: h.openTime ? String(h.openTime) : null,
    closeTime: h.closeTime ? String(h.closeTime) : null,
    overnight: !!h.overnight,
  })).filter((h: { weekday: number }) => h.weekday >= 0 && h.weekday <= 6);
  const seen = new Set<number>();
  const uniqueRows = rows.filter((h: { weekday: number }) => {
    if (seen.has(h.weekday)) return false;
    seen.add(h.weekday);
    return true;
  });
  await db.transaction(async (tx: any) => {
    await tx.delete(restaurantOpeningHoursTable).where(eq(restaurantOpeningHoursTable.restaurantId, id));
    if (uniqueRows.length) await tx.insert(restaurantOpeningHoursTable).values(uniqueRows);
  });
  const saved = await db.select().from(restaurantOpeningHoursTable).where(eq(restaurantOpeningHoursTable.restaurantId, id));
  res.json({ hours: saved });
});

/** Food truck owners publish a current operating location — not continuous private GPS tracking. */
router.patch("/restaurants/:id/operating-location", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  if (normalizeBusinessType(restaurant.businessType) !== "food_truck") {
    res.status(400).json({ error: "Operating location updates are only for food trucks" }); return;
  }
  const body = req.body ?? {};
  const latitude = body.latitude != null ? Number(body.latitude) : null;
  const longitude = body.longitude != null ? Number(body.longitude) : null;
  if (latitude != null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) {
    res.status(400).json({ error: "Invalid latitude" }); return;
  }
  if (longitude != null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180)) {
    res.status(400).json({ error: "Invalid longitude" }); return;
  }
  const [updated] = await db.update(restaurantsTable).set({
    publicPickupAddress: body.locationLabel != null ? String(body.locationLabel).slice(0, 240) : restaurant.publicPickupAddress,
    city: body.city != null ? String(body.city).slice(0, 120) : restaurant.city,
    latitude: latitude ?? restaurant.latitude,
    longitude: longitude ?? restaurant.longitude,
    showPublicAddress: true,
    updatedAt: new Date(),
  }).where(eq(restaurantsTable.id, id)).returning();
  res.json({
    restaurant: shapePublicRestaurant(updated),
    note: "Published operating location only — Flexa does not continuously track private GPS.",
  });
});

router.get("/restaurants/:id/owner-stats", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant && !isStaff(req.user)) { res.status(404).json({ error: "Not found" }); return; }
  const orders = await db.select({
    status: restaurantOrdersTable.status,
  }).from(restaurantOrdersTable).where(eq(restaurantOrdersTable.restaurantId, id));
  const reservations = await db.select({
    status: restaurantReservationsTable.status,
  }).from(restaurantReservationsTable).where(eq(restaurantReservationsTable.restaurantId, id));
  const countStatus = (rows: Array<{ status: string }>, statuses: string[]) =>
    rows.filter((r) => statuses.includes(normalizeRestaurantOrderStatus(r.status))).length;
  res.json({
    restaurantId: id,
    orders: {
      // Paid/new queue uses order_placed (legacy "pending"/"placed" normalize here).
      new: countStatus(orders, ["order_placed", "pending_payment"]),
      preparing: countStatus(orders, ["confirmed", "preparing"]),
      ready: countStatus(orders, ["ready_for_pickup"]),
      outForDelivery: countStatus(orders, ["out_for_delivery"]),
      completed: countStatus(orders, ["completed", "delivered"]),
      cancelled: countStatus(orders, ["canceled", "rejected", "refunded", "refund_pending"]),
      total: orders.length,
    },
    reservations: {
      pending: reservations.filter(r => r.status === "pending").length,
      confirmed: reservations.filter(r => ["confirmed", "preparing", "ready"].includes(r.status)).length,
      total: reservations.length,
    },
    avgRating: restaurant?.avgRating ?? 0,
    ratingCount: restaurant?.ratingCount ?? 0,
    openNow: false,
    freeLaunch: true,
    platformFees: { commission: 0 },
  });
});

router.put("/restaurants/:id/delivery", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const pickupAvailable = body.pickupAvailable != null
    ? !!body.pickupAvailable
    : String(body.fulfillment || "pickup") !== "delivery";
  const merchantDeliveryEnabled = body.merchantDeliveryEnabled != null
    ? !!body.merchantDeliveryEnabled
    : body.deliveryAvailable != null
      ? !!body.deliveryAvailable
      : String(body.fulfillment || "") === "delivery" || String(body.fulfillment || "") === "both";
  const flexaDeliveryEnabled = false;
  const deliveryAvailable = merchantDeliveryEnabled;
  if (!pickupAvailable && !deliveryAvailable) {
    res.status(400).json({ error: "Enable Customer Pickup, Merchant Delivery, or both." });
    return;
  }
  let fulfillment = String(body.fulfillment || "");
  if (!["pickup", "delivery", "both"].includes(fulfillment)) {
    if (pickupAvailable && deliveryAvailable) fulfillment = "both";
    else if (deliveryAvailable) fulfillment = "delivery";
    else fulfillment = "pickup";
  }
  let currency: string;
  try {
    currency = validateSellerCurrency(
      body.currency ?? defaultCurrencyForCountry(restaurant.country),
      restaurant.country,
    );
  } catch {
    currency = defaultCurrencyForCountry(restaurant.country);
  }
  const deliveryFee = Math.max(0, Number(body.deliveryFee) || 0);
  const minOrderAmount = Math.max(0, Number(body.minOrderAmount) || 0);
  const freeDeliveryMin = body.freeDeliveryMin != null && body.freeDeliveryMin !== ""
    ? Math.max(0, Number(body.freeDeliveryMin))
    : null;
  const feeMode = String(body.feeMode || "fixed").toLowerCase() === "distance" ? "distance" : "fixed";
  const feePerKm = Math.max(0, Number(body.feePerKm) || 0);
  const deliveryHours = Array.isArray(body.deliveryHours) ? body.deliveryHours.slice(0, 7) : [];
  const values = {
    fulfillment,
    deliveryFee,
    deliveryFeeMinor: body.deliveryFeeMinor != null ? Math.max(0, Math.floor(Number(body.deliveryFeeMinor))) : toMinorUnits(deliveryFee, currency),
    deliveryZones: Array.isArray(body.deliveryZones) ? body.deliveryZones.map(String).map((z: string) => z.trim()).filter(Boolean).slice(0, 40) : [],
    deliveryRadiusKm: Math.max(0.1, Number(body.deliveryRadiusKm) || 5),
    minOrderAmount,
    minOrderAmountMinor: body.minOrderAmountMinor != null ? Math.max(0, Math.floor(Number(body.minOrderAmountMinor))) : toMinorUnits(minOrderAmount, currency),
    estimatedPrepMinutes: Math.max(5, Number(body.estimatedPrepMinutes) || 30),
    estimatedDeliveryMinutes: Math.max(5, Number(body.estimatedDeliveryMinutes) || 45),
    deliveryInstructions: String(body.deliveryInstructions || RESTAURANT_FULFILLMENT_DISCLAIMER),
    freeDeliveryMin,
    freeDeliveryMinMinor: freeDeliveryMin != null ? toMinorUnits(freeDeliveryMin, currency) : null,
    pickupAvailable,
    deliveryAvailable: deliveryAvailable && !body.deliverySuspended,
    deliverySuspended: !!body.deliverySuspended,
    ownerManagedDelivery: true,
    merchantDeliveryEnabled,
    flexaDeliveryEnabled,
    feeMode,
    feePerKmMinor: body.feePerKmMinor != null
      ? Math.max(0, Math.floor(Number(body.feePerKmMinor)))
      : toMinorUnits(feePerKm, currency),
    deliveryHours,
    updatedAt: new Date(),
  };
  await db.insert(restaurantDeliverySettingsTable).values({ restaurantId: id, ...values })
    .onConflictDoUpdate({ target: restaurantDeliverySettingsTable.restaurantId, set: values });
  res.json({
    delivery: values,
    methods: resolveEnabledMethods(values),
    flexaDeliveryFeatureEnabled: RESTAURANT_FLEXA_DELIVERY_ENABLED,
    disclaimer: RESTAURANT_FULFILLMENT_DISCLAIMER,
    driverPolicy: RESTAURANT_DRIVER_POLICY,
    usesFlexaDrivers: false,
    note: RESTAURANT_DRIVER_POLICY,
    flexaNote: RESTAURANT_FLEXA_DELIVERY_ENABLED
      ? null
      : "Flexa Delivery for restaurant food is not enabled yet. Merchant delivery and pickup remain available.",
  });
});

/** Quote merchant delivery fee / eligibility for checkout. */
router.post("/restaurants/:id/delivery-quote", requireRestaurantAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  if (!isBusinessCategoryEnabled(await getRestaurantCountry(restaurant.country), restaurant.businessType)) {
    res.status(403).json({ code: "CATEGORY_DISABLED", error: "Restaurant unavailable in this marketplace." }); return;
  }
  const [delivery] = await db.select().from(restaurantDeliverySettingsTable)
    .where(eq(restaurantDeliverySettingsTable.restaurantId, id)).limit(1);
  const methods = resolveEnabledMethods(delivery);
  const method = normalizeDeliveryMethod(req.body?.deliveryMethod, req.body?.fulfillment);
  if (method === "pickup") {
    if (!methods.pickup) { res.status(400).json({ error: "Pickup not available" }); return; }
    res.json({
      ok: true,
      method,
      label: deliveryMethodLabel(method),
      deliveryFeeMinor: 0,
      deliveryFee: 0,
      distanceKm: null,
      estimatedDeliveryMinutes: null,
    });
    return;
  }
  if (method === "flexa") {
    res.status(400).json({
      error: "Flexa Delivery is not available for this restaurant order",
      flexaDeliveryFeatureEnabled: RESTAURANT_FLEXA_DELIVERY_ENABLED,
    });
    return;
  }
  if (!methods.merchant) {
    res.status(400).json({ error: delivery?.deliverySuspended ? "Delivery temporarily suspended" : "Merchant delivery not available" });
    return;
  }
  if (!isDeliveryWindowOpen(delivery?.deliveryHours as any, new Date(), restaurant.timezone || "America/Port-au-Prince")) {
    res.status(409).json({ error: "Outside delivery hours" }); return;
  }
  const address = String(req.body?.deliveryAddress || req.body?.address || "");
  if (!zoneAllowsAddress(delivery?.deliveryZones, address)) {
    res.status(400).json({ error: "Address outside configured delivery zones" }); return;
  }
  const customerLat = req.body?.latitude != null ? Number(req.body.latitude) : null;
  const customerLng = req.body?.longitude != null ? Number(req.body.longitude) : null;
  const range = isWithinDeliveryRadius({
    restaurantLat: restaurant.latitude,
    restaurantLng: restaurant.longitude,
    customerLat,
    customerLng,
    radiusKm: delivery?.deliveryRadiusKm,
  });
  if (!range.ok) {
    res.status(400).json({ error: "Address outside delivery radius", distanceKm: range.distanceKm }); return;
  }
  const quoteCurrency = defaultCurrencyForCountry(restaurant.country);
  const subtotalMinor = Math.max(0, Math.floor(Number(req.body?.subtotalMinor) || 0));
  const minMinor = delivery?.minOrderAmountMinor || toMinorUnits(Number(delivery?.minOrderAmount || 0), quoteCurrency);
  if (subtotalMinor > 0 && subtotalMinor < minMinor) {
    res.status(400).json({ error: "Below minimum order for delivery", minOrderAmountMinor: minMinor }); return;
  }
  const fee = computeMerchantDeliveryFeeMinor({
    settings: delivery,
    subtotalMinor,
    distanceKm: range.distanceKm,
  });
  res.json({
    ok: true,
    method: "merchant",
    label: deliveryMethodLabel("merchant"),
    deliveryFeeMinor: fee.feeMinor,
    deliveryFee: fromMinorUnits(fee.feeMinor, quoteCurrency),
    currency: quoteCurrency,
    feeMode: fee.mode,
    waived: fee.waived,
    distanceKm: range.distanceKm,
    estimatedDeliveryMinutes: delivery?.estimatedDeliveryMinutes ?? 45,
    usesFlexaDrivers: false,
    financial: {
      merchantDeliveryFeeMinor: fee.feeMinor,
      flexaDeliveryFeeMinor: 0,
      platformCommissionMinor: 0,
    },
  });
});

/* ─── Merchant delivery staff (not Flexa drivers) ─────────────────────────── */

router.get("/restaurants/:id/delivery-staff", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const staff = await db.select().from(restaurantDeliveryStaffTable)
    .where(eq(restaurantDeliveryStaffTable.restaurantId, id))
    .orderBy(desc(restaurantDeliveryStaffTable.createdAt));
  res.json({ staff, note: "Merchant delivery personnel — not Flexa drivers." });
});

router.post("/restaurants/:id/delivery-staff", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const displayName = String(req.body?.displayName || "").trim();
  if (displayName.length < 2) { res.status(400).json({ error: "Name required" }); return; }
  const [row] = await db.insert(restaurantDeliveryStaffTable).values({
    restaurantId: id,
    displayName: displayName.slice(0, 120),
    phone: String(req.body?.phone || "").trim().slice(0, 40),
    notes: String(req.body?.notes || "").trim().slice(0, 500),
    active: req.body?.active !== false,
  }).returning();
  res.status(201).json({ staff: row });
});

router.patch("/restaurants/:id/delivery-staff/:staffId", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const staffId = Number(req.params.staffId);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (req.body?.displayName != null) patch.displayName = String(req.body.displayName).trim().slice(0, 120);
  if (req.body?.phone != null) patch.phone = String(req.body.phone).trim().slice(0, 40);
  if (req.body?.notes != null) patch.notes = String(req.body.notes).trim().slice(0, 500);
  if (req.body?.active != null) patch.active = !!req.body.active;
  const [row] = await db.update(restaurantDeliveryStaffTable).set(patch)
    .where(and(
      eq(restaurantDeliveryStaffTable.id, staffId),
      eq(restaurantDeliveryStaffTable.restaurantId, id),
    ))
    .returning();
  if (!row) { res.status(404).json({ error: "Staff not found" }); return; }
  res.json({ staff: row });
});

router.post("/restaurants/me/orders/:orderId/assign-staff", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const orderId = Number(req.params.orderId);
  const staffId = Number(req.body?.staffId);
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  const restaurant = await loadOwnerRestaurant(req.userId!, order.restaurantId);
  if (!restaurant && !isStaff(req.user)) { res.status(403).json({ error: "Forbidden" }); return; }
  if (order.deliveryMethod !== "merchant" && order.fulfillment !== "delivery") {
    res.status(400).json({ error: "Only merchant delivery orders can be assigned to restaurant staff" }); return;
  }
  if (order.usesFlexaDrivers) {
    res.status(400).json({ error: "Flexa Driver orders cannot use restaurant staff assignment" }); return;
  }
  const [staff] = await db.select().from(restaurantDeliveryStaffTable).where(and(
    eq(restaurantDeliveryStaffTable.id, staffId),
    eq(restaurantDeliveryStaffTable.restaurantId, order.restaurantId),
    eq(restaurantDeliveryStaffTable.active, true),
  )).limit(1);
  if (!staff) { res.status(404).json({ error: "Active staff not found" }); return; }
  const [updated] = await db.update(restaurantOrdersTable).set({
    assignedStaffId: staff.id,
    usesFlexaDrivers: false,
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, orderId)).returning();
  await appendOrderStatusHistory({
    orderId,
    fromStatus: order.status,
    toStatus: order.status,
    actorId: req.userId!,
    note: `Assigned merchant courier: ${staff.displayName}`,
  });
  res.json({
    order: updated,
    staff,
    label: deliveryMethodLabel("merchant"),
    usesFlexaDrivers: false,
  });
});

router.post("/restaurants/me/orders/:orderId/failed-delivery", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const orderId = Number(req.params.orderId);
  const note = String(req.body?.note || "").trim().slice(0, 1000);
  if (note.length < 3) { res.status(400).json({ error: "Failure note required" }); return; }
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  const restaurant = await loadOwnerRestaurant(req.userId!, order.restaurantId);
  if (!restaurant && !isStaff(req.user)) { res.status(403).json({ error: "Forbidden" }); return; }
  if (!["out_for_delivery", "ready_for_pickup"].includes(order.status)) {
    res.status(409).json({ error: "Order is not out for delivery" }); return;
  }
  const [updated] = await db.update(restaurantOrdersTable).set({
    failedDeliveryNote: note,
    status: "preparing",
    usesFlexaDrivers: false,
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, orderId)).returning();
  await appendOrderStatusHistory({
    orderId,
    fromStatus: order.status,
    toStatus: "preparing",
    actorId: req.userId!,
    note: `Failed delivery attempt: ${note}`,
  });
  await notify(order.customerId, {
    restaurantId: order.restaurantId,
    type: "delivery_failed",
    title: `Order #${orderId} delivery update`,
    body: "The restaurant reported a delivery issue and will contact you.",
    href: "/restaurant/my-orders",
  });
  res.json({ order: updated });
});

/* ─── Identity verification ──────────────────────────────────────────────── */

router.post(
  "/restaurants/:id/identity",
  requireAuth,
  restaurantDocUpload.fields([
    { name: "documentFront", maxCount: 1 },
    { name: "documentBack", maxCount: 1 },
    { name: "selfie", maxCount: 1 },
  ]),
  async (req, res): Promise<void> => {
    try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid restaurant id" }); return;
    }
    // Ownership validated server-side — never trust client restaurant selection alone.
    const restaurant = await loadOwnerRestaurant(req.userId!, id);
    if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }

    // Idempotency: block duplicate spam while a pending/verified submission exists.
    const latest = await latestIdentityForRestaurant(id);
    if (latest && ["pending_review", "verified"].includes(String(latest.status)) && !latest.reusedMarketKyc) {
      const ageMs = Date.now() - new Date(latest.createdAt).getTime();
      if (ageMs < 30_000 && String(latest.status) === "pending_review") {
        res.status(409).json({
          error: "Identity submission already in progress",
          code: "IDENTITY_DUPLICATE",
          identity: publicIdentityStatus(latest),
        });
        return;
      }
    }

    if (req.body?.reuseMarketKyc === "true" || req.body?.reuseMarketKyc === true) {
      if (req.body?.privacyAccepted !== "true" && req.body?.privacyAccepted !== true && req.body?.privacyAccepted !== undefined) {
        // privacyAccepted optional on reuse for older clients; prefer true when sent.
      }
      const [user] = await db.select({
        kycStatus: sql<string>`kyc_status`,
        name: usersTable.name,
        country: usersTable.country,
      }).from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
      const prior = await userHasVerifiedIdentity(req.userId!);
      if (!prior.ok) {
        res.status(400).json({ error: "No verified identity found to reuse across modules" }); return;
      }
      const reuseTag = prior.source === "market_kyc" ? "reused-market-kyc" : `reused-${prior.source || "prior"}-identity`;
      const [created] = await db.insert(restaurantIdentityVerificationsTable).values({
        restaurantId: id,
        userId: req.userId!,
        legalName: user?.name || "Verified owner",
        countryOfResidence: user?.country || restaurant.country,
        documentIssuingCountry: user?.country || restaurant.country,
        documentType: "national_id",
        documentFrontKey: `restaurant-idv/${req.userId}/${reuseTag}`,
        selfieKey: `restaurant-idv/${req.userId}/${reuseTag}-selfie`,
        privacyNoticeAcceptedAt: new Date(),
        status: "verified",
        reusedMarketKyc: prior.source === "market_kyc",
        reviewedAt: new Date(),
      }).returning();
      await db.update(restaurantsTable).set({
        identityStatus: "verified",
        identityRejectionReason: null,
      }).where(eq(restaurantsTable.id, id));
      await db.insert(restaurantModerationLogsTable).values({
        restaurantId: id,
        actorId: req.userId!,
        action: "identity_reuse_prior_verification",
        details: `Owner reused verified identity from ${prior.source || "prior module"}`,
      });
      await notify(req.userId!, {
        restaurantId: id,
        type: "identity_decision",
        title: "Restaurant identity verified",
        body: "Prior verified identity reused. Continue food safety if needed.",
        href: `/restaurant/owner?rid=${id}`,
      });
      void notifyRestaurantReview({
        ownerId: req.userId!,
        restaurantId: id,
        businessName: restaurant.name,
        kind: "identity",
        event: "approved",
      });
      res.json({ identity: publicIdentityStatus(created) ?? { status: "verified", reusedMarketKyc: prior.source === "market_kyc" } });
      return;
    }

    if (req.body?.privacyAccepted !== "true" && req.body?.privacyAccepted !== true) {
      res.status(400).json({ error: "Privacy notice must be accepted", notice: PRIVACY_NOTICE }); return;
    }
    const legalName = String(req.body?.legalName || "").trim();
    const countryOfResidence = String(req.body?.countryOfResidence || "").trim();
    const documentIssuingCountry = String(req.body?.documentIssuingCountry || "").trim();
    const documentType = String(req.body?.documentType || "").trim() as (typeof IDENTITY_DOC_TYPES)[number];
    if (
      legalName.length < 2 ||
      !countryOfResidence ||
      !documentIssuingCountry ||
      !IDENTITY_DOC_TYPES.includes(documentType)
    ) {
      res.status(400).json({ error: "Invalid identity fields" }); return;
    }
    const files = req.files as { [k: string]: Express.Multer.File[] } | undefined;
    const front = files?.documentFront?.[0];
    const selfie = files?.selfie?.[0];
    const back = files?.documentBack?.[0];
    if (!front || !selfie) {
      res.status(400).json({ error: "Document front and selfie are required" }); return;
    }
    if (requiresDocumentBack(documentType) && !back) {
      res.status(400).json({ error: "Document back is required for this document type" }); return;
    }

    const frontSig = assertIdentityImageBuffer(front.buffer, front.mimetype, "documentFront");
    if (!frontSig.ok) { res.status(400).json({ error: frontSig.error }); return; }
    const selfieSig = assertIdentityImageBuffer(selfie.buffer, selfie.mimetype, "selfie");
    if (!selfieSig.ok) { res.status(400).json({ error: selfieSig.error }); return; }
    let backSig: { ok: true; mime: string } | { ok: false; error: string } | null = null;
    if (back) {
      backSig = assertIdentityImageBuffer(back.buffer, back.mimetype, "documentBack");
      if (!backSig.ok) { res.status(400).json({ error: backSig.error }); return; }
    }

    const [frontUp, selfieUp] = await Promise.all([
      uploadRestaurantIdentityDoc(req.userId!, front.buffer, frontSig.mime),
      uploadRestaurantIdentityDoc(req.userId!, selfie.buffer, selfieSig.mime),
    ]);
    if (!frontUp.key || !selfieUp.key) {
      res.status(500).json({ error: "Could not store documents privately" }); return;
    }
    let backKey: string | null = null;
    if (back && backSig && backSig.ok) {
      const backUp = await uploadRestaurantIdentityDoc(req.userId!, back.buffer, backSig.mime);
      backKey = backUp.key;
      if (!backKey) {
        res.status(500).json({ error: "Could not store documents privately" }); return;
      }
    }

    const documentsComplete = Boolean(frontUp.key && selfieUp.key && (!requiresDocumentBack(documentType) || backKey));
    const checks = runTrustedIdentityChecks({
      documentsComplete,
      magicBytesOk: true,
    });
    const resolved = resolveIdentityStatus(checks.result);
    const dbStatus = toDbIdentityStatus(resolved);
    // Never auto-approve without trusted face/liveness — provider missing ⇒ pending_review.
    const finalStatus = checks.providerConfigured && resolved === "approved" ? dbStatus : "pending_review";

    const [created] = await db.insert(restaurantIdentityVerificationsTable).values({
      restaurantId: id,
      userId: req.userId!,
      legalName,
      countryOfResidence,
      documentIssuingCountry,
      documentType,
      documentFrontKey: frontUp.key,
      documentBackKey: backKey,
      selfieKey: selfieUp.key,
      privacyNoticeAcceptedAt: new Date(),
      status: finalStatus,
      reviewedAt: finalStatus === "verified" ? new Date() : null,
    }).returning();

    await db.update(restaurantsTable).set({
      identityStatus: finalStatus === "verified" ? "verified" : "pending_review",
      identityRejectionReason: null,
      status: restaurant.status === "draft" ? "pending_verification" : restaurant.status,
    }).where(eq(restaurantsTable.id, id));

    await db.insert(restaurantModerationLogsTable).values({
      restaurantId: id,
      actorId: req.userId!,
      action: "identity_submitted",
      details: finalStatus === "verified"
        ? "Automated identity approval"
        : (checks.blocker || "Pending staff review"),
    });

    await notify(req.userId!, {
      restaurantId: id,
      type: "identity_submitted",
      title: finalStatus === "verified" ? "Restaurant identity verified" : "Identity submitted for review",
      body: finalStatus === "verified"
        ? "Your restaurant identity was verified."
        : "Flexa is reviewing your documents (about 5 minutes). Food safety stays independent.",
      href: `/restaurant/owner?rid=${id}`,
    });
    void notifyRestaurantReview({
      ownerId: req.userId!,
      restaurantId: id,
      businessName: restaurant.name,
      kind: "identity",
      event: finalStatus === "verified" ? "approved" : "pending",
    });

    res.status(201).json({
      identity: publicIdentityStatus(created),
      notice: PRIVACY_NOTICE,
      verification: {
        status: finalStatus,
        providerConfigured: checks.providerConfigured,
        blocker: checks.blocker,
      },
    });
    } catch (err: any) {
      req.log?.error?.({ err }, "restaurant identity submit failed");
      if (!res.headersSent) {
        const msg = err instanceof Error ? err.message : "Identity submit failed";
        // Storage / Wasabi misconfig should be actionable, not a bare 500.
        if (/Wasabi|storage|not configured/i.test(msg)) {
          res.status(503).json({ error: "Private document storage unavailable — try again shortly", code: "IDV_STORAGE" });
          return;
        }
        res.status(500).json({ error: "Identity submit failed" });
      }
    }
  },
);

/* ─── Food safety ────────────────────────────────────────────────────────── */

router.post("/restaurants/:id/food-safety", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const answers = (req.body?.answers ?? {}) as Record<string, string>;
  if (req.body?.termsAccepted !== true) {
    res.status(400).json({ error: "You must accept the restaurant safety rules" }); return;
  }
  if (req.body?.foodResponsibilityAccepted !== true) {
    res.status(400).json({ error: "You must acknowledge food preparation and delivery responsibility" }); return;
  }
  const graded = gradeFoodSafetyQuiz(answers);
  await db.insert(restaurantFoodSafetyAssessmentsTable).values({
    restaurantId: id,
    userId: req.userId!,
    articleVersion: FOOD_SAFETY_ARTICLE_VERSION,
    quizScore: graded.score,
    quizPassed: graded.passed,
    answers,
    termsAcceptedAt: new Date(),
  });
  if (graded.passed) {
    let nextStatus = restaurant.status;
    if (restaurant.status !== "published" && restaurant.status !== "suspended") {
      const inReview = ["submitted", "under_review", "approved", "additional_info_required"].includes(restaurant.status);
      if (inReview) nextStatus = restaurant.status;
      else if (restaurant.identityStatus !== "verified") nextStatus = "pending_verification";
      else nextStatus = "draft"; // ready to publish (IDV + safety complete)
    }
    await db.update(restaurantsTable).set({
      foodSafetyCompleted: true,
      foodSafetyArticleVersion: FOOD_SAFETY_ARTICLE_VERSION,
      foodSafetyQuizScore: graded.score,
      foodSafetyCompletedAt: new Date(),
      termsAcceptedAt: new Date(),
      foodResponsibilityAcceptedAt: new Date(),
      status: nextStatus,
    }).where(eq(restaurantsTable.id, id));
  }
  res.json({
    ...graded,
    articleVersion: FOOD_SAFETY_ARTICLE_VERSION,
    completed: graded.passed,
  });
});

/* ─── Dish models ────────────────────────────────────────────────────────── */

router.get("/restaurants/:id/dish-models", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const dishes = await db.select().from(restaurantDishModelsTable)
    .where(and(eq(restaurantDishModelsTable.restaurantId, id), eq(restaurantDishModelsTable.isDeleted, false)))
    .orderBy(desc(restaurantDishModelsTable.updatedAt));
  res.json({ dishes: dishes.map(shapeDishModel) });
});

router.post("/restaurants/:id/dish-models", requireRestaurantAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const name = String(body.name || "").trim();
  const price = Number(body.price);
  const photos = sanitizeRestaurantMediaUrls(body.photos, 8);
  const defaultAvailable = body.defaultAvailable !== false;
  if (name.length < 2) {
    res.status(400).json({ error: "Dish name is required", code: "INVALID_NAME" }); return;
  }
  if (!Number.isFinite(price) || price < 0) {
    res.status(400).json({
      error: "Price must be a valid non-negative number",
      code: "INVALID_PRICE",
    });
    return;
  }
  // Publicly orderable dishes require at least one food image.
  if (defaultAvailable && photos.length < 1) {
    res.status(400).json({ error: "At least one food image is required before a dish can be available" }); return;
  }
  let currency: string;
  try {
    currency = validateSellerCurrency(
      body.currency ?? defaultCurrencyForCountry(restaurant.country),
      restaurant.country,
      { fallbackToLocal: false },
    );
  } catch (e) {
    if (e instanceof FlexaCurrencyError) {
      res.status(e.http).json({ error: e.detail || e.message, code: e.code });
      return;
    }
    throw e;
  }
  const availableForCustomers = defaultAvailable && photos.length > 0;
  const menuCategorySlug = body.categorySlug
    ? String(body.categorySlug).trim()
    : body.category
      ? String(body.category).trim().toLowerCase()
      : "";
  if (menuCategorySlug && !isOfficialRestaurantMenuCategory(menuCategorySlug)) {
    res.status(400).json({ error: "Unknown menu category", code: "UNKNOWN_CATEGORY" }); return;
  }
  if (!menuCategorySlug && body.requireCategoryForm === true) {
    res.status(400).json({ error: "Select an official menu category", code: "CATEGORY_REQUIRED" }); return;
  }
  const attrsRaw =
    body.categoryAttributes && typeof body.categoryAttributes === "object" && !Array.isArray(body.categoryAttributes)
      ? body.categoryAttributes as Record<string, unknown>
      : {};
  let categoryAttributes: Record<string, unknown> = {};
  let formSchemaVersion = "1.0";
  if (menuCategorySlug && (Object.keys(attrsRaw).length > 0 || body.requireCategoryForm === true)) {
    const validated = validateMarketplaceCategoryForm({
      module: "restaurant",
      categorySlug: menuCategorySlug,
      purpose: "menu_item",
      attributes: {
        name,
        description: String(body.description || ""),
        ingredients: String(body.ingredients || ""),
        allergens: String(body.allergens || ""),
        prepMinutes: Math.max(1, Number(body.prepMinutes) || 20),
        currency,
        priceMinor: toMinorUnits(price, currency),
        defaultAvailable: availableForCustomers,
        ...attrsRaw,
      },
      allowedCurrencies: ["USD", "HTG", "DOP", "CAD", "EUR"],
    });
    if (!validated.ok) {
      res.status(400).json({ error: "Invalid menu category form", code: "CATEGORY_FORM_INVALID", details: validated.errors });
      return;
    }
    categoryAttributes = validated.attributes;
    formSchemaVersion = validated.schemaVersion;
  }
  const [dish] = await db.insert(restaurantDishModelsTable).values({
    restaurantId: id,
    name,
    description: String(body.description || ""),
    photos,
    price,
    priceMinor: toMinorUnits(price, currency),
    currency,
    category: menuCategorySlug || (body.category ? String(body.category) : null),
    ingredients: String(body.ingredients || ""),
    allergens: String(body.allergens || ""),
    prepMinutes: Math.max(1, Number(body.prepMinutes) || 20),
    portionInfo: body.portionInfo ? String(body.portionInfo) : null,
    dietaryTags: Array.isArray(body.dietaryTags) ? body.dietaryTags.map(String) : [],
    defaultAvailable: availableForCustomers,
    categoryAttributes,
    formSchemaVersion,
    ...(availableForCustomers ? startRestaurantItemReviewClockFields() : {}),
  }).returning();
  res.status(201).json({ dish: shapeDishModel(dish) });
});

router.patch("/restaurants/:id/dish-models/:dishId", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const dishId = Number(req.params.dishId);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  if (body.duplicate === true) {
    const [src] = await db.select().from(restaurantDishModelsTable)
      .where(and(eq(restaurantDishModelsTable.id, dishId), eq(restaurantDishModelsTable.restaurantId, id))).limit(1);
    if (!src || src.isDeleted) { res.status(404).json({ error: "Dish not found" }); return; }
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = src;
    const copyAvailable = src.defaultAvailable && (src.photos ?? []).length > 0;
    const copy = await db.transaction(async tx => {
      const [created] = await tx.insert(restaurantDishModelsTable).values({
        ...rest,
        name: `${src.name} (copy)`,
        isDeleted: false,
        ...(copyAvailable
          ? startRestaurantItemReviewClockFields()
          : {
            reviewStatus: "approved",
            reviewSubmittedAt: null,
            autoApproveAt: null,
            rejectionReason: null,
            rejectedAt: null,
            rejectedBy: null,
          }),
      }).returning();
      const groups = await tx.select().from(restaurantDishOptionGroupsTable).where(and(
        eq(restaurantDishOptionGroupsTable.dishModelId, dishId),
        eq(restaurantDishOptionGroupsTable.restaurantId, id),
      ));
      for (const {id: groupId, createdAt: _createdAt, ...group} of groups) {
        const [newGroup] = await tx.insert(restaurantDishOptionGroupsTable)
          .values({...group, dishModelId: created.id}).returning();
        const options = await tx.select().from(restaurantDishOptionsTable).where(and(
          eq(restaurantDishOptionsTable.groupId, groupId), eq(restaurantDishOptionsTable.isDeleted, false),
        ));
        if (options.length) await tx.insert(restaurantDishOptionsTable).values(
          options.map(({id: _optionId, ...o}) => ({...o, groupId: newGroup.id})),
        );
      }
      return created;
    });
    res.status(201).json({ dish: shapeDishModel(copy) }); return;
  }
  if (body.delete === true) {
    await db.update(restaurantDishModelsTable).set({ isDeleted: true }).where(and(
      eq(restaurantDishModelsTable.id, dishId),
      eq(restaurantDishModelsTable.restaurantId, id),
    ));
    res.json({ ok: true }); return;
  }
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of ["name", "description", "category", "ingredients", "allergens", "portionInfo"] as const) {
    if (body[k] != null) patch[k] = String(body[k]);
  }
  const [existingDish] = await db.select().from(restaurantDishModelsTable)
    .where(and(eq(restaurantDishModelsTable.id, dishId), eq(restaurantDishModelsTable.restaurantId, id))).limit(1);
  if (!existingDish || existingDish.isDeleted) { res.status(404).json({ error: "Dish not found" }); return; }
  if (body.currency != null) {
    try {
      // Explicit seller update is treated as verified (UI sent a new currency choice).
      // Amount is NOT converted — only the ISO code changes when seller confirms.
      patch.currency = resolveCurrencyUpdate({
        existingCurrency: existingDish.currency,
        nextCurrency: body.currency,
        publicationCountry: restaurant.country,
        verifiedChange: true,
      });
    } catch (e) {
      if (e instanceof FlexaCurrencyError) {
        res.status(e.http).json({ error: e.detail || e.message, code: e.code });
        return;
      }
      throw e;
    }
  }
  if (body.price != null) {
    const nextPrice = Number(body.price);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      res.status(400).json({ error: "Price must be a valid non-negative number", code: "INVALID_PRICE" });
      return;
    }
    const currencyForMinor = String(patch.currency || existingDish.currency || defaultCurrencyForCountry(restaurant.country));
    patch.price = nextPrice;
    patch.priceMinor = toMinorUnits(nextPrice, currencyForMinor);
  }
  if (body.category != null || body.categoryAttributes != null) {
    const category = String(body.category ?? existingDish.category ?? "").trim().toLowerCase();
    const changed = category !== existingDish.category;
    if (!changed && !isOfficialRestaurantMenuCategory(category)) {
      delete patch.category; // Keep legacy categories readable until explicitly replaced.
    } else {
      if (!isOfficialRestaurantMenuCategory(category)) {
        res.status(400).json({ error: "Unknown menu category", code: "UNKNOWN_CATEGORY" }); return;
      }
      const attrs = body.categoryAttributes ?? (changed ? {} : existingDish.categoryAttributes);
      const dish = { ...existingDish, ...patch };
      const validated = validateMarketplaceCategoryForm({
        module: "restaurant", purpose: "menu_item", categorySlug: category,
        attributes: {
          ...attrs, name: dish.name, description: dish.description ?? "",
          currency: dish.currency, priceMinor: dish.priceMinor, defaultAvailable: dish.defaultAvailable,
          allergens: dish.allergens ?? "", prepMinutes: attrs?.prepMinutes ?? 20,
        },
        allowedCurrencies: ["USD", "HTG", "DOP", "CAD", "EUR"],
      });
      if (!validated.ok) {
        res.status(400).json({ error: "Invalid menu category form", code: "CATEGORY_FORM_INVALID", details: validated.errors }); return;
      }
      patch.category = category;
      patch.categoryAttributes = validated.attributes;
      patch.formSchemaVersion = validated.schemaVersion;
    }
  }

  if (body.prepMinutes != null) {
    const prep = Number(body.prepMinutes);
    if (!Number.isFinite(prep) || prep < 1) {
      res.status(400).json({ error: "Invalid preparation time", code: "INVALID_PREP" });
      return;
    }
    patch.prepMinutes = Math.floor(prep);
  }
  if (Array.isArray(body.photos)) {
    patch.photos = sanitizeRestaurantMediaUrls(body.photos, 8);
  }
  if (Array.isArray(body.dietaryTags)) patch.dietaryTags = body.dietaryTags.map(String);
  if (typeof body.defaultAvailable === "boolean") {
    const nextPhotos = Array.isArray(patch.photos)
      ? (patch.photos as string[])
      : undefined;
    if (body.defaultAvailable) {
      const [existing] = await db.select().from(restaurantDishModelsTable)
        .where(and(eq(restaurantDishModelsTable.id, dishId), eq(restaurantDishModelsTable.restaurantId, id)))
        .limit(1);
      const photos = nextPhotos ?? (existing?.photos as string[] | undefined) ?? [];
      if (!photos.length) {
        res.status(400).json({ error: "At least one food image is required before a dish can be available" });
        return;
      }
    }
    patch.defaultAvailable = body.defaultAvailable;
    if (body.defaultAvailable) {
      const [existing] = await db.select().from(restaurantDishModelsTable)
        .where(and(eq(restaurantDishModelsTable.id, dishId), eq(restaurantDishModelsTable.restaurantId, id)))
        .limit(1);
      if (existing) {
        const photos = nextPhotos ?? (existing.photos as string[] | undefined) ?? [];
        maybeRestartRestaurantItemReview(
          existing,
          patch,
          photos.length > 0,
        );
      }
    }
  }
  const [dish] = await db.update(restaurantDishModelsTable).set(patch as any)
    .where(and(eq(restaurantDishModelsTable.id, dishId), eq(restaurantDishModelsTable.restaurantId, id)))
    .returning();
  res.json({ dish: shapeDishModel(dish) });
});

/* ─── Daily menu ─────────────────────────────────────────────────────────── */

router.post("/restaurants/:id/daily-menu/items", requireAuth, requireSellerModule, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const menuDate = String(req.body?.menuDate || localYmd(restaurant.timezone));
  const title = String(req.body?.title || "");
  let [menu] = await db.select().from(restaurantDailyMenusTable)
    .where(and(eq(restaurantDailyMenusTable.restaurantId, id), eq(restaurantDailyMenusTable.menuDate, menuDate))).limit(1);
  if (!menu) {
    [menu] = await db.insert(restaurantDailyMenusTable).values({ restaurantId: id, menuDate, title }).returning();
  } else if (title) {
    [menu] = await db.update(restaurantDailyMenusTable).set({ title }).where(eq(restaurantDailyMenusTable.id, menu.id)).returning();
  }

  const body = req.body ?? {};
  const itemsIn = Array.isArray(body.items)
    ? body.items
    : (body.name || body.dishModelId != null ? [body] : []);
  if (!itemsIn.length) {
    res.status(400).json({ error: "No menu items provided" }); return;
  }
  const createdItems = [];
  for (const raw of itemsIn.slice(0, 40)) {
    let name = String(raw.name || "").trim();
    let description = String(raw.description || "");
    let photos: string[] = sanitizeRestaurantMediaUrls(raw.photos, 8);
    let price = Number(raw.price);
    let dishModelId: number | null = raw.dishModelId != null ? Number(raw.dishModelId) : null;
    let ingredients = String(raw.ingredients || "");
    let allergens = String(raw.allergens || "");
    let category = raw.category ? String(raw.category) : null;
    if (!category && name) category = resolvePublicDishCategory(null, name, restaurant.country);
    if (dishModelId) {
      const [model] = await db.select().from(restaurantDishModelsTable)
        .where(and(eq(restaurantDishModelsTable.id, dishModelId), eq(restaurantDishModelsTable.restaurantId, id))).limit(1);
      if (!model || model.isDeleted || !model.defaultAvailable || model.reviewStatus === "rejected") {
        res.status(409).json({ error: "Dish unavailable", code: "DISH_UNAVAILABLE" }); return;
      }
      if (model) {
        name = name || model.name;
        description = description || model.description;
        photos = photos.length ? photos : (model.photos ?? []);
        if (!Number.isFinite(price)) price = model.price;
        ingredients = ingredients || model.ingredients;
        allergens = allergens || model.allergens;
        category = category || model.category || resolvePublicDishCategory(model.category, name || model.name, restaurant.country);
      }
      // Prevent duplicate active daily entries for the same template on this service date.
      // Existing historical duplicates are left untouched; we only block new inserts.
      const [dup] = await db.select({ id: restaurantDailyMenuItemsTable.id })
        .from(restaurantDailyMenuItemsTable)
        .where(and(
          eq(restaurantDailyMenuItemsTable.dailyMenuId, menu.id),
          eq(restaurantDailyMenuItemsTable.dishModelId, dishModelId),
        ))
        .limit(1);
      if (dup) {
        res.status(409).json({
          error: "DUPLICATE_DAILY_MENU_ITEM",
          code: "DUPLICATE_DAILY_MENU_ITEM",
          message: "This dish template is already on today's menu for this restaurant.",
          itemId: dup.id,
          menuDate,
        });
        return;
      }
    }
    if (!category) category = resolvePublicDishCategory(null, name, restaurant.country);
    if (!name) {
      res.status(400).json({ error: "Menu item name is required", code: "INVALID_NAME" }); return;
    }
    if (!Number.isFinite(price) || price < 0) {
      res.status(400).json({ error: "Price must be a valid non-negative number", code: "INVALID_PRICE" }); return;
    }
    if (photos.length < 1) {
      res.status(400).json({
        error: "FOOD_PHOTO_REQUIRED",
        message: "Each daily menu item needs at least one food photo before it can be listed.",
      });
      return;
    }
    const availableFrom = String(raw.availableFrom || "").trim();
    const availableUntil = String(raw.availableUntil || "").trim();
    if (parseHm(availableFrom) == null || parseHm(availableUntil) == null) {
      res.status(400).json({
        error: "availableFrom and availableUntil are required as HH:mm in the restaurant timezone",
        code: "INVALID_AVAILABILITY_WINDOW",
      });
      return;
    }
    const portionsRaw = raw.availablePortions != null ? Number(raw.availablePortions) : null;
    if (portionsRaw != null && (!Number.isFinite(portionsRaw) || portionsRaw < 0)) {
      res.status(400).json({ error: "Invalid available quantity", code: "INVALID_QUANTITY" }); return;
    }
    const currency = String(raw.currency || "USD");
    const [item] = await db.insert(restaurantDailyMenuItemsTable).values({
      dailyMenuId: menu.id,
      restaurantId: id,
      dishModelId,
      name,
      description,
      photos,
      price,
      priceMinor: toMinorUnits(price, currency),
      currency,
      category,
      ingredients,
      allergens,
      availablePortions: portionsRaw != null ? Math.floor(portionsRaw) : null,
      soldOut: raw.soldOut === true,
      paused: raw.paused === true,
      availableFrom,
      availableUntil,
      recurringWeekdays: Array.isArray(raw.recurringWeekdays)
        ? raw.recurringWeekdays.map(Number).filter((n: number) => n >= 0 && n <= 6)
        : [],
      acceptsReservations: raw.acceptsReservations !== false,
      ...startRestaurantItemReviewClockFields(),
    }).returning();
    createdItems.push(shapeMenuItem(item, restaurant, menuDate));
  }
  res.status(201).json({
    menuDate,
    items: createdItems,
    item: createdItems[0] ?? null,
  });
});

router.patch("/restaurants/:id/daily-menu/items/:itemId", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const [existing] = await db.select().from(restaurantDailyMenuItemsTable)
    .where(and(
      eq(restaurantDailyMenuItemsTable.id, itemId),
      eq(restaurantDailyMenuItemsTable.restaurantId, id),
    ))
    .limit(1);
  if (!existing) { res.status(404).json({ error: "Menu item not found" }); return; }

  const body = req.body ?? {};
  if (body.delete === true) {
    await db.delete(restaurantDailyMenuItemsTable)
      .where(eq(restaurantDailyMenuItemsTable.id, itemId));
    res.json({ ok: true, deleted: true });
    return;
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (body.availableFrom != null || body.availableUntil != null) {
    const from = String(body.availableFrom ?? existing.availableFrom).trim();
    const until = String(body.availableUntil ?? existing.availableUntil).trim();
    if (parseHm(from) == null || parseHm(until) == null) {
      res.status(400).json({ error: "Invalid availability window", code: "INVALID_AVAILABILITY_WINDOW" });
      return;
    }
    patch.availableFrom = from;
    patch.availableUntil = until;
  }
  if (body.price != null) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      res.status(400).json({ error: "Price must be a valid non-negative number", code: "INVALID_PRICE" });
      return;
    }
    patch.price = price;
    patch.priceMinor = toMinorUnits(price, existing.currency || "USD");
  }
  if (typeof body.soldOut === "boolean") patch.soldOut = body.soldOut;
  if (typeof body.paused === "boolean") patch.paused = body.paused;
  if (typeof body.acceptsReservations === "boolean") patch.acceptsReservations = body.acceptsReservations;
  if (body.availablePortions != null) {
    const portions = Number(body.availablePortions);
    if (!Number.isFinite(portions) || portions < 0) {
      res.status(400).json({ error: "Invalid available quantity", code: "INVALID_QUANTITY" });
      return;
    }
    patch.availablePortions = Math.floor(portions);
  }
  if (Array.isArray(body.recurringWeekdays)) {
    patch.recurringWeekdays = body.recurringWeekdays.map(Number).filter((n: number) => n >= 0 && n <= 6);
  }
  if (Array.isArray(body.photos)) {
    const photos = sanitizeRestaurantMediaUrls(body.photos, 8);
    if (photos.length < 1) {
      res.status(400).json({ error: "FOOD_PHOTO_REQUIRED", message: "At least one food photo is required." });
      return;
    }
    patch.photos = photos;
  }
  for (const k of ["name", "description", "ingredients", "allergens", "category"] as const) {
    if (body[k] != null) patch[k] = String(body[k]);
  }

  const [item] = await db.update(restaurantDailyMenuItemsTable)
    .set(patch as any)
    .where(eq(restaurantDailyMenuItemsTable.id, itemId))
    .returning();
  const [menu] = await db.select().from(restaurantDailyMenusTable)
    .where(eq(restaurantDailyMenusTable.id, item.dailyMenuId))
    .limit(1);
  res.json({ item: shapeMenuItem(item, restaurant, menu?.menuDate || localYmd(restaurant.timezone)) });
});

/* ─── Orders (business-managed delivery; Stripe optional; never Flexa Driver) ─ */

router.post("/restaurants/:id/orders", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!restaurant || !RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status) || restaurant.status === "suspended") {
    res.status(404).json({ error: "Restaurant not found" }); return;
  }
  if (restaurant.vacationMode || restaurant.temporarilyClosed) {
    res.status(409).json({ error: "Restaurant is not accepting orders right now" }); return;
  }
  {
    const hours = await db.select().from(restaurantOpeningHoursTable)
      .where(eq(restaurantOpeningHoursTable.restaurantId, id));
    const openStatus = getRestaurantAvailabilityStatus(hours, restaurant.timezone || "America/Port-au-Prince", new Date(), {
      vacationMode: restaurant.vacationMode,
      temporarilyClosed: restaurant.temporarilyClosed,
    });
    if (openStatus !== "open" && openStatus !== "closing_soon") {
      res.status(409).json({
        error: "Restaurant is closed right now",
        code: "RESTAURANT_CLOSED",
        availabilityStatus: openStatus,
      });
      return;
    }
  }
  if (Number(restaurant.ownerId) === Number(req.userId)) {
    res.status(400).json({ error: "Owners cannot order from their own restaurant" }); return;
  }
  const orderCountry = await getRestaurantCountry(restaurant.country);
  const gate = assertCountryAllowsPublicOps(orderCountry, { businessType: restaurant.businessType });
  if (!gate.ok) {
    res.status(403).json({ error: gate.error, code: gate.code, countryPolicy: orderCountry }); return;
  }
  if (await hasBlockingExpiredOrMissingPermits(restaurant.id, restaurant.country, restaurant.businessType)) {
    res.status(403).json({
      error: "This business cannot accept new orders because a mandatory permit is missing or expired.",
      code: "PERMIT_EXPIRED",
    });
    return;
  }
  const body = req.body ?? {};
  // Hard ban: Flexa Driver must never be attached to restaurant food orders.
  if (body.assignFlexaDriver || body.useFlexaDrivers || body.driverId || body.deliveryJobId) {
    res.status(400).json({
      error: "Flexa Driver cannot transport Flexa Restaurant food orders",
      policy: RESTAURANT_DRIVER_POLICY,
    });
    return;
  }
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : null;
  if (idempotencyKey) {
    const [existing] = await db.select().from(restaurantOrdersTable)
      .where(eq(restaurantOrdersTable.idempotencyKey, idempotencyKey)).limit(1);
    if (existing) {
      if (!matchesRestaurantCheckout(existing, req.userId!, id)) {
        res.status(409).json({ error: "Checkout conflict", code: "CHECKOUT_CONFLICT" });
        return;
      }
      if (["canceled", "cancelled", "rejected", "refunded", "refund_pending"].includes(existing.status)) {
        res.status(409).json({ error: "Order closed", code: "ORDER_CLOSED" });
        return;
      }
      // Resume payment for the same pending order — do not create a duplicate charge.
      const stillNeedsPay =
        existing.customerId === req.userId
        && (existing.paymentStatus === "requires_payment"
          || existing.paymentStatus === "failed"
          || existing.paymentStatus === "processing"
          || existing.status === "pending_payment");
      if (stillNeedsPay && Number(existing.totalMinor) > 0) {
        const payment = await createRestaurantPaymentIntent({
          orderId: existing.id,
          totalMinor: existing.totalMinor,
          currency: existing.currency || "USD",
          customerId: req.userId!,
          restaurantId: id,
          idempotencyKey,
        });
        const [fresh] = await db.select().from(restaurantOrdersTable)
          .where(eq(restaurantOrdersTable.id, existing.id)).limit(1);
        res.json({
          order: fresh ?? existing,
          deduped: true,
          payment: {
            platformCommission: 0,
            platformCommissionMinor: 0,
            clientSecret: payment.clientSecret,
            paymentIntentId: payment.paymentIntentId,
            confirmationPinIssued: true,
            message: RESTAURANT_FULFILLMENT_DISCLAIMER,
            driverPolicy: RESTAURANT_DRIVER_POLICY,
          },
        });
        return;
      }
      res.json({ order: existing, deduped: true });
      return;
    }
  }

  const [delivery] = await db.select().from(restaurantDeliverySettingsTable)
    .where(eq(restaurantDeliverySettingsTable.restaurantId, id)).limit(1);
  const methods = resolveEnabledMethods(delivery);
  const deliveryMethod: RestaurantDeliveryMethod = normalizeDeliveryMethod(
    body.deliveryMethod,
    String(body.fulfillment || "pickup"),
  );
  const fulfillment = deliveryMethod === "pickup" ? "pickup" : "delivery";
  if (deliveryMethod === "pickup" && !methods.pickup) {
    res.status(400).json({ error: "This business is delivery only" }); return;
  }
  if (deliveryMethod === "merchant" && !methods.merchant) {
    res.status(400).json({
      error: delivery?.deliverySuspended ? "Delivery temporarily suspended" : "Merchant delivery is not available",
    });
    return;
  }
  if (deliveryMethod === "flexa") {
    res.status(400).json({
      error: "Flexa Delivery is not available for restaurant food orders yet",
      flexaDeliveryFeatureEnabled: RESTAURANT_FLEXA_DELIVERY_ENABLED,
      policy: RESTAURANT_DRIVER_POLICY,
    });
    return;
  }

  const deliveryAddress = fulfillment === "delivery" ? String(body.deliveryAddress || "").trim() : "";
  if (fulfillment === "delivery" && deliveryAddress.length < 4) {
    res.status(400).json({ error: "Delivery address required" }); return;
  }
  if (fulfillment === "delivery" && !zoneAllowsAddress(delivery?.deliveryZones, deliveryAddress)) {
    res.status(400).json({ error: "Address outside configured delivery zones" }); return;
  }
  if (fulfillment === "delivery" && !isDeliveryWindowOpen(delivery?.deliveryHours as any, new Date(), restaurant.timezone || "America/Port-au-Prince")) {
    res.status(409).json({ error: "Outside delivery hours" }); return;
  }
  const customerLat = body.deliveryLatitude != null ? Number(body.deliveryLatitude) : (body.latitude != null ? Number(body.latitude) : null);
  const customerLng = body.deliveryLongitude != null ? Number(body.deliveryLongitude) : (body.longitude != null ? Number(body.longitude) : null);
  const range = fulfillment === "delivery"
    ? isWithinDeliveryRadius({
      restaurantLat: restaurant.latitude,
      restaurantLng: restaurant.longitude,
      customerLat,
      customerLng,
      radiusKm: delivery?.deliveryRadiusKm,
    })
    : { ok: true, distanceKm: null as number | null };
  if (!range.ok) {
    res.status(400).json({ error: "Address outside delivery radius", distanceKm: range.distanceKm }); return;
  }

  const lines = Array.isArray(body.items) ? body.items : [];
  if (!lines.length) { res.status(400).json({ error: "Cart is empty" }); return; }
  let currency = defaultCurrencyForCountry(restaurant.country);

  try {
    const order = await db.transaction(async (tx: any) => {
      let subtotalMinor = 0;
      const seenCurrencies = new Set<string>();
      const prepared: Array<{
        dailyMenuItemId: number;
        dishModelId: number | null;
        name: string;
        unitPrice: number;
        unitPriceMinor: number;
        quantity: number;
        lineTotal: number;
        lineTotalMinor: number;
        notes: string;
        customizations: Array<Record<string, unknown>>;
      }> = [];

      for (const line of lines.slice(0, 30)) {
        const itemId = Number(line.dailyMenuItemId);
        const qty = Math.min(20, Math.max(1, Math.floor(Number(line.quantity) || 1)));
        const [item] = await tx.select().from(restaurantDailyMenuItemsTable)
          .where(eq(restaurantDailyMenuItemsTable.id, itemId)).limit(1);
        if (!item || item.restaurantId !== id) throw new Error("INVALID_ITEM");
        if (!isPubliclyVisibleModulePublication({ reviewStatus: item.reviewStatus })) {
          throw new Error("NOT_AVAILABLE");
        }
        const [menu] = await tx.select().from(restaurantDailyMenusTable)
          .where(eq(restaurantDailyMenusTable.id, item.dailyMenuId)).limit(1);
        if (!menu || !dishIsOrderableNow(item, restaurant.timezone, menu.menuDate)) {
          throw new Error("NOT_AVAILABLE");
        }
        if (item.soldOut) throw new Error("SOLD_OUT");
        if (item.paused) throw new Error("PAUSED");
        if (!(item.photos ?? []).length) throw new Error("NO_PHOTO");
        const itemCurrency = String(item.currency || currency).toUpperCase();
        seenCurrencies.add(itemCurrency);
        if (seenCurrencies.size > 1) throw new Error("MIXED_CURRENCY");
        currency = itemCurrency;
        if (item.availablePortions != null) {
          // Atomic stock check — prevents concurrent oversell.
          const { rows: stockRows } = await tx.execute(sql`
            UPDATE restaurant_daily_menu_items
               SET sold_count = sold_count + ${qty},
                   sold_out = (sold_count + ${qty}) >= available_portions,
                   updated_at = NOW()
             WHERE id = ${item.id}
               AND restaurant_id = ${id}
               AND sold_out = FALSE
               AND available_portions IS NOT NULL
               AND sold_count + ${qty} <= available_portions
         RETURNING id
          `);
          if (!(stockRows as any[])?.length) throw new Error("INSUFFICIENT");
        }
        // Never trust client prices — always recompute from DB (+ selected option deltas).
        let unitMinor = item.priceMinor || toMinorUnits(item.price, item.currency || currency);
        const customizations: Array<Record<string, unknown>> = [];
        const selected = Array.isArray(line.optionIds) ? line.optionIds.map(Number) : [];
        if (selected.length && (!item.dishModelId || selected.some((v: number) => !Number.isSafeInteger(v) || v <= 0)
            || new Set(selected).size !== selected.length)) throw new Error("OPTION_REQUIRED");
        if (selected.length && item.dishModelId) {
          const { rows: optRows } = await tx.execute(sql`
            SELECT o.id, o.name, o.price_delta_minor, o.sold_out, g.id AS group_id, g.name AS group_name
            FROM restaurant_dish_options o
            JOIN restaurant_dish_option_groups g ON g.id = o.group_id
            WHERE o.id IN (${sql.join(selected.map((v: number) => sql`${v}`), sql`, `)})
              AND g.dish_model_id = ${item.dishModelId}
              AND o.is_deleted = FALSE
          `);
          if (optRows.length !== selected.length) throw new Error("OPTION_REQUIRED");
          for (const o of optRows as any[]) {
            if (o.sold_out) throw new Error("OPTION_SOLD_OUT");
            const delta = Number(o.price_delta_minor) || 0;
            unitMinor += delta;
            customizations.push({
              optionId: o.id,
              groupId: o.group_id,
              name: o.name,
              groupName: o.group_name,
              priceDeltaMinor: delta,
            });
          }
        }
        if (item.dishModelId) {
          const { rows: groups } = await tx.execute(sql`
            SELECT id, required, min_select, max_select
            FROM restaurant_dish_option_groups g
            WHERE dish_model_id = ${item.dishModelId} AND restaurant_id = ${id}
              AND EXISTS (SELECT 1 FROM restaurant_dish_options o WHERE o.group_id = g.id AND NOT o.is_deleted)
          `);
          for (const group of groups as Array<{ id: number; required: boolean; min_select: number; max_select: number }>) {
            const count = customizations.filter((c) => Number(c.groupId) === Number(group.id)).length;
            const min = Math.max(group.required ? 1 : 0, Number(group.min_select) || 0);
            const max = Math.max(min, Number(group.max_select) || 1);
            if (count < min || count > max) throw new Error("OPTION_REQUIRED");
          }
        }
        const lineTotalMinor = unitMinor * qty;
        subtotalMinor += lineTotalMinor;
        prepared.push({
          dailyMenuItemId: item.id,
          dishModelId: item.dishModelId,
          name: item.name,
          unitPrice: fromMinorUnits(unitMinor, currency),
          unitPriceMinor: unitMinor,
          quantity: qty,
          lineTotal: fromMinorUnits(lineTotalMinor, currency),
          lineTotalMinor,
          notes: String(line.notes || "").slice(0, 500),
          customizations,
        });
      }

      let deliveryFeeMinor = 0;
      let merchantDeliveryFeeMinor = 0;
      if (fulfillment === "delivery" && deliveryMethod === "merchant") {
        const minMinor = delivery?.minOrderAmountMinor || toMinorUnits(Number(delivery?.minOrderAmount || 0), currency);
        if (subtotalMinor < minMinor) throw new Error("MIN_ORDER");
        const fee = computeMerchantDeliveryFeeMinor({
          settings: delivery,
          subtotalMinor,
          distanceKm: range.distanceKm,
          currency,
        });
        deliveryFeeMinor = fee.feeMinor;
        merchantDeliveryFeeMinor = fee.feeMinor;
      }
      const totalMinor = subtotalMinor + deliveryFeeMinor;

      const [created] = await tx.insert(restaurantOrdersTable).values({
        restaurantId: id,
        customerId: req.userId!,
        status: "pending_payment",
        fulfillment,
        deliveryMethod,
        subtotal: fromMinorUnits(subtotalMinor, currency),
        deliveryFee: fromMinorUnits(deliveryFeeMinor, currency),
        total: fromMinorUnits(totalMinor, currency),
        subtotalMinor,
        deliveryFeeMinor,
        totalMinor,
        currency,
        specialInstructions: String(body.specialInstructions || "").slice(0, 1000),
        deliveryAddress: fulfillment === "delivery" ? deliveryAddress : null,
        deliveryLatitude: customerLat != null && Number.isFinite(customerLat) ? customerLat : null,
        deliveryLongitude: customerLng != null && Number.isFinite(customerLng) ? customerLng : null,
        distanceKm: range.distanceKm,
        idempotencyKey,
        paymentStatus: "requires_payment",
        usesFlexaDrivers: false,
        platformCommissionMinor: 0,
        merchantDeliveryFeeMinor,
        flexaDeliveryFeeMinor: 0,
        estimatedPrepMinutes: delivery?.estimatedPrepMinutes ?? 30,
        estimatedDeliveryMinutes: fulfillment === "delivery" ? (delivery?.estimatedDeliveryMinutes ?? 45) : null,
        paymentNote: deliveryMethod === "merchant"
          ? `${RESTAURANT_FULFILLMENT_DISCLAIMER} ${deliveryMethodLabel("merchant")}.`
          : RESTAURANT_FULFILLMENT_DISCLAIMER,
      }).returning();

      await tx.insert(restaurantOrderItemsTable).values(
        prepared.map((p) => ({ orderId: created.id, ...p })),
      );
      return created;
    });

    const payment = await createRestaurantPaymentIntent({
      orderId: order.id,
      totalMinor: order.totalMinor,
      currency: order.currency,
      customerId: req.userId!,
      restaurantId: id,
      idempotencyKey,
    });

    await notify(restaurant.ownerId, {
      restaurantId: id,
      type: "new_order",
      title: "New restaurant order",
      body: `Order #${order.id} — ${RESTAURANT_FULFILLMENT_DISCLAIMER}`,
      href: `/restaurant/owner/orders`,
    });
    await notify(req.userId!, {
      restaurantId: id,
      type: "order_placed_pending_payment",
      title: `Order #${order.id}`,
      body: "Complete payment to confirm. Delivery is managed directly by this business.",
      href: "/restaurant/my-orders",
    });

    const [fresh] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, order.id)).limit(1);
    res.status(201).json({
      order: fresh ?? order,
      payment: {
        platformCommission: 0,
        platformCommissionMinor: 0,
        clientSecret: payment.clientSecret,
        paymentIntentId: payment.paymentIntentId,
        confirmationPinIssued: true,
        message: RESTAURANT_FULFILLMENT_DISCLAIMER,
        driverPolicy: RESTAURANT_DRIVER_POLICY,
      },
    });
  } catch (err: any) {
    const code = String(err?.message || err);
    const map: Record<string, [number, string]> = {
      INVALID_ITEM: [400, "Invalid menu item"],
      NOT_AVAILABLE: [409, "Dish is not available now"],
      SOLD_OUT: [409, "Dish is sold out"],
      PAUSED: [409, "Dish is temporarily paused by the restaurant"],
      INSUFFICIENT: [409, "Not enough portions left"],
      MIN_ORDER: [400, "Below minimum order for delivery"],
      NO_PHOTO: [409, "Dish is missing a required food photo"],
      OPTION_SOLD_OUT: [409, "A selected option is sold out"],
      OPTION_REQUIRED: [400, "Choose the required dish options"],
      MIXED_CURRENCY: [409, "Cart items must use one currency"],
    };
    const hit = map[code];
    if (hit) { res.status(hit[0]).json({ error: hit[1] }); return; }
    throw err;
  }
});

router.get("/restaurants/:id/orders", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const orders = await db.select().from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.restaurantId, id))
    .orderBy(desc(restaurantOrdersTable.createdAt))
    .limit(100);
  res.json({
    orders: orders.map((order) => shapeRestaurantOrderForViewer(order, "owner")),
    usesFlexaDrivers: false,
    disclaimer: RESTAURANT_FULFILLMENT_DISCLAIMER,
  });
});

/** Customer confirms pickup/delivery with the business-issued PIN (never Flexa Driver). */
router.post("/restaurants/me/orders/:orderId/confirm-pin", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const orderId = Number(req.params.orderId);
  const pin = String(req.body?.pin || "").trim();
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, order.restaurantId)).limit(1);
  const isCustomer = Number(order.customerId) === Number(req.userId);
  if (!isCustomer && !isStaff(req.user)) {
    res.status(403).json({ error: "Only the customer can confirm this PIN" }); return;
  }
  if (order.paymentStatus !== "paid") {
    res.status(409).json({ error: "Order is not paid" }); return;
  }
  if (!order.confirmationPin || order.confirmationPin !== pin) {
    res.status(403).json({ error: "Invalid confirmation PIN" }); return;
  }
  if (order.pinConfirmedAt) {
    res.status(409).json({ error: "PIN already used for this order" }); return;
  }
  if (!["ready_for_pickup", "out_for_delivery", "delivered"].includes(order.status)) {
    res.status(409).json({ error: "Order is not ready for confirmation" }); return;
  }
  const nextStatus = order.fulfillment === "delivery" || order.deliveryMethod === "merchant" || order.deliveryMethod === "flexa"
    ? "delivered"
    : "completed";
  const [updated] = await db.update(restaurantOrdersTable).set({
    status: nextStatus,
    pinConfirmedAt: new Date(),
    usesFlexaDrivers: false,
    flexaDeliveryFeeMinor: 0,
    updatedAt: new Date(),
  }).where(eq(restaurantOrdersTable.id, orderId)).returning();
  await appendOrderStatusHistory({
    orderId,
    fromStatus: order.status,
    toStatus: nextStatus,
    actorId: req.userId!,
    note: "confirmation_pin",
  });
  await notify(order.customerId, {
    restaurantId: order.restaurantId,
    type: "order_confirmed_pin",
    title: `Order #${orderId} confirmed`,
    body: RESTAURANT_FULFILLMENT_DISCLAIMER,
    href: "/restaurant/my-orders",
  });
  if (restaurant) {
    await notify(restaurant.ownerId, {
      restaurantId: order.restaurantId,
      type: "order_confirmed_pin",
      title: `Order #${orderId} PIN confirmed`,
      body: nextStatus,
      href: "/restaurant/owner/orders",
    });
  }
  res.json({
    order: shapeRestaurantOrderForViewer(updated, "customer"),
    disclaimer: RESTAURANT_FULFILLMENT_DISCLAIMER,
  });
});

router.post("/restaurants/me/orders/:orderId/pay", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const orderId = Number(req.params.orderId);
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  if (Number(order.customerId) !== Number(req.userId)) { res.status(403).json({ error: "Forbidden" }); return; }
  if (order.paymentStatus === "paid") {
    res.json({ order: shapeRestaurantOrderForViewer(order, "customer"), payment: { clientSecret: null } });
    return;
  }
  if (["canceled", "cancelled", "rejected", "refunded"].includes(order.status)) {
    res.status(409).json({ error: "Order closed", code: "ORDER_CLOSED" }); return;
  }
  const payment = await createRestaurantPaymentIntent({
    orderId: order.id,
    totalMinor: order.totalMinor,
    currency: order.currency || "USD",
    customerId: req.userId!,
    restaurantId: order.restaurantId,
    idempotencyKey: order.idempotencyKey,
  });
  const [fresh] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  res.json({
    order: shapeRestaurantOrderForViewer(fresh ?? order, "customer"),
    payment: { clientSecret: payment.clientSecret, paymentIntentId: payment.paymentIntentId },
  });
});

router.post("/restaurants/me/orders/:orderId/refund", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const orderId = Number(req.params.orderId);
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order) { res.status(404).json({ error: "Not found" }); return; }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, order.restaurantId)).limit(1);
  const isOwner = Number(restaurant?.ownerId) === Number(req.userId);
  if (!isOwner && !isStaff(req.user)) {
    res.status(403).json({ error: "Only the business owner or Super Admin may refund" }); return;
  }
  const result = await refundRestaurantOrder(orderId, req.userId!, String(req.body?.reason || ""));
  if (!result.ok) {
    res.status(400).json({ error: result.error || "Refund failed" }); return;
  }
  const [fresh] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  res.json({ order: fresh, ok: true });
});

/* ─── Dish option groups (sizes / toppings / extras) ─────────────────────── */

router.get("/restaurants/:id/dish-models/:dishId/options", requireRestaurantAccess, async (req, res): Promise<void> => {
  const restaurantId = Number(req.params.id);
  const dishId = Number(req.params.dishId);
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, restaurantId)).limit(1);
  if (!restaurant) { res.status(404).json({ error: "Restaurant not found" }); return; }
  if (Number(req.userId) !== Number(restaurant.ownerId) && !isStaff(req.user)
      && (!RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status)
        || !isBusinessCategoryEnabled(await getRestaurantCountry(restaurant.country), restaurant.businessType))) {
    res.status(403).json({ code: "CATEGORY_DISABLED", error: "Restaurant unavailable." }); return;
  }
  const { rows: groups } = await db.execute(sql`
    SELECT id, name, kind, required, min_select, max_select, sort_order
    FROM restaurant_dish_option_groups
    WHERE dish_model_id = ${dishId} AND restaurant_id = ${restaurantId}
    ORDER BY sort_order ASC, id ASC
  `);
  const groupIds = (groups as any[]).map((g) => g.id);
  let options: any[] = [];
  if (groupIds.length) {
    const { rows } = await db.execute(sql`
      SELECT id, group_id, name, price_delta, price_delta_minor, sold_out, allergens, sort_order
      FROM restaurant_dish_options
      WHERE group_id IN (${sql.join(groupIds.map(v => sql`${v}`), sql`, `)}) AND is_deleted = FALSE
      ORDER BY sort_order ASC, id ASC
    `);
    options = rows as any[];
  }
  res.json({
    groups: (groups as any[]).map((g) => ({
      id: g.id,
      name: g.name,
      kind: g.kind,
      required: g.required,
      minSelect: g.min_select,
      maxSelect: g.max_select,
      sortOrder: g.sort_order,
      options: options
        .filter((o) => o.group_id === g.id)
        .map((o) => ({
          id: o.id,
          name: o.name,
          priceDelta: Number(o.price_delta) || 0,
          priceDeltaMinor: Number(o.price_delta_minor) || 0,
          soldOut: !!o.sold_out,
          allergens: o.allergens || "",
        })),
    })),
  });
});

router.post("/restaurants/:id/dish-models/:dishId/option-groups", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const restaurantId = Number(req.params.id);
  const dishId = Number(req.params.dishId);
  const restaurant = await loadOwnerRestaurant(req.userId!, restaurantId);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const [dish] = await db.select().from(restaurantDishModelsTable)
    .where(and(eq(restaurantDishModelsTable.id, dishId), eq(restaurantDishModelsTable.restaurantId, restaurantId)))
    .limit(1);
  if (!dish) { res.status(404).json({ error: "Dish not found" }); return; }
  const body = req.body ?? {};
  const name = String(body.name || "").trim();
  if (name.length < 1) { res.status(400).json({ error: "Name required" }); return; }
  const { rows } = await db.execute(sql`
    INSERT INTO restaurant_dish_option_groups (dish_model_id, restaurant_id, name, kind, required, min_select, max_select, sort_order)
    VALUES (
      ${dishId}, ${restaurantId}, ${name},
      ${String(body.kind || "extra")},
      ${!!body.required},
      ${Math.max(0, Number(body.minSelect) || 0)},
      ${Math.max(1, Number(body.maxSelect) || 1)},
      ${Math.max(0, Number(body.sortOrder) || 0)}
    )
    RETURNING id, name, kind, required, min_select, max_select, sort_order
  `);
  const g = (rows as any[])[0];
  res.status(201).json({
    group: {
      id: g.id,
      name: g.name,
      kind: g.kind,
      required: g.required,
      minSelect: g.min_select,
      maxSelect: g.max_select,
      sortOrder: g.sort_order,
    },
  });
});

router.patch("/restaurants/:id/option-groups/:groupId/options/:optionId", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const restaurantId = Number(req.params.id);
  const groupId = Number(req.params.groupId);
  const optionId = Number(req.params.optionId);
  if (![restaurantId, groupId, optionId].every(v => Number.isSafeInteger(v) && v > 0)
    || typeof req.body?.soldOut !== "boolean") {
    res.status(400).json({error:"Invalid option availability"}); return;
  }
  if (!await loadOwnerRestaurant(req.userId!, restaurantId)) {
    res.status(404).json({error:"Restaurant not found"}); return;
  }
  const {rows} = await db.execute(sql`
    UPDATE restaurant_dish_options o SET sold_out = ${req.body.soldOut}
    FROM restaurant_dish_option_groups g
    WHERE o.group_id = g.id AND g.restaurant_id = ${restaurantId}
      AND g.id = ${groupId} AND o.id = ${optionId} AND o.is_deleted = FALSE
    RETURNING o.id`);
  if (!rows.length) { res.status(404).json({error:"Option not found"}); return; }
  res.json({ok:true});
});

router.post("/restaurants/:id/option-groups/:groupId/options", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const restaurantId = Number(req.params.id);
  const groupId = Number(req.params.groupId);
  const restaurant = await loadOwnerRestaurant(req.userId!, restaurantId);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const { rows: groups } = await db.execute(sql`
    SELECT d.currency FROM restaurant_dish_option_groups g
    JOIN restaurant_dish_models d ON d.id = g.dish_model_id AND d.restaurant_id = g.restaurant_id
    WHERE g.id = ${groupId} AND g.restaurant_id = ${restaurantId} AND d.is_deleted = FALSE LIMIT 1
  `);
  if (!(groups as any[]).length) { res.status(404).json({ error: "Group not found" }); return; }
  const body = req.body ?? {};
  const name = String(body.name || "").trim();
  const delta = Number(body.priceDelta ?? 0);
  if (!Number.isFinite(delta) || delta < 0 || delta > 21474836.47) {
    res.status(400).json({ error: "Invalid option price" }); return;
  }
  const deltaMinor = toMinorUnits(delta, String(groups[0].currency));
  if (!Number.isSafeInteger(deltaMinor) || deltaMinor > 2147483647) {
    res.status(400).json({ error: "Invalid option price" }); return;
  }
  if (!name) { res.status(400).json({ error: "Name required" }); return; }
  const { rows } = await db.execute(sql`
    INSERT INTO restaurant_dish_options (group_id, name, price_delta, price_delta_minor, sold_out, allergens, sort_order)
    VALUES (
      ${groupId}, ${name}, ${delta}, ${deltaMinor},
      ${!!body.soldOut}, ${String(body.allergens || "")}, ${Math.max(0, Number(body.sortOrder) || 0)}
    )
    RETURNING id, name, price_delta, price_delta_minor, sold_out, allergens
  `);
  const o = (rows as any[])[0];
  res.status(201).json({
    option: {
      id: o.id,
      name: o.name,
      priceDelta: Number(o.price_delta) || 0,
      priceDeltaMinor: Number(o.price_delta_minor) || 0,
      soldOut: !!o.sold_out,
      allergens: o.allergens || "",
    },
  });
});

/* ─── Reservations ───────────────────────────────────────────────────────── */

router.post("/restaurants/:id/reservations", requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!restaurant || !RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status)) {
    res.status(404).json({ error: "Restaurant not found" }); return;
  }
  if (restaurant.vacationMode || restaurant.temporarilyClosed) {
    res.status(409).json({ error: "Restaurant is closed" }); return;
  }
  const reservationCountry = await getRestaurantCountry(restaurant.country);
  const reservationGate = assertCountryAllowsPublicOps(reservationCountry, { businessType: restaurant.businessType });
  if (!reservationGate.ok) {
    res.status(403).json({ error: reservationGate.error, code: reservationGate.code }); return;
  }
  if (await hasBlockingExpiredOrMissingPermits(restaurant.id, restaurant.country, restaurant.businessType)) {
    res.status(403).json({ code: "PERMIT_EXPIRED", error: "Mandatory verified permit missing or expired." }); return;
  }
  if (!restaurant.acceptsReservations || !restaurant.acceptsNextDayReservations) {
    res.status(400).json({ error: "This restaurant does not accept advance reservations" }); return;
  }
  const body = req.body ?? {};
  const reservationDate = String(body.reservationDate || addDaysYmd(localYmd(restaurant.timezone), 1));
  const today = localYmd(restaurant.timezone);
  if (reservationDate < today) {
    res.status(400).json({ error: "Reservation date must be today or later" }); return;
  }
  const itemId = Number(body.dailyMenuItemId);
  const [item] = await db.select().from(restaurantDailyMenuItemsTable).where(eq(restaurantDailyMenuItemsTable.id, itemId)).limit(1);
  if (!item || item.restaurantId !== id || !item.acceptsReservations) {
    res.status(400).json({ error: "Dish is not reservable" }); return;
  }
  const qty = Math.min(20, Math.max(1, Math.floor(Number(body.quantity) || 1)));
  const deadlineHours = Number(restaurant.reservationDeadlineHours) || 0;
  if (deadlineHours > 0) {
    const slot = new Date(`${reservationDate}T${String(body.reservationTime || item.availableFrom || "12:00")}:00`);
    if (Number.isFinite(slot.getTime()) && slot.getTime() - Date.now() < deadlineHours * 3600_000) {
      res.status(409).json({ error: "Reservation deadline has passed" }); return;
    }
  }
  const [delivery] = await db.select().from(restaurantDeliverySettingsTable)
    .where(eq(restaurantDeliverySettingsTable.restaurantId, id)).limit(1);
  const currency = item.currency || defaultCurrencyForCountry(restaurant.country) || "USD";
  const charge = reservationCharge({
    fulfillment: body.fulfillment,
    paymentMode: body.paymentMode,
    dishTotalMinor: (item.priceMinor || toMinorUnits(Number(item.price) || 0, currency)) * qty,
    reservationFeeMinor: restaurant.reservationFeeMinor || toMinorUnits(Number(restaurant.reservationFee) || 0, currency),
    quantity: qty,
    deliveryFeeMinor: delivery?.deliveryFeeMinor || toMinorUnits(Number(delivery?.deliveryFee) || 0, currency),
  });
  if (charge.fulfillment === "delivery" && !String(body.deliveryAddress || "").trim()) {
    res.status(400).json({ error: "Delivery address required", code: "DELIVERY_ADDRESS_REQUIRED" }); return;
  }
  const needsPayment = charge.amountMinor > 0;
  const [created] = await db.insert(restaurantReservationsTable).values({
    restaurantId: id,
    customerId: req.userId!,
    dailyMenuItemId: item.id,
    dishName: item.name,
    quantity: qty,
    reservationDate,
    reservationTime: String(body.reservationTime || item.availableFrom),
    fulfillment: charge.fulfillment,
    specialInstructions: String(body.specialInstructions || "").slice(0, 1000),
    deliveryAddress: charge.fulfillment === "delivery" ? String(body.deliveryAddress || "").trim().slice(0, 500) : "",
    paymentMode: charge.paymentMode,
    amountDue: fromMinorUnits(charge.amountMinor, currency),
    amountDueMinor: charge.amountMinor,
    currency,
    paymentStatus: needsPayment ? "requires_payment" : "not_required",
    status: "pending",
  }).returning();
  let payment: { clientSecret: string | null; paymentIntentId: string | null } | null = null;
  if (needsPayment) {
    payment = await createRestaurantReservationPaymentIntent({
      reservationId: created.id,
      totalMinor: charge.amountMinor,
      currency,
      customerId: req.userId!,
      restaurantId: id,
    });
    if (!payment.clientSecret) {
      res.status(502).json({ error: "Payment could not be started", code: "PAYMENT_UNAVAILABLE", reservation: created });
      return;
    }
  }
  await notify(restaurant.ownerId, {
    restaurantId: id,
    type: "new_reservation",
    title: "New reservation",
    body: `${item.name} × ${qty} on ${reservationDate}`,
    href: "/restaurant/owner/reservations",
  });
  res.status(201).json({ reservation: created, payment });
});

router.get("/restaurants/:id/reservations", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const rows = await db.select().from(restaurantReservationsTable)
    .where(eq(restaurantReservationsTable.restaurantId, id))
    .orderBy(desc(restaurantReservationsTable.createdAt))
    .limit(100);
  res.json({ reservations: rows });
});



/* ─── Ratings + dish comments ────────────────────────────────────────────── */

router.post("/restaurants/:id/ratings", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const orderId = Number(req.body?.orderId);
  const stars = Math.round(Number(req.body?.stars));
  if (!Number.isFinite(stars) || stars < 1 || stars > 5) {
    res.status(400).json({ error: "Stars must be 1–5" }); return;
  }
  const [order] = await db.select().from(restaurantOrdersTable).where(eq(restaurantOrdersTable.id, orderId)).limit(1);
  if (!order || order.restaurantId !== id || Number(order.customerId) !== Number(req.userId) || !["completed", "delivered"].includes(order.status)) {
    res.status(400).json({ error: "Completed order required for rating" }); return;
  }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (Number(restaurant?.ownerId) === Number(req.userId)) {
    res.status(400).json({ error: "Owners cannot rate their own restaurant" }); return;
  }
  try {
    const [rating] = await db.insert(restaurantRatingsTable).values({
      restaurantId: id,
      customerId: req.userId!,
      orderId,
      stars,
    }).returning();
    const [{ avg, count }] = await db.select({
      avg: sql<number>`coalesce(avg(${restaurantRatingsTable.stars}), 0)`,
      count: sql<number>`count(*)::int`,
    }).from(restaurantRatingsTable).where(eq(restaurantRatingsTable.restaurantId, id));
    await db.update(restaurantsTable).set({ avgRating: Number(avg), ratingCount: Number(count) })
      .where(eq(restaurantsTable.id, id));
    res.status(201).json({ rating });
  } catch {
    res.status(409).json({ error: "Already rated this order" });
  }
});

router.post("/restaurants/:id/dish-comments", requireAuth, requireRestaurantAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const body = String(req.body?.body || "").trim();
  const orderId = req.body?.orderId != null && req.body?.orderId !== "" ? Number(req.body.orderId) : null;
  const dailyMenuItemId = req.body?.dailyMenuItemId != null ? Number(req.body.dailyMenuItemId) : null;
  let dishModelId = req.body?.dishModelId != null ? Number(req.body.dishModelId) : null;
  if (body.length < 2) { res.status(400).json({ error: "Comment too short" }); return; }
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!restaurant) { res.status(404).json({ error: "Restaurant not found" }); return; }
  if (Number(restaurant.ownerId) === Number(req.userId)) {
    res.status(400).json({ error: "Owners reply to comments instead of posting customer comments" }); return;
  }
  if (dailyMenuItemId) {
    const loaded = await loadVisibleMenuItem(req, res, id, dailyMenuItemId);
    if (!loaded) return;
    dishModelId = loaded.item.dishModelId;
  }
  const completedOrders = await db.select({
    id: restaurantOrdersTable.id,
    status: restaurantOrdersTable.status,
    restaurantId: restaurantOrdersTable.restaurantId,
    customerId: restaurantOrdersTable.customerId,
  }).from(restaurantOrdersTable).where(and(
    eq(restaurantOrdersTable.restaurantId, id),
    eq(restaurantOrdersTable.customerId, req.userId!),
    inArray(restaurantOrdersTable.status, ["completed", "delivered"]),
  ));
  if (!completedOrders.length) {
    res.status(403).json({ error: "Completed order required for dish comments" }); return;
  }
  let linkedOrderId = orderId;
  if (orderId) {
    const order = completedOrders.find((row) => row.id === orderId);
    if (!order) {
      res.status(400).json({ error: "Completed order required for dish comments" }); return;
    }
  } else {
    linkedOrderId = completedOrders[0].id;
  }
  const resolvedDishModelId = Number.isFinite(dishModelId) ? dishModelId : null;
  const resolvedDailyMenuItemId = Number.isFinite(dailyMenuItemId) ? dailyMenuItemId : null;
  if (resolvedDishModelId || resolvedDailyMenuItemId) {
    const orderIds = completedOrders.map((row) => row.id);
    const purchased = await db.select({
      dishModelId: restaurantOrderItemsTable.dishModelId,
      dailyMenuItemId: restaurantOrderItemsTable.dailyMenuItemId,
    }).from(restaurantOrderItemsTable).where(inArray(restaurantOrderItemsTable.orderId, orderIds));
    const boughtDish = purchased.some((item) =>
      (resolvedDishModelId != null && item.dishModelId === resolvedDishModelId)
      || (resolvedDailyMenuItemId != null && item.dailyMenuItemId === resolvedDailyMenuItemId),
    );
    if (!boughtDish) {
      res.status(403).json({ error: "Order this dish before commenting" }); return;
    }
  }
  const priorComments = await db.select({
    id: restaurantDishCommentsTable.id,
    dishModelId: restaurantDishCommentsTable.dishModelId,
    dailyMenuItemId: restaurantDishCommentsTable.dailyMenuItemId,
  }).from(restaurantDishCommentsTable).where(and(
    eq(restaurantDishCommentsTable.restaurantId, id),
    eq(restaurantDishCommentsTable.customerId, req.userId!),
    eq(restaurantDishCommentsTable.isHidden, false),
  ));
  const alreadyCommented = priorComments.some((row) =>
    (resolvedDishModelId != null && row.dishModelId === resolvedDishModelId)
    || (resolvedDailyMenuItemId != null && row.dailyMenuItemId === resolvedDailyMenuItemId)
    || (resolvedDishModelId == null && resolvedDailyMenuItemId == null),
  );
  if (alreadyCommented) {
    res.status(409).json({ error: "You already commented on this dish" }); return;
  }
  const [comment] = await db.insert(restaurantDishCommentsTable).values({
    restaurantId: id,
    customerId: req.userId!,
    orderId: linkedOrderId,
    dishModelId: resolvedDishModelId,
    dailyMenuItemId: resolvedDailyMenuItemId,
    body: body.slice(0, 2000),
  }).returning();
  const [author] = await db.select({ name: usersTable.name, avatar: usersTable.avatar }).from(usersTable)
    .where(eq(usersTable.id, req.userId!)).limit(1);
  res.status(201).json({
    comment: {
      ...comment,
      customerName: publicDisplayName(author?.name),
      customerAvatar: author?.avatar ?? null,
    },
  });
});

router.get("/restaurants/:id/dish-comments", optionalAuth, requireRestaurantAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [restaurant] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!restaurant) { res.status(404).json({ error: "Restaurant not found" }); return; }
  if (Number(req.userId) !== Number(restaurant.ownerId) && !isStaff(req.user)
      && (!RESTAURANT_PUBLIC_LISTING_STATUSES.has(restaurant.status)
        || !isBusinessCategoryEnabled(await getRestaurantCountry(restaurant.country), restaurant.businessType))) {
    res.status(403).json({ code: "CATEGORY_DISABLED", error: "Restaurant unavailable." }); return;
  }
  const dailyMenuItemId = req.query.dailyMenuItemId != null ? Number(req.query.dailyMenuItemId) : null;
  const dishModelId = req.query.dishModelId != null ? Number(req.query.dishModelId) : null;
  const rows = await db.select({
    id: restaurantDishCommentsTable.id,
    restaurantId: restaurantDishCommentsTable.restaurantId,
    customerId: restaurantDishCommentsTable.customerId,
    orderId: restaurantDishCommentsTable.orderId,
    dishModelId: restaurantDishCommentsTable.dishModelId,
    dailyMenuItemId: restaurantDishCommentsTable.dailyMenuItemId,
    body: restaurantDishCommentsTable.body,
    ownerReply: restaurantDishCommentsTable.ownerReply,
    ownerRepliedAt: restaurantDishCommentsTable.ownerRepliedAt,
    createdAt: restaurantDishCommentsTable.createdAt,
    customerName: usersTable.name,
    customerAvatar: usersTable.avatar,
  }).from(restaurantDishCommentsTable)
    .leftJoin(usersTable, eq(usersTable.id, restaurantDishCommentsTable.customerId))
    .where(and(eq(restaurantDishCommentsTable.restaurantId, id), eq(restaurantDishCommentsTable.isHidden, false)))
    .orderBy(desc(restaurantDishCommentsTable.createdAt))
    .limit(100);
  const comments = rows.filter((row) => {
    if (Number.isFinite(dishModelId) && dishModelId) return row.dishModelId === dishModelId || row.dailyMenuItemId === dailyMenuItemId;
    if (Number.isFinite(dailyMenuItemId) && dailyMenuItemId) return row.dailyMenuItemId === dailyMenuItemId;
    return true;
  }).map((row) => ({
    id: row.id,
    restaurantId: row.restaurantId,
    customerId: row.customerId,
    orderId: row.orderId,
    dishModelId: row.dishModelId,
    dailyMenuItemId: row.dailyMenuItemId,
    body: row.body,
    ownerReply: row.ownerReply,
    ownerRepliedAt: row.ownerRepliedAt,
    createdAt: row.createdAt,
    customerName: publicDisplayName(row.customerName),
    customerAvatar: row.customerAvatar,
  }));
  res.json({ comments });
});

router.post("/restaurants/:id/dish-comments/:commentId/reply", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const commentId = Number(req.params.commentId);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const reply = String(req.body?.ownerReply || "").trim().slice(0, 2000);
  const [updated] = await db.update(restaurantDishCommentsTable).set({
    ownerReply: reply,
    ownerRepliedAt: new Date(),
  }).where(and(
    eq(restaurantDishCommentsTable.id, commentId),
    eq(restaurantDishCommentsTable.restaurantId, id),
  )).returning();
  res.json({ comment: updated });
});

/* ─── Reports + admin ────────────────────────────────────────────────────── */

router.post("/restaurants/:id/reports", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || "").trim();
  const allowed = ["unsafe_food", "spoiled", "hygiene", "misleading_photo", "wrong_ingredients", "allergens", "fraud", "non_delivery", "comment", "other"];
  if (!allowed.includes(reason)) { res.status(400).json({ error: "Invalid reason" }); return; }
  const [report] = await db.insert(restaurantReportsTable).values({
    restaurantId: id,
    reporterId: req.userId!,
    reason,
    details: String(req.body?.details || "").slice(0, 4000),
    dishCommentId: req.body?.dishCommentId != null ? Number(req.body.dishCommentId) : null,
    orderId: req.body?.orderId != null ? Number(req.body.orderId) : null,
  }).returning();
  res.status(201).json({ report: { id: report.id, status: report.status } });
});

/* ─── Super Admin: Country Availability & compliance ─────────────────────── */

router.get("/admin/restaurants/countries", requireAuth, requireSuperAdmin, async (_req, res) => {
  const countries = await listRestaurantCountries();
  res.json({
    defaultDeny: true,
    legalDisclaimer:
      "Operational country flags do not eliminate legal responsibilities of Flexa Technology LLC or food businesses.",
    countries,
  });
});

router.put("/admin/restaurants/countries/:countryCode", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const countryCode = String(req.params.countryCode || "");
  const body = req.body ?? {};
  if (!countryCode.trim()) {
    res.status(400).json({ error: "countryCode is required" });
    return;
  }
  if ((!isRestaurantMarketCleared(countryCode) && body.enabled === true)
      || (!isHomeKitchenMarketAllowed(countryCode) && body.homeKitchensEnabled === true)) {
    res.status(403).json({ code: "REGULATORY_REVIEW_REQUIRED", error: "Market/category is not cleared for this release." }); return;
  }
  // Never auto-approve: explicit status + enabled required from Super Admin.
  if (body.status === "approved" && body.enabled === true && !String(body.regulatoryReviewNotes || "").trim() && !body.approvalDocumentUrl) {
    res.status(400).json({
      error: "Documented regulatory review notes or an approval document URL is required before public activation.",
    });
    return;
  }
  try {
    const row = await upsertRestaurantCountry({
      countryCode,
      countryName: body.countryName ? String(body.countryName) : undefined,
      status: body.status,
      enabled: body.enabled,
      restaurantsEnabled: body.restaurantsEnabled,
      foodTrucksEnabled: body.foodTrucksEnabled,
      homeKitchensEnabled: body.homeKitchensEnabled,
      cateringEnabled: body.cateringEnabled,
      requiredLicensesNote: body.requiredLicensesNote != null ? String(body.requiredLicensesNote) : undefined,
      foodSafetyRequirementsNote: body.foodSafetyRequirementsNote != null ? String(body.foodSafetyRequirementsNote) : undefined,
      regulatoryReviewNotes: body.regulatoryReviewNotes != null ? String(body.regulatoryReviewNotes) : undefined,
      approvalDocumentUrl: body.approvalDocumentUrl != null ? String(body.approvalDocumentUrl) : undefined,
      suspensionReason: body.suspensionReason != null ? String(body.suspensionReason) : undefined,
    } as any, req.userId!);
    await logAdminAction(req, {
      actionType: "restaurant_country_update",
      actionCategory: "system",
      description: `Restaurant country ${countryCode} updated (status=${body.status ?? "unchanged"}, enabled=${String(body.enabled)})`,
      targetType: "restaurant_country",
      targetName: countryCode,
      afterState: row,
      riskLevel: body.enabled ? "high" : "medium",
    });
    res.json({ country: row });
  } catch (err) {
    req.log?.error?.({ err, countryCode }, "upsertRestaurantCountry failed");
    res.status(500).json({
      error: "Internal server error",
      detail: String((err as Error)?.message ?? "").slice(0, 200) || undefined,
    });
  }
});

router.get("/admin/restaurants/countries/:countryCode/jurisdictions", requireAuth, requireSuperAdmin, async (req, res) => {
  const rows = await listJurisdictions(String(req.params.countryCode || ""));
  res.json({ jurisdictions: rows });
});

router.put("/admin/restaurants/countries/:countryCode/jurisdictions", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  if (!body.name || !body.level) {
    res.status(400).json({ error: "level and name are required" }); return;
  }
  const jurisdictions = await upsertJurisdiction({
    countryCode: String(req.params.countryCode || ""),
    level: String(body.level),
    name: String(body.name),
    status: body.status ? String(body.status) : undefined,
    enabled: body.enabled,
    restaurantsEnabled: body.restaurantsEnabled,
    foodTrucksEnabled: body.foodTrucksEnabled,
    homeKitchensEnabled: body.homeKitchensEnabled,
    requiredLicensesNote: body.requiredLicensesNote != null ? String(body.requiredLicensesNote) : undefined,
    regulatoryReviewNotes: body.regulatoryReviewNotes != null ? String(body.regulatoryReviewNotes) : undefined,
    suspensionReason: body.suspensionReason != null ? String(body.suspensionReason) : null,
  }, req.userId!);
  res.json({ jurisdictions });
});

router.get("/admin/restaurants/countries/:countryCode/requirements", requireAuth, requireSuperAdmin, async (req, res) => {
  const requirements = await listComplianceRequirements(String(req.params.countryCode || ""));
  res.json({ requirements });
});

router.post("/admin/restaurants/countries/:countryCode/requirements", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  if (!body.requirementKey || !body.label) {
    res.status(400).json({ error: "requirementKey and label are required" }); return;
  }
  const row = await upsertComplianceRequirement({
    countryCode: String(req.params.countryCode || ""),
    businessType: body.businessType ? String(body.businessType) : "*",
    requirementKey: String(body.requirementKey),
    label: String(body.label),
    required: body.required !== false,
    notes: body.notes != null ? String(body.notes) : "",
  }, req.userId!);
  res.status(201).json({ requirement: row });
});

router.get("/admin/restaurants/regulatory-audit", requireAuth, requireSuperAdmin, async (req, res) => {
  const logs = await listRegulatoryAuditLogs(Number(req.query.limit) || 100);
  res.json({ logs });
});

router.get("/admin/restaurants/dashboard", requireAuth, requireSuperAdmin, async (req, res) => {
  const country = String(req.query.country || "").trim();
  const scope = country ? restaurantCountryEqualsSql(restaurantsTable.country, country) : undefined;
  const [counts] = await db.select({
    total: sql<number>`count(*)::int`,
    active: sql<number>`count(*) filter (where ${restaurantsTable.status} = 'published')::int`,
    newRegistrations: sql<number>`count(*) filter (where ${restaurantsTable.createdAt} > now() - interval '7 days')::int`,
    identityApproved: sql<number>`count(*) filter (where ${restaurantsTable.identityStatus} = 'verified')::int`,
    pendingVerification: sql<number>`count(*) filter (where ${restaurantsTable.identityStatus} = 'pending_review')::int`,
    rejected: sql<number>`count(*) filter (where ${restaurantsTable.status} = 'rejected' OR ${restaurantsTable.identityStatus} = 'rejected')::int`,
    suspended: sql<number>`count(*) filter (where ${restaurantsTable.status} = 'suspended')::int`,
  }).from(restaurantsTable).where(scope);
  const [menuCounts] = await db.select({
    totalMenuItems: sql<number>`count(*)::int`,
  }).from(restaurantDailyMenuItemsTable).innerJoin(restaurantsTable,eq(restaurantDailyMenuItemsTable.restaurantId,restaurantsTable.id)).where(scope);
  const [reportCounts] = await db.select({
    totalReports: sql<number>`count(*)::int`,
  }).from(restaurantReportsTable).leftJoin(restaurantsTable,eq(restaurantReportsTable.restaurantId,restaurantsTable.id)).where(scope);
  const [orders] = await db.select({total:sql<number>`count(*)::int`}).from(restaurantOrdersTable).innerJoin(restaurantsTable,eq(restaurantOrdersTable.restaurantId,restaurantsTable.id)).where(scope);
  res.json({
    dashboard: {
      totalRestaurants: counts?.total ?? 0,
      active: counts?.active ?? 0,
      newRegistrations: counts?.newRegistrations ?? 0,
      identityApproved: counts?.identityApproved ?? 0,
      pendingVerification: counts?.pendingVerification ?? 0,
      rejected: counts?.rejected ?? 0,
      suspended: counts?.suspended ?? 0,
      totalMenuItems: menuCounts?.totalMenuItems ?? 0,
      totalOrders: orders?.total ?? 0,
      totalRestaurantReports: reportCounts?.totalReports ?? 0,
    },
  });
});

// Read-only drilldowns share the dashboard's exact country selection and role.
router.get("/admin/restaurants/records/:kind", requireAuth, requireSuperAdmin, async (req, res) => {
  const country = String(req.query.country || "").trim();
  const q = String(req.query.q || "").trim().slice(0, 100);
  const scope = country ? restaurantCountryEqualsSql(restaurantsTable.country, country) : undefined;
  const limit = 30;
  const page = Math.max(1, Math.min(10000, Number(req.query.page) || 1));
  const offset = (page - 1) * limit;
  const kind = req.params.kind;
  const search = q ? ilike(restaurantsTable.name, '%' + q + '%') : undefined;
  if (kind === "menu") {
    const rows = await db.select({id:restaurantDailyMenuItemsTable.id,restaurantId:restaurantsTable.id,name:restaurantDailyMenuItemsTable.name,restaurant:restaurantsTable.name,country:restaurantsTable.country,price:restaurantDailyMenuItemsTable.price,currency:restaurantDailyMenuItemsTable.currency,status:restaurantDailyMenuItemsTable.reviewStatus,photos:restaurantDailyMenuItemsTable.photos})
      .from(restaurantDailyMenuItemsTable).innerJoin(restaurantsTable,eq(restaurantDailyMenuItemsTable.restaurantId,restaurantsTable.id))
      .where(and(scope,q?or(search,ilike(restaurantDailyMenuItemsTable.name,'%'+q+'%')):undefined))
      .orderBy(desc(restaurantDailyMenuItemsTable.id)).offset(offset).limit(limit+1);
    res.json({rows:rows.slice(0,limit),hasMore:rows.length>limit}); return;
  }
  if (kind === "orders") {
    const rows=await db.select({id:restaurantOrdersTable.id,restaurantId:restaurantsTable.id,restaurant:restaurantsTable.name,country:restaurantsTable.country,price:restaurantOrdersTable.total,currency:restaurantOrdersTable.currency,status:restaurantOrdersTable.status})
      .from(restaurantOrdersTable).innerJoin(restaurantsTable,eq(restaurantOrdersTable.restaurantId,restaurantsTable.id))
      .where(and(scope,search)).orderBy(desc(restaurantOrdersTable.id)).offset(offset).limit(limit+1);
    res.json({rows:rows.slice(0,limit),hasMore:rows.length>limit}); return;
  }
  if (kind === "reports") {
    const rows=await db.select({id:restaurantReportsTable.id,restaurantId:restaurantsTable.id,restaurant:restaurantsTable.name,country:restaurantsTable.country,name:restaurantReportsTable.reason,status:restaurantReportsTable.status})
      .from(restaurantReportsTable).leftJoin(restaurantsTable,eq(restaurantReportsTable.restaurantId,restaurantsTable.id))
      .where(and(scope,q?or(search,ilike(restaurantReportsTable.reason,'%'+q+'%')):undefined))
      .orderBy(desc(restaurantReportsTable.id)).offset(offset).limit(limit+1);
    res.json({rows:rows.slice(0,limit),hasMore:rows.length>limit}); return;
  }
  res.status(400).json({error:"Unknown record type"});
});

router.get("/admin/restaurants", requireAuth, requireSuperAdmin, async (req, res) => {
  // Super Admin list: never apply customer country isolation or distance radius.
  const q = String(req.query.q || "").trim();
  const status = parseRestaurantAdminStatusFilter(String(req.query.status || "").trim());
  const identityStatus = String(req.query.identityStatus || "").trim();
  const country = String(req.query.country || "").trim();
  const businessTypeRaw = String(req.query.businessType || req.query.category || "").trim();
  const businessType = businessTypeRaw ? String(businessTypeRaw).toLowerCase().replace(/-/g, "_") : "";
  const conds = [];
  if (q) {
    conds.push(or(
      ilike(restaurantsTable.name, `%${q}%`),
      ilike(restaurantsTable.city, `%${q}%`),
      ilike(restaurantsTable.country, `%${q}%`),
    )!);
  }
  if (status) conds.push(sql`lower(${restaurantsTable.status}) = ${status}`);
  if (identityStatus) conds.push(eq(restaurantsTable.identityStatus, identityStatus));
  if (req.query.recent === "1") conds.push(sql`${restaurantsTable.createdAt} > now() - interval '7 days'`);
  if (req.query.rejected === "1") conds.push(or(eq(restaurantsTable.status,"rejected"),eq(restaurantsTable.identityStatus,"rejected"))!);
  if (country) conds.push(restaurantCountryEqualsSql(restaurantsTable.country, country));
  if (businessType && businessType !== "all") {
    conds.push(sql`lower(replace(${restaurantsTable.businessType}, '-', '_')) = ${businessType}`);
  }
  const where = conds.length ? and(...conds) : undefined;
  const rows = await db.select().from(restaurantsTable)
    .where(where)
    .orderBy(desc(restaurantsTable.updatedAt))
    .limit(500);
  const ownerIds = [...new Set(rows.map((r) => r.ownerId))];
  const owners = ownerIds.length
    ? await db.select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      country: usersTable.country,
    }).from(usersTable).where(inArray(usersTable.id, ownerIds))
    : [];
  const ownerById = Object.fromEntries(owners.map((o) => [o.id, o]));
  const menuCounts = rows.length
    ? await db.select({
      restaurantId: restaurantDishModelsTable.restaurantId,
      count: sql<number>`count(*)::int`,
    }).from(restaurantDishModelsTable)
      .where(inArray(restaurantDishModelsTable.restaurantId, rows.map((r) => r.id)))
      .groupBy(restaurantDishModelsTable.restaurantId)
    : [];
  const menuById = Object.fromEntries(menuCounts.map((m) => [m.restaurantId, m.count]));
  res.json({
    restaurants: rows.map((r) => ({
      ...shapePublicRestaurant(r),
      ownerName: ownerById[r.ownerId]?.name ?? null,
      ownerEmail: ownerById[r.ownerId]?.email ?? null,
      menuItemCount: menuById[r.id] ?? 0,
      registrationDate: r.createdAt.toISOString(),
    })),
  });
});

router.get("/admin/restaurants/identity/pending", requireAuth, requireSuperAdmin, async (req, res) => {
  const country = String(req.query.country || "").trim();
  const scope = country ? sql`exists (select 1 from ${restaurantsTable} where ${restaurantsTable.id} = ${restaurantIdentityVerificationsTable.restaurantId} and ${restaurantCountryEqualsSql(restaurantsTable.country,country)})` : undefined;
  const rows = await db.select().from(restaurantIdentityVerificationsTable)
    .where(and(eq(restaurantIdentityVerificationsTable.status, "pending_review"),scope))
    .orderBy(desc(restaurantIdentityVerificationsTable.createdAt))
    .limit(100);
  const restaurantIds = [...new Set(rows.map((r: typeof restaurantIdentityVerificationsTable.$inferSelect) => r.restaurantId))];
  const restaurants = restaurantIds.length
    ? await db.select({ id: restaurantsTable.id, name: restaurantsTable.name }).from(restaurantsTable)
      .where(inArray(restaurantsTable.id, restaurantIds))
    : [];
  const nameById = Object.fromEntries(restaurants.map((r: { id: number; name: string }) => [r.id, r.name]));
  res.json({
    submissions: rows.map((r: typeof restaurantIdentityVerificationsTable.$inferSelect) => ({
      ...publicIdentityStatus(r),
      restaurantName: nameById[r.restaurantId] ?? null,
      documentFrontUrl: `/api/restaurants/identity/document?key=${encodeURIComponent(r.documentFrontKey)}`,
      documentBackUrl: r.documentBackKey
        ? `/api/restaurants/identity/document?key=${encodeURIComponent(r.documentBackKey)}`
        : null,
      selfieUrl: `/api/restaurants/identity/document?key=${encodeURIComponent(r.selfieKey)}`,
    })),
  });
});

router.patch("/admin/restaurants/identity/:idvId/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const idvId = Number(req.params.idvId);
  const decision = String(req.body?.decision || "");
  if (!["verified", "rejected"].includes(decision)) {
    res.status(400).json({ error: "decision must be verified or rejected" }); return;
  }
  const [row] = await db.select().from(restaurantIdentityVerificationsTable)
    .where(eq(restaurantIdentityVerificationsTable.id, idvId)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  const rejectionReason = decision === "rejected" ? String(req.body?.rejectionReason || "Documents unclear") : null;
  await db.update(restaurantIdentityVerificationsTable).set({
    status: decision,
    rejectionReason,
    reviewedBy: req.userId!,
    reviewedAt: new Date(),
  }).where(eq(restaurantIdentityVerificationsTable.id, idvId));
  await db.update(restaurantsTable).set({
    identityStatus: decision,
    identityRejectionReason: rejectionReason,
  }).where(eq(restaurantsTable.id, row.restaurantId));
  await db.insert(restaurantModerationLogsTable).values({
    restaurantId: row.restaurantId,
    actorId: req.userId!,
    action: `identity_${decision}`,
    details: rejectionReason || "approved",
  });
  await logAdminAction(req, {
    actionType: `restaurant_identity_${decision}`,
    actionCategory: "moderation",
    description: `Restaurant #${row.restaurantId} identity ${decision}${rejectionReason ? `: ${rejectionReason}` : ""}`,
    targetType: "restaurant",
    targetId: row.restaurantId,
    afterState: { identityStatus: decision },
    riskLevel: decision === "verified" ? "high" : "medium",
  });
  await notify(row.userId, {
    restaurantId: row.restaurantId,
    type: "identity_decision",
    title: decision === "verified" ? "Restaurant identity verified" : "Restaurant identity rejected",
    body: rejectionReason || "You can publish after food safety onboarding.",
  });
  {
    const [restaurant] = await db
      .select({ name: restaurantsTable.name, ownerId: restaurantsTable.ownerId })
      .from(restaurantsTable)
      .where(eq(restaurantsTable.id, row.restaurantId))
      .limit(1);
    void notifyRestaurantReview({
      ownerId: restaurant?.ownerId ?? row.userId,
      restaurantId: row.restaurantId,
      businessName: restaurant?.name || "Restaurant",
      kind: "identity",
      event: decision === "verified" ? "approved" : "rejected",
      actorId: req.userId!,
      reason: rejectionReason,
    });
  }
  res.json({ ok: true });
});


router.get("/admin/restaurants/:id", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(404).json({ error: "Not found" }); return;
  }
  const [row] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  const [owner] = await db.select({
    id: usersTable.id,
    name: usersTable.name,
    email: usersTable.email,
    country: usersTable.country,
    phone: usersTable.phone,
    kycStatus: sql<string>`kyc_status`,
  }).from(usersTable).where(eq(usersTable.id, row.ownerId)).limit(1);
  const identity = await latestIdentityForRestaurant(id);
  const dishes = await db.select().from(restaurantDishModelsTable)
    .where(eq(restaurantDishModelsTable.restaurantId, id))
    .orderBy(desc(restaurantDishModelsTable.updatedAt))
    .limit(100);
  const reports = await db.select().from(restaurantReportsTable)
    .where(eq(restaurantReportsTable.restaurantId, id))
    .orderBy(desc(restaurantReportsTable.createdAt))
    .limit(50);
  const moderation = await db.select().from(restaurantModerationLogsTable)
    .where(eq(restaurantModerationLogsTable.restaurantId, id))
    .orderBy(desc(restaurantModerationLogsTable.createdAt))
    .limit(50);
  res.json({
    restaurant: shapePublicRestaurant(row),
    owner: owner ?? null,
    identity: identity
      ? {
          ...publicIdentityStatus(identity),
          documentFrontUrl: identity.reusedMarketKyc
            ? null
            : `/api/restaurants/identity/document?key=${encodeURIComponent(identity.documentFrontKey)}`,
          documentBackUrl: identity.documentBackKey && !identity.reusedMarketKyc
            ? `/api/restaurants/identity/document?key=${encodeURIComponent(identity.documentBackKey)}`
            : null,
          selfieUrl: identity.reusedMarketKyc
            ? null
            : `/api/restaurants/identity/document?key=${encodeURIComponent(identity.selfieKey)}`,
        }
      : null,
    menu: dishes.map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      currency: d.currency,
      photos: d.photos ?? [],
      available: !d.isDeleted && d.defaultAvailable !== false,
      isDeleted: d.isDeleted,
      category: d.category,
    })),
    reports,
    moderationHistory: moderation,
  });
});

router.patch("/admin/restaurants/:id/identity/revoke", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || "Identity approval revoked").slice(0, 1000);
  const [row] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  const prev = row.identityStatus;
  await db.update(restaurantsTable).set({
    identityStatus: "unverified",
    identityRejectionReason: reason,
    status: row.status === "published" ? "pending_verification" : row.status,
    publishedAt: row.status === "published" ? null : row.publishedAt,
  }).where(eq(restaurantsTable.id, id));
  const identity = await latestIdentityForRestaurant(id);
  if (identity) {
    await db.update(restaurantIdentityVerificationsTable).set({
      status: "rejected",
      rejectionReason: reason,
      reviewedBy: req.userId!,
      reviewedAt: new Date(),
    }).where(eq(restaurantIdentityVerificationsTable.id, identity.id));
  }
  await db.insert(restaurantModerationLogsTable).values({
    restaurantId: id,
    actorId: req.userId!,
    action: "identity_revoked",
    details: JSON.stringify({ reason, previousStatus: prev, newStatus: "unverified" }),
  });
  await logAdminAction(req, {
    actionType: "restaurant_identity_revoke",
    actionCategory: "moderation",
    description: `Revoked restaurant #${id} identity (${row.name}): ${reason}`,
    targetType: "restaurant",
    targetId: id,
    targetName: row.name,
    beforeState: { identityStatus: prev },
    afterState: { identityStatus: "unverified" },
    riskLevel: "high",
  });
  await notify(row.ownerId, {
    restaurantId: id,
    type: "identity_decision",
    title: "Identity approval revoked",
    body: reason,
    href: `/restaurant/owner?rid=${id}`,
  });
  res.json({ ok: true, identityStatus: "unverified" });
});

router.patch("/admin/restaurants/:id/identity/request-documents", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || "Please upload clearer identity documents").slice(0, 1000);
  const [row] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  await db.update(restaurantsTable).set({
    identityStatus: "rejected",
    identityRejectionReason: reason,
  }).where(eq(restaurantsTable.id, id));
  await db.insert(restaurantModerationLogsTable).values({
    restaurantId: id,
    actorId: req.userId!,
    action: "identity_request_documents",
    details: reason,
  });
  await logAdminAction(req, {
    actionType: "restaurant_identity_request_documents",
    actionCategory: "moderation",
    description: `Requested updated documents for restaurant #${id} (${row.name})`,
    targetType: "restaurant",
    targetId: id,
    targetName: row.name,
    riskLevel: "low",
  });
  await notify(row.ownerId, {
    restaurantId: id,
    type: "identity_decision",
    title: "New identity documents requested",
    body: reason,
    href: `/restaurant/owner/identity?rid=${id}`,
  });
  res.json({ ok: true });
});

router.patch("/admin/restaurants/:id/visibility", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const action = String(req.body?.action || "").toLowerCase();
  const reason = String(req.body?.reason || "").slice(0, 1000);
  const allowed = new Set(["hide", "restore", "remove", "reactivate"]);
  if (!allowed.has(action)) {
    res.status(400).json({ error: "action must be hide|restore|remove|reactivate" }); return;
  }
  const [row] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  const prev = row.status;
  const patch: Partial<typeof restaurantsTable.$inferInsert> = { updatedAt: new Date() };
  if (action === "hide") {
    patch.temporarilyClosed = true;
  } else if (action === "restore" || action === "reactivate") {
    if (!isBusinessCategoryEnabled(await getRestaurantCountry(row.country), row.businessType)
        || await hasBlockingExpiredOrMissingPermits(id, row.country, row.businessType)) {
      res.status(403).json({ code: "COMPLIANCE_REQUIRED", error: "Country, category or mandatory permit is not cleared." }); return;
    }
    patch.temporarilyClosed = false;
    patch.status = prev === "suspended" || prev === "closed" ? "pending_verification" : prev;
    if (action === "reactivate" && prev === "suspended") {
      patch.status = "pending_verification";
      patch.suspendedAt = null;
      patch.suspensionReason = null;
      patch.identityStatus = row.identityStatus === "suspended" ? "verified" : row.identityStatus;
    }
  } else if (action === "remove") {
    // Soft delete — preserve orders / financial records.
    patch.status = "closed";
    patch.publishedAt = null;
    patch.temporarilyClosed = true;
  }
  const [updated] = await db.update(restaurantsTable).set(patch).where(eq(restaurantsTable.id, id)).returning();
  await db.insert(restaurantModerationLogsTable).values({
    restaurantId: id,
    actorId: req.userId!,
    action: `restaurant_${action}`,
    details: JSON.stringify({ reason, previousStatus: prev, newStatus: updated.status }),
  });
  await logAdminAction(req, {
    actionType: `restaurant_visibility_${action}`,
    actionCategory: "moderation",
    description: `Restaurant #${id} visibility -> ${action}${reason ? `: ${reason}` : ""}`,
    targetType: "restaurant",
    targetId: id,
    targetName: updated.name,
    beforeState: { status: prev, temporarilyClosed: row.temporarilyClosed },
    afterState: { status: updated.status, temporarilyClosed: updated.temporarilyClosed },
    riskLevel: action === "remove" ? "high" : "medium",
  });
  await notify(updated.ownerId, {
    restaurantId: id,
    type: "moderation",
    title: `Restaurant ${action}`,
    body: reason || `Status updated (${action})`,
    href: `/restaurant/owner?rid=${id}`,
  });
  res.json({ restaurant: shapePublicRestaurant(updated) });
});

router.patch("/admin/restaurants/:id/menu-items/:itemId", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const restaurantId = Number(req.params.id);
  const itemId = Number(req.params.itemId);
  const action = String(req.body?.action || "").toLowerCase();
  const reason = String(req.body?.reason || "").slice(0, 1000);
  if (!["hide", "remove", "restore", "edit"].includes(action)) {
    res.status(400).json({ error: "action must be hide|remove|restore|edit" }); return;
  }
  const [dish] = await db.select().from(restaurantDishModelsTable)
    .where(and(
      eq(restaurantDishModelsTable.id, itemId),
      eq(restaurantDishModelsTable.restaurantId, restaurantId),
    )).limit(1);
  if (!dish) { res.status(404).json({ error: "Menu item not found" }); return; }
  const patch: Partial<typeof restaurantDishModelsTable.$inferInsert> = { updatedAt: new Date() };
  if (action === "hide") {
    patch.defaultAvailable = false;
  }
  if (action === "restore") {
    patch.defaultAvailable = true;
    patch.isDeleted = false;
  }
  if (action === "remove") {
    // Soft delete — keep price/history for orders.
    patch.isDeleted = true;
    patch.defaultAvailable = false;
  }
  if (action === "edit") {
    if (req.body?.name) patch.name = String(req.body.name).slice(0, 120);
    if (req.body?.description != null) patch.description = String(req.body.description).slice(0, 2000);
    if (req.body?.price != null || req.body?.basePrice != null) {
      patch.price = Number(req.body.price ?? req.body.basePrice);
      patch.priceMinor = toMinorUnits(patch.price, dish.currency || "USD");
    }
  }
  const [updated] = await db.update(restaurantDishModelsTable).set(patch)
    .where(eq(restaurantDishModelsTable.id, itemId)).returning();
  await db.insert(restaurantModerationLogsTable).values({
    restaurantId,
    actorId: req.userId!,
    action: `menu_item_${action}`,
    details: JSON.stringify({
      itemId,
      reason,
      previousAvailable: dish.defaultAvailable,
      previousDeleted: dish.isDeleted,
    }),
  });
  await logAdminAction(req, {
    actionType: `restaurant_menu_item_${action}`,
    actionCategory: "listing",
    description: `Restaurant #${restaurantId} menu item #${itemId} (${dish.name}) -> ${action}`,
    targetType: "restaurant_dish",
    targetId: itemId,
    targetName: dish.name,
    beforeState: { defaultAvailable: dish.defaultAvailable, isDeleted: dish.isDeleted },
    afterState: { defaultAvailable: updated.defaultAvailable, isDeleted: updated.isDeleted },
    riskLevel: action === "remove" ? "medium" : "low",
  });
  res.json({ item: updated });
});

router.patch("/admin/restaurants/:id/application", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || "").trim().toLowerCase();
  const allowed = new Set([
    "under_review",
    "additional_info_required",
    "approved",
    "published",
    "rejected",
    "suspended",
  ]);
  if (!allowed.has(decision)) {
    res.status(400).json({ error: "Invalid application decision" }); return;
  }
  const [row] = await db.select().from(restaurantsTable).where(eq(restaurantsTable.id, id)).limit(1);
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  if (decision === "published" || decision === "approved") {
    let identityOk = isLocalIdentityVerified(row.identityStatus);
    if (!identityOk) {
      const prior = await userHasVerifiedIdentity(row.ownerId);
      if (prior.ok) {
        await db.update(restaurantsTable).set({
          identityStatus: "verified",
          identityRejectionReason: null,
        }).where(eq(restaurantsTable.id, id));
        identityOk = true;
      }
    }
    if (!identityOk) {
      res.status(400).json({ error: "Identity must be verified before approval" }); return;
    }
    if (!row.foodSafetyCompleted) {
      res.status(400).json({ error: "Food safety onboarding required before approval" }); return;
    }
    if (!row.foodResponsibilityAcceptedAt) {
      res.status(400).json({ code: "MERCHANT_ACK_REQUIRED", error: "Food business responsibility acknowledgment is required." }); return;
    }
    const countryRow = await getRestaurantCountry(row.country);
    if (!isBusinessCategoryEnabled(countryRow, row.businessType)) {
      res.status(403).json({
        error: "Business country must be Approved and enabled before public activation.",
        code: "COUNTRY_NOT_APPROVED",
        countryPolicy: countryRow,
      });
      return;
    }
  }
  if ((decision === "published" || decision === "approved") &&
      await hasBlockingExpiredOrMissingPermits(id, row.country, row.businessType)) {
    res.status(403).json({ code: "PERMIT_EXPIRED", error: "Mandatory verified permit missing or expired." }); return;
  }
  const note = String(req.body?.note || req.body?.reason || "").slice(0, 1000);
  const patch: Partial<typeof restaurantsTable.$inferInsert> = {
    status: decision === "approved" ? "published" : decision,
    updatedAt: new Date(),
  };
  if (decision === "published" || decision === "approved") {
    Object.assign(patch, approveModuleReviewFields());
    patch.status = "published";
    patch.publishedAt = patch.publishedAt ?? new Date();
    patch.suspendedAt = null;
    patch.suspensionReason = null;
  }
  if (decision === "rejected") {
    Object.assign(patch, rejectModuleReviewFields({
      reason: note || "Rejected by admin",
      rejectedBy: req.userId!,
    }));
    patch.publishedAt = null;
  }
  if (decision === "suspended") {
    patch.suspendedAt = new Date();
    patch.suspensionReason = note || "Suspended by admin";
  }
  const [updated] = await db.update(restaurantsTable).set(patch).where(eq(restaurantsTable.id, id)).returning();
  await db.insert(restaurantModerationLogsTable).values({
    restaurantId: id,
    actorId: req.userId!,
    action: `application_${decision}`,
    details: note || decision,
  });
  await logAdminAction(req, {
    actionType: `restaurant_application_${decision}`,
    actionCategory: "moderation",
    description: `Restaurant #${id} (${updated.name}) application -> ${decision}`,
    targetType: "restaurant",
    targetId: id,
    targetName: updated.name,
    beforeState: { status: row.status },
    afterState: { status: updated.status },
    riskLevel: decision === "suspended" ? "high" : "medium",
  });
  await notify(updated.ownerId, {
    restaurantId: id,
    type: "application_decision",
    title: `Restaurant application → ${decision}`,
    body: note || `Status updated to ${decision}`,
    href: "/restaurant/owner",
  });
  if (decision === "published" || decision === "approved") {
    void notifyRestaurantReview({
      ownerId: updated.ownerId,
      restaurantId: id,
      businessName: updated.name,
      kind: "publication",
      event: "approved",
      actorId: req.userId!,
    });
  } else if (decision === "rejected") {
    void notifyRestaurantReview({
      ownerId: updated.ownerId,
      restaurantId: id,
      businessName: updated.name,
      kind: "publication",
      event: "rejected",
      actorId: req.userId!,
      reason: note || null,
    });
  } else if (decision === "under_review") {
    void notifyRestaurantReview({
      ownerId: updated.ownerId,
      restaurantId: id,
      businessName: updated.name,
      kind: "publication",
      event: "pending",
      actorId: req.userId!,
    });
  }
  res.json({ restaurant: shapePublicRestaurant(updated) });
});

router.patch("/admin/restaurants/:id/suspend", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || "Under investigation").slice(0, 1000);
  const [updated] = await db.update(restaurantsTable).set({
    status: "suspended",
    identityStatus: "suspended",
    suspendedAt: new Date(),
    suspensionReason: reason,
  }).where(eq(restaurantsTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Not found" }); return; }
  await db.insert(restaurantModerationLogsTable).values({
    restaurantId: id,
    actorId: req.userId!,
    action: "suspend",
    details: reason,
  });
  await logAdminAction(req, {
    actionType: "restaurant_suspend",
    actionCategory: "moderation",
    description: `Suspended restaurant #${id} (${updated.name}): ${reason}`,
    targetType: "restaurant",
    targetId: id,
    targetName: updated.name,
    afterState: { status: "suspended", identityStatus: "suspended" },
    riskLevel: "high",
  });
  await notify(updated.ownerId, {
    restaurantId: id,
    type: "suspended",
    title: "Restaurant suspended",
    body: reason,
  });
  res.json({ restaurant: shapePublicRestaurant(updated) });
});

router.get("/restaurants/:id/stats", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const restaurant = await loadOwnerRestaurant(req.userId!, id);
  if (!restaurant) { res.status(404).json({ error: "Not found" }); return; }
  const [orderStats] = await db.select({
    total: sql<number>`count(*)::int`,
    pending: sql<number>`count(*) filter (where ${restaurantOrdersTable.status} = 'pending')::int`,
    completed: sql<number>`count(*) filter (where ${restaurantOrdersTable.status} = 'completed')::int`,
    cancelled: sql<number>`count(*) filter (where ${restaurantOrdersTable.status} = 'cancelled')::int`,
  }).from(restaurantOrdersTable).where(eq(restaurantOrdersTable.restaurantId, id));
  const [resStats] = await db.select({
    upcoming: sql<number>`count(*) filter (where ${restaurantReservationsTable.status} in ('pending','confirmed','preparing','ready'))::int`,
  }).from(restaurantReservationsTable).where(eq(restaurantReservationsTable.restaurantId, id));
  res.json({
    stats: {
      ...orderStats,
      upcomingReservations: resStats?.upcoming ?? 0,
      avgRating: restaurant.avgRating,
      ratingCount: restaurant.ratingCount,
      profileViews: restaurant.profileViews,
      platformCommission: 0,
    },
  });
});


export default router;
