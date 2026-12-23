import { verifiedListingPhotos } from "../lib/verifiedListingPhotos";
import { marketLimitPayload } from "../lib/webPlans";
import { contactOnlyError, hasContactOnlyListing } from "../lib/contactOnlyCheckout";
import { createHash } from "node:crypto";
import { Router } from "express";
import { db, listingsTable, usersTable, categoriesTable, favoritesTable, boostsTable, transactionsTable, promoCodesTable, promoCodeUsesTable, sellerPayoutAccountsTable, listingViewsTable, promoWalletTable, offersTable, promoPurchaseCommissionsTable, searchHistoryTable, boostDailyImpressionsTable, notificationsTable, walletTransactionsTable, commentsTable, commentLikesTable, conversationsTable, reviewsTable, deliveriesTable, followsTable } from "@workspace/db";
import { eq, and, desc, gt, gte, lte, ilike, sql, or, isNull, inArray, ne } from "drizzle-orm";

import { alias } from "drizzle-orm/pg-core";
import { requireAuth, optionalAuth, requireNotRestricted, hasRole, isAdminAccessSuspended } from "../middlewares/auth";
import { requireListingPublicationAccess } from "../middlewares/listingPublicationAccess";
import { CreateListingBody, UpdateListingBody, BoostListingBody } from "@workspace/api-zod";
import {
  validateSellerCurrency,
  defaultCurrencyForCountry,
  FlexaCurrencyError,
} from "../lib/flexaCurrency";
import { resolveListingDeliveryMethod } from "../lib/listingDeliveryPolicy";
import { computeProximity, scoreToLevel, buildProximitySql, buildDistanceSql, type GeoUser } from "../lib/geoRanking";
import { isPubliclyDiscoverable } from "../lib/productEligibility";
import { evaluateProductVerification } from "../lib/productVerification";
import { isStripeOnlySale } from "../lib/usSellerPayoutPolicy";
import { requireNewSalePayout, NEW_SALE_PAYOUT_ERROR } from "../lib/newSalePayoutPolicy";
import { quoteForListing } from "../lib/commission";
import { getDisplayRate } from "../lib/exchange-rate";
import { extractWasabiKey, getWasabiPresignedUrl } from "../lib/s3";
import { deductWalletHybrid } from "./wallet";
import { sendPushToUser } from "../lib/push";
import { sendExpoPushToUser, sendNewOrderAlertsForSeller } from "../lib/expo-push";
import { emitListingEngagement } from "../lib/socketServer";
import { queueNewListingPush } from "../lib/listing-notifications";
import { cleanListingImages, hasUsableListingImage, keepPublicListingsWithPhotos, listingHasUsableImageSql } from "../lib/listingMedia";
import {
  isQaListing,
  publicListingNotQaSql,
  publicSellerPhone,
  trimListingText,
} from "../lib/publicListingHygiene";
import { enqueueListingHeroImageEval } from "../lib/marketHeroImageEval";
import { getEmergencyBlock } from "../lib/emergencyControls";
import {
  canonicalizeListingVideoUrl,
  normalizedVideoStorageKey,
} from "../lib/boostVideoAsset";
import { assertCanActivateMarketListing } from "../lib/marketQuota";
import { resolveSellerEntitlement } from "../lib/sellerPlans";
import {
  derivePromaxViewerGroup,
  deriveLegacyPromaxGroup,
  getPromaxOrderMetadataForHour,
  isActiveBoost,
  isActiveVip,
  paginateLegacyPage,
  pinPromaxFreshItems,
  orderPromaxItems,
  scopePromaxSnapshotGroups,
  type PromaxGroup,
} from "../lib/promaxRotation";
import {
  buildBoostGpsFix,
  isInterstitialEligibleForGeoPlaces,
} from "../lib/boostDelivery";
import {
  BOOST_IMPRESSIONS_PER_USD,
  isUndefinedTableError,
  isWithinPromaxDailyBudget,
  matchesPromaxAudience,
} from "../lib/promaxBoostGating";
import {
  calculateInterestDecay,
  calculateRecommendationScore,
  clampFeedLimit,
  decodeFeedCursor,
  diversifyProducts,
  encodeFeedCursor,
  escapeIlikePattern,
  injectFreshExploration,
  mixHomePicks,
  parseFeedMode,
  RECOMMENDATION_WEIGHTS,
  scoreSearchRelevance,
  sortPersonalizedRank,
  whyThisProductReasons,
} from "../lib/personalizedFeed";
import { logger } from "../lib/logger";
import {
  enqueueListingMedia,
  filterPublicMediaUrls,
  isMediaPubliclyAllowed,
} from "../lib/mediaReviewService";
import { notifySellerListingModeration } from "../lib/listingModerationNotify";
import { recordListingModerationEvent } from "../lib/listingModerationEvents";
import { syncAdminReviewQueueNotice } from "../lib/adminReviewQueueNotice";
import { startListingAiReviewClock } from "../lib/listingAiAutoReview";
import {
  getAdminScopeCities,
  hasGlobalCountryAdminScope,
  listingInAdminScope,
  parseAdminCountries,
} from "../lib/adminScope";
import {
  canonicalizeMarketplaceCountry,
  listingCountryMatchesViewer,
  marketplaceCountrySqlCondition,
} from "../lib/marketplaceCountryEligibility";

/** First Home page: weave brand-new same-country listings so every shopper sees them. */
async function pinSameCountryFreshOnDiscoveryPage<T extends { id: number }>(
  pageListings: T[],
  opts: {
    pageNum: number;
    limitNum: number;
    marketCountry: string | null;
    formatFresh: (
      row: {
        listings: typeof listingsTable.$inferSelect;
        users: typeof usersTable.$inferSelect | null;
        categories: typeof categoriesTable.$inferSelect | null;
        subcategories: typeof subcategoriesTable.$inferSelect | null;
      },
    ) => Promise<T>;
  },
): Promise<T[]> {
  if (opts.pageNum !== 1 || !opts.marketCountry || opts.limitNum < 1) {
    return pageListings;
  }
  const since = new Date(Date.now() - 7 * 86_400_000);
  const freshRows = await db
    .select({
      listings: listingsTable,
      users: usersTable,
      categories: categoriesTable,
      subcategories: subcategoriesTable,
    })
    .from(listingsTable)
    .innerJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(
      and(
        eq(listingsTable.status, "available"),
        eq(listingsTable.moderationStatus, "approved"),
        listingHasUsableImageSql(),
        publicListingNotQaSql(),
        or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0))!,
        marketplaceCountrySqlCondition(listingsTable.country, opts.marketCountry) as any,
        sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended','archived','deleted','rejected','sold','draft')`,
        gte(listingsTable.createdAt, since),
      ),
    )
    .orderBy(desc(listingsTable.createdAt), desc(listingsTable.id))
    .limit(8);

  if (!freshRows.length) return pageListings;
  const formatted = await Promise.all(freshRows.map((row) => opts.formatFresh(row)));
  const fresh = keepPublicListingsWithPhotos(formatted as Array<T & { images?: unknown }>) as T[];
  return injectFreshExploration(pageListings, fresh, {
    maxFresh: 4,
    limit: opts.limitNum,
    pinCount: 0,
  });
}

const CITIES_BY_COUNTRY: Record<string, string[]> = {
  Haiti: ["Port-au-Prince","Cap-Haïtien","Pétion-Ville","Delmas","Carrefour","Jacmel","Les Cayes","Gonaïves","Jérémie","Port-de-Paix"],
  USA: ["New York, NY","Brooklyn, NY","Queens, NY","Los Angeles, CA","Miami, FL","Orlando, FL","Boston, MA","Chicago, IL","Houston, TX","Atlanta, GA","Washington, DC","Philadelphia, PA","Newark, NJ"],
  "Dominican Republic": ["Santo Domingo","Santiago","La Romana","Punta Cana","San Pedro de Macorís","Higüey","Puerto Plata","Bávaro"],
  Canada: ["Montréal, QC","Toronto, ON","Ottawa, ON","Vancouver, BC","Calgary, AB","Edmonton, AB","Québec, QC","Mississauga, ON","Laval, QC"],
  Mexico: ["Ciudad de México","Mexico City","Guadalajara","Monterrey","Cancún","Tijuana","Puebla","Mérida","León"],
  Brazil: ["São Paulo","Rio de Janeiro","Brasília","Salvador","Belo Horizonte","Fortaleza","Curitiba","Recife"],
  Chile: ["Santiago","Valparaíso","Viña del Mar","Concepción","Antofagasta","La Serena","Temuco","Iquique"],
};
const LOCAL_DELIVERY_METHODS = new Set(["motorcycle", "car", "bus", "self_delivery"]);

const STATE_BY_CITY: Record<string, string> = {
  "Port-au-Prince": "Ouest", "Pétion-Ville": "Ouest", "Delmas": "Ouest", "Carrefour": "Ouest",
  "Cap-Haïtien": "Nord", "Gonaïves": "Artibonite", "Les Cayes": "Sud",
  "Jérémie": "Grand'Anse", "Jacmel": "Sud-Est", "Port-de-Paix": "Nord-Ouest",
  "New York, NY": "New York", "Brooklyn, NY": "New York", "Queens, NY": "New York",
  "Los Angeles, CA": "California", "Miami, FL": "Florida", "Orlando, FL": "Florida",
  "Boston, MA": "Massachusetts", "Chicago, IL": "Illinois", "Houston, TX": "Texas",
  "Atlanta, GA": "Georgia", "Washington, DC": "District of Columbia",
  "Philadelphia, PA": "Pennsylvania", "Newark, NJ": "New Jersey",
  "Santo Domingo": "Distrito Nacional", "Santiago": "Santiago",
  "La Romana": "La Romana", "Punta Cana": "La Altagracia", "Higüey": "La Altagracia", "Bávaro": "La Altagracia",
  "Puerto Plata": "Puerto Plata", "San Pedro de Macorís": "San Pedro de Macorís",
  "Toronto, ON": "Ontario", "Ottawa, ON": "Ontario", "Mississauga, ON": "Ontario",
  "Montréal, QC": "Quebec", "Laval, QC": "Quebec", "Québec, QC": "Quebec",
  "Vancouver, BC": "British Columbia", "Calgary, AB": "Alberta", "Edmonton, AB": "Alberta",
  "Ciudad de México": "Ciudad de México", "Mexico City": "Ciudad de México",
  "Guadalajara": "Jalisco", "Monterrey": "Nuevo León", "Puebla": "Puebla",
  "Tijuana": "Baja California", "Cancún": "Quintana Roo", "Mérida": "Yucatán", "León": "Guanajuato",
  "São Paulo": "São Paulo", "Rio de Janeiro": "Rio de Janeiro", "Brasília": "Distrito Federal",
  "Salvador": "Bahia", "Fortaleza": "Ceará", "Belo Horizonte": "Minas Gerais",
  "Curitiba": "Paraná", "Recife": "Pernambuco",
  "Santiago de Chile": "Metropolitana de Santiago",
  "Valparaíso": "Valparaíso", "Viña del Mar": "Valparaíso",
  "Concepción": "Biobío", "La Serena": "Coquimbo",
  "Antofagasta": "Antofagasta", "Temuco": "Araucanía", "Iquique": "Tarapacá",
  // Santiago is shared between DR ("Santiago" province) and Chile; Chile cities tagged as "Santiago, Chile"
  "Santiago, Chile": "Metropolitana de Santiago",
};

import { resolveDominicanCheckout } from "../lib/dominicanFulfillment";

const router = Router();

const subcategoriesTable = alias(categoriesTable, "subcategories");
function excludeBlockedSellers(conditions: any[], viewerId?: number | null): void {
  if (viewerId) conditions.push(sql`NOT EXISTS (SELECT 1 FROM user_blocks ub WHERE ub.blocker_id = ${viewerId} AND ub.blocked_id = ${listingsTable.sellerId})`);
}

function toStreamingVideoUrl(url: string): string {
  if (!url.includes("res.cloudinary.com") || !url.includes("/video/upload/")) {
    return url;
  }
  const [prefix, afterUpload] = url.split("/video/upload/");
  const parts = afterUpload.split("/");
  // Drop any pre-existing transformation segment(s) so we never (a) stack a
  // duplicate transform on URLs that already carry vc_h264,f_mp4 nor (b) keep the
  // faststart flag - this Cloudinary account returns HTTP 400 for that flag, so the
  // video never loads (the feed then shows a frozen poster with no sound).
  // Cloudinary always places transforms BEFORE the version marker (v123...), with the
  // asset folder/filename AFTER it, so cutting at the version is unambiguous.
  const versionIdx = parts.findIndex(p => /^v\d+$/.test(p));
  let assetPath: string;
  if (versionIdx >= 0) {
    assetPath = parts.slice(versionIdx).join("/");
  } else {
    // No version marker: conservatively strip only leading segments that are
    // unmistakably transform specs (token lists like "vc_h264,f_mp4" / "fl_faststart").
    const isTransform = (s: string) =>
      /^[a-z]{1,3}_/.test(s) && s.split(",").every(t => /^[a-z]{1,3}_/.test(t));
    while (parts.length > 1 && isTransform(parts[0])) parts.shift();
    assetPath = parts.join("/");
  }
  // vc_h264 + f_mp4 -> force H.264/MP4 for cross-browser playback (HEVC/MOV from iOS).
  // ac_aac           -> KEEP the audio track; a video-only re-encode silently drops sound.
  return `${prefix}/video/upload/vc_h264,ac_aac,f_mp4/${assetPath}`;
}

/** Returns the full country-scope list for a scoped admin from JWT fields. */
function getAdminScopeCountriesList(user: any): string[] {
  if (!user || user.isSuperAdmin || hasGlobalCountryAdminScope(user)) return [];
  const parsedCountries = parseAdminCountries(user);
  if (parsedCountries.length > 0) {
    return parsedCountries.map((c) => canonicalizeMarketplaceCountry(c) ?? c);
  }
  if (user.adminScopeCountry) {
    return [canonicalizeMarketplaceCountry(user.adminScopeCountry) ?? user.adminScopeCountry];
  }
  return [];
}

/** Resolve storefront browsing country (explicit manual pick beats registration country). */
function resolveStorefrontQueryCountry(
  req: any,
  rawQueryCountry: unknown,
): string | null {
  const requested = canonicalizeMarketplaceCountry(
    typeof rawQueryCountry === "string" ? rawQueryCountry : "",
  );
  if (requested) return requested;
  if (req.userId) {
    return canonicalizeMarketplaceCountry(req.user?.country);
  }
  return null;
}

function buildSameCountryGeoUser(user: any, targetCountry: string | null | undefined): GeoUser | null {
  if (!user) return null;
  if (targetCountry && !listingCountryMatchesViewer(user.country, targetCountry)) {
    return null;
  }
  return {
    country: user.country ?? null,
    state: user.state ?? null,
    neighborhood: user.neighborhood ?? null,
    location: user.location ?? null,
    latitude: user.latitude ?? null,
    longitude: user.longitude ?? null,
  };
}

/** Appends country-scope conditions without allowing scoped admins to widen access. */
function enforceAdminCountryScope(conditions: any[], user: any, country?: string): void {
  const isSuperAdmin = user?.isSuperAdmin;
  const canonicalCountry = canonicalizeMarketplaceCountry(country);
  // Super admin and global-country admin may select any one country or omit it
  // to see every country. Global-country access does not grant Super Admin.
  if (isSuperAdmin || hasGlobalCountryAdminScope(user)) {
    if (canonicalCountry) conditions.push(marketplaceCountrySqlCondition(listingsTable.country, canonicalCountry) as any);
    return;
  }

  const list = getAdminScopeCountriesList(user);
  if (canonicalCountry) {
    // The UI only offers assigned countries, but the API must enforce the
    // same boundary in case a caller tampers with the query parameter.
    conditions.push(list.some((c) => listingCountryMatchesViewer(c, canonicalCountry))
      ? marketplaceCountrySqlCondition(listingsTable.country, canonicalCountry) as any
      : sql`false`);
  } else {
    if (list.length === 1) conditions.push(marketplaceCountrySqlCondition(listingsTable.country, list[0]) as any);
    else if (list.length > 1) {
      conditions.push(or(...list.map((c) => marketplaceCountrySqlCondition(listingsTable.country, c))) as any);
    }
    else conditions.push(sql`false`);
  }

  // Country is only the first layer of an admin scope.  Department/city
  // assignments use the same SCOPE_OPTIONS city lists as user scope checks.
  const scopedCities = getAdminScopeCities(user);
  if (user.adminScopeCity) {
    conditions.push(or(
      eq(listingsTable.city!, user.adminScopeCity),
      and(isNull(listingsTable.city), eq(listingsTable.location, user.adminScopeCity)),
    ) as any);
  } else if (user.adminScopeDepartment) {
    if (scopedCities.length === 0) {
      conditions.push(sql`false`);
    } else {
      conditions.push(or(
        inArray(listingsTable.city!, scopedCities),
        and(isNull(listingsTable.city), inArray(listingsTable.location, scopedCities)),
      ) as any);
    }
  }
}

/** Matches the admin-list visibility rules for destructive listing actions. */
function listingInDestructiveAdminScope(user: any, listing: typeof listingsTable.$inferSelect): boolean {
  if (user?.isSuperAdmin) return true;

  const countries = parseAdminCountries(user);
  if (countries.length > 0) {
    if (!listing.country || !countries.includes(listing.country)) return false;
  } else if (user?.adminScopeCountry && listing.country !== user.adminScopeCountry) {
    return false;
  }

  const targetCity = listing.city || listing.location;
  if (user?.adminScopeCity) return targetCity === user.adminScopeCity;
  if (user?.adminScopeDepartment) {
    const scopedCities = getAdminScopeCities(user);
    return scopedCities.length > 0 && !!targetCity && scopedCities.includes(targetCity);
  }

  // Admin accounts without an explicit geographic assignment are global in
  // the admin listing query, so the action guard must use the same boundary.
  return true;
}

async function formatListing(
  listing: typeof listingsTable.$inferSelect,
  seller: typeof usersTable.$inferSelect,
  cat: { name: string; slug: string; icon: string } | null,
  subcat: { name: string; slug: string } | null,
  user?: GeoUser | null,
  precomputed?: {
    distanceKm?: number | null;
    proximityLevel?: string | null;
    promaxGroup?: PromaxGroup | null;
    promaxPosition?: number | null;
    /** When true, return unapproved media (owner/staff preview). */
    includeUnapprovedMedia?: boolean;
  } | null,
) {
  let distanceKm: number | null = precomputed?.distanceKm ?? null;
  let proximityLevel: string = precomputed?.proximityLevel ?? "unknown";
  if (user && (!precomputed || precomputed.proximityLevel == null)) {
    const p = computeProximity(user, listing);
    distanceKm = p.distanceKm;
    proximityLevel = p.level;
  }
  const nearYou = proximityLevel === "neighborhood" || proximityLevel === "city" ||
    (distanceKm !== null && distanceKm <= 15);

  const includeUnapproved = !!precomputed?.includeUnapprovedMedia;

  let resolvedBoostVideoUrl: string | null = null;
    if (listing.boostVideoUrl) {
      const boostAllowed = includeUnapproved || await isMediaPubliclyAllowed(listing.boostVideoUrl);
      if (boostAllowed) {
        const _vRaw = listing.boostVideoUrl.startsWith("http")
          ? listing.boostVideoUrl
          : ("/api/storage/objects/" + listing.boostVideoUrl.replace(/^\/objects\//, ""));
        const _vKey = extractWasabiKey(_vRaw);
        if (_vKey) {
          resolvedBoostVideoUrl = `/api/storage/video-stream?key=${encodeURIComponent(_vKey)}`;
        }
        if (!resolvedBoostVideoUrl) resolvedBoostVideoUrl = toStreamingVideoUrl(_vRaw);
      }
    }
  const cleanedImages = cleanListingImages(listing.images);
  const publicImages = includeUnapproved
    ? cleanedImages
    : await filterPublicMediaUrls(cleanedImages);
  let publicListingVideoUrl: string | null = null;
  if (listing.listingVideoUrl && (includeUnapproved || await isMediaPubliclyAllowed(listing.listingVideoUrl))) {
    const raw = listing.listingVideoUrl.startsWith("http") || listing.listingVideoUrl.startsWith("/api/")
      ? listing.listingVideoUrl
      : `/api/storage/objects/${listing.listingVideoUrl.replace(/^\/objects\//, "")}`;
    const key = extractWasabiKey(raw);
    publicListingVideoUrl = key
      ? `/api/storage/video-stream?key=${encodeURIComponent(key)}`
      : toStreamingVideoUrl(raw);
  }
  let sellerAvatarOut: string | null = seller.avatar ?? null;
  if (sellerAvatarOut && !includeUnapproved) {
    const avatarOk = await isMediaPubliclyAllowed(sellerAvatarOut);
    if (!avatarOk) sellerAvatarOut = null;
  }
      return {
    id: listing.id,
    title: trimListingText(listing.title),
    description: listing.description,
    price: listing.price,
    currency: (listing.currency ?? "USD") as "USD" | "HTG" | "DOP",
    category: cat?.name ?? "Other",
    categorySlug: cat?.slug ?? "other",
    categoryIcon: cat?.icon ?? null,
    subcategory: subcat?.name ?? null,
    subcategorySlug: subcat?.slug ?? null,
    condition: listing.condition,
    location: listing.location,
    city: listing.city ?? null,
    state: listing.state ?? null,
    neighborhood: listing.neighborhood ?? null,
    country: listing.country ?? null,
    latitude: listing.latitude ?? null,
    longitude: listing.longitude ?? null,
    distanceKm,
    proximityLevel,
    nearYou,
    // Strip known external placeholder service URLs that return orange/styled
    // "No Image" images — these load successfully so onError never fires,
    // leaving them visible in the gallery instead of our neutral fallback.
    // Unapproved media versions are also stripped until review completes.
    images: publicImages,
    status: listing.status,
    isBoosted: listing.isBoosted,
    isFeatured: listing.isFeatured,
    boostExpiresAt: listing.boostExpiresAt?.toISOString() ?? null,
    promaxGroup: precomputed?.promaxGroup ?? null,
    promaxPosition: precomputed?.promaxPosition ?? null,
    boostVideoUrl: resolvedBoostVideoUrl,
    boostAudience: listing.isBoosted
      ? {
          country: listing.boostAudienceCountry ?? null,
          state: listing.boostAudienceState ?? null,
          city: listing.boostAudienceCity ?? null,
          cities: listing.boostAudienceCities ?? null,
          neighborhood: listing.boostAudienceNeighborhood ?? null,
          radiusKm: listing.boostAudienceRadiusKm ?? null,
        }
      : null,
    stockQuantity: listing.stockQuantity ?? null,
    itemSize: listing.itemSize ?? null,
    listingVideoUrl: publicListingVideoUrl,
    viewCount: listing.viewCount,
    favoriteCount: listing.favoriteCount,
    sharesCount: listing.sharesCount,
    sellerId: listing.sellerId,
    sellerName: seller.name,
    sellerAvatar: sellerAvatarOut,
    sellerRating: seller.rating,
    sellerIsVerified: seller.isVerified,
    sellerPhone: publicSellerPhone(seller.phone, {
      listing: {
        subcategorySlug: subcat?.slug ?? null,
        subcategory: subcat?.name ?? null,
        categorySlug: cat?.slug ?? null,
        category: cat?.name ?? null,
      },
    }),
    sellerSubscriptionPlan: (() => {
      const plan = seller.subscriptionPlan ?? "basic";
      const expired = seller.subscriptionExpiresAt && new Date(seller.subscriptionExpiresAt) < new Date();
      return expired ? "basic" : plan;
    })(),
    createdAt: listing.createdAt.toISOString(),
    moderationStatus: listing.moderationStatus,
    moderationRiskLevel: listing.moderationRiskLevel ?? null,
    moderationReason: listing.moderationReason ?? null,
    moderationFlags: listing.moderationFlags ?? [],
    eligibilityClass: (listing as any).eligibilityClass ?? null,
    lifecycleStatus: (listing as any).lifecycleStatus ?? null,
    rejectionCode: (listing as any).rejectionCode ?? null,
    appealStatus: (listing as any).appealStatus ?? null,
    shippingCost: listing.shippingCost ?? null,
    shippingCarriers: listing.shippingCarriers ?? null,
    deliveryMethod: listing.deliveryMethod ?? null,
    weightLbs: listing.weightLbs ?? null,
    packageLengthIn: listing.packageLengthIn ?? null,
    packageWidthIn: listing.packageWidthIn ?? null,
    packageHeightIn: listing.packageHeightIn ?? null,
  };
}

router.get("/listings", optionalAuth, async (req, res): Promise<void> => {
  try {
  const { q, category, subcategory, minPrice, maxPrice, condition, location, city, country: countryRaw, boosted, scope, hourKey, promaxDemotedIds, promaxDemotionsPinned, promaxFreshIds, promaxFreshIdsPinned, promaxResolvedScope, promaxDisabled, page = "1", limit = "20" } = req.query as Record<string, string>;
  const country = canonicalizeMarketplaceCountry(countryRaw) ?? "";
  const pageNum = parseInt(page, 10) || 1;
  const limitNum = Math.min(parseInt(limit, 10) || 20, 50);
  const offset = (pageNum - 1) * limitNum;
  const promaxNow = new Date();

  const baseConditions = [
    eq(listingsTable.status, "available"),
    eq(listingsTable.moderationStatus, "approved"),
    sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended', 'archived')`,
    listingHasUsableImageSql(),
    publicListingNotQaSql(),
    or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)) as any,
  ];
  excludeBlockedSellers(baseConditions, req.userId);
  if (q) baseConditions.push(or(ilike(listingsTable.title, `%${q}%`), ilike(listingsTable.description, `%${q}%`))!);
  if (category) baseConditions.push(eq(categoriesTable.slug, category));
  if (subcategory) baseConditions.push(eq(subcategoriesTable.slug, subcategory));
  if (minPrice) baseConditions.push(gte(listingsTable.price, parseFloat(minPrice)));
  if (maxPrice) baseConditions.push(lte(listingsTable.price, parseFloat(maxPrice)));
  if (condition) baseConditions.push(eq(listingsTable.condition, condition));
  if (location) baseConditions.push(ilike(listingsTable.location, `%${location}%`));
  if (city) baseConditions.push(ilike(listingsTable.city!, `%${city}%`));
  if (boosted === "true") {
    // View All Boosted — only active, non-expired paid boosts.
    baseConditions.push(eq(listingsTable.isBoosted, true));
    baseConditions.push(sql`(${listingsTable.boostExpiresAt} IS NULL OR ${listingsTable.boostExpiresAt} > NOW())`);
  }

  const isAdmin = hasRole(req.user, "admin");
  const effectiveCountry = resolveStorefrontQueryCountry(req, countryRaw);
  if (isAdmin) {
    enforceAdminCountryScope(baseConditions, req.user, country || undefined);
  } else if (effectiveCountry) {
    // STRICT country gate FIRST — paid boosts, audience ALL, 72h exposure, and
    // trending scores never admit a listing from another marketplace country.
    baseConditions.push(marketplaceCountrySqlCondition(listingsTable.country, effectiveCountry) as any);
  } else {
    // Viewers without a selected marketplace country fail closed (no global dump).
    baseConditions.push(sql`false` as any);
  }

  const geoUser: GeoUser | null = buildSameCountryGeoUser(req.user, effectiveCountry);

  const proximitySql = geoUser ? buildProximitySql(geoUser) : sql<number>`(0)::int`;
  const distanceSql = geoUser ? buildDistanceSql(geoUser) : sql<number | null>`NULL::real`;
  const requestedHourKey = typeof hourKey === "string" && hourKey.trim() ? hourKey.trim() : undefined;
  const promaxResolution = await getPromaxOrderMetadataForHour(requestedHourKey);
  const promaxOrder = promaxResolution.order;
  const promaxSnapshot = promaxDisabled === "1" || promaxDisabled === "true"
    ? null
    : promaxResolution.snapshot;
  if (!promaxSnapshot && requestedHourKey) {
    res.status(410).json({ error: "PROMAX page token has expired. Restart pagination.", code: "PROMAX_SNAPSHOT_EXPIRED" });
    return;
  }
  const paidBoostRows = await db.select({
    id: boostsTable.id,
    listingId: boostsTable.listingId,
  }).from(boostsTable).where(and(
    eq(boostsTable.paymentStatus, "paid"),
    gt(boostsTable.expiresAt, promaxNow),
  )).orderBy(desc(boostsTable.createdAt));
  const paidBoostByListing = new Map<number, number>();
  for (const boost of paidBoostRows) {
    if (!paidBoostByListing.has(boost.listingId)) paidBoostByListing.set(boost.listingId, boost.id);
  }
  const paidBoostIds = [...paidBoostByListing.values()];
  const today = promaxNow.toISOString().slice(0, 10);
  let impressionRows: { boostId: number; impressionCount: number }[] = [];
  if (paidBoostIds.length > 0) {
    try {
      impressionRows = await db.select({
        boostId: boostDailyImpressionsTable.boostId,
        impressionCount: boostDailyImpressionsTable.impressionCount,
      }).from(boostDailyImpressionsTable).where(and(
        eq(boostDailyImpressionsTable.date, today),
        inArray(boostDailyImpressionsTable.boostId, paidBoostIds),
      ));
    } catch (error) {
      if (!isUndefinedTableError(error)) throw error;
      logger.warn({ err: error }, "PROMAX impression table unavailable; treating cap counts as zero");
    }
  }
  const impressionsByBoost = new Map(impressionRows.map((row) => [row.boostId, row.impressionCount]));
  const activeBrowsingCountry = isAdmin ? (country || null) : effectiveCountry;
  const promaxViewer = req.user ? {
    // Admin visibility is controlled by enforceAdminCountryScope above, not
    // by the admin's shopper profile country. Non-admin storefront honors the
    // resolved browsing country.
    country: activeBrowsingCountry,
    location: isAdmin || !geoUser ? null : req.user.location,
    gender: isAdmin ? null : (req.user as any).gender,
    dateOfBirth: isAdmin ? null : (req.user as any).dateOfBirth,
  } : activeBrowsingCountry
    ? { country: activeBrowsingCountry, location: null, gender: null, dateOfBirth: null }
    : null;
  const requestedDemotions = new Set(
    typeof promaxDemotedIds === "string"
      ? promaxDemotedIds.split(",").map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
      : [],
  );
  const hasPinnedDemotions = promaxDemotionsPinned === "1" || promaxDemotionsPinned === "true";
  const hasPinnedFreshIds = promaxFreshIdsPinned === "1" || promaxFreshIdsPinned === "true";
  const pinnedResolvedScope =
    hasPinnedFreshIds &&
    (promaxResolvedScope === "nearby" ||
      promaxResolvedScope === "city" ||
      promaxResolvedScope === "state" ||
      promaxResolvedScope === "country")
      ? promaxResolvedScope
      : null;
  const requestedFreshIds = new Set(
    typeof promaxFreshIds === "string"
      ? promaxFreshIds.split(",").map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
      : [],
  );
  const sequenceDemotions = new Set(requestedDemotions);
  const isPromaxPlacementEligible = (listing: typeof listingsTable.$inferSelect): boolean => {
    if (!isActiveBoost(listing, promaxNow)) return false;
    const boostId = paidBoostByListing.get(listing.id);
    if (!boostId) return false;
    return matchesPromaxAudience({
      listingCountry: listing.country,
      audienceCountry: listing.boostAudienceCountry,
      audienceCity: listing.boostAudienceCity,
      audienceCities: listing.boostAudienceCities,
      audienceGender: listing.boostAudienceGender,
      audienceAgeMin: listing.boostAudienceAgeMin,
      audienceAgeMax: listing.boostAudienceAgeMax,
    }, promaxViewer) && isWithinPromaxDailyBudget(
      listing.boostDailyBudget,
      impressionsByBoost.get(boostId) ?? 0,
    );
  };
  const filterOrganicCountryRows = <T extends { listings: typeof listingsTable.$inferSelect }>(items: T[]): T[] =>
    items.filter((row) => {
      // Admin country access was already enforced in the SQL conditions.
      // Shopper audience rules must never hide products from an admin view.
      if (isAdmin) return true;
      // Country eligibility is absolute — paid boost / ALL audience cannot keep
      // a foreign listing in the customer feed after ranking.
      if (promaxViewer?.country && !listingCountryMatchesViewer(row.listings.country, promaxViewer.country)) {
        return false;
      }
      return true;
    });
  // Subscription tier boost: VIP=3, Premium=2, Standard=1, Basic=0
  const subTierSql = sql<number>`(CASE ${usersTable.subscriptionPlan}
    WHEN 'vip' THEN 3
    WHEN 'premium' THEN 2
    WHEN 'standard' THEN 1
    ELSE 0
  END)`;

  let effectiveScope: "nearby" | "city" | "state" | "country" | null = null;
  let expandedFromScope: string | null = null;
  let runConditions = [...baseConditions];

  async function runQuery(conds: typeof runConditions) {
    const query = db.select({
        listings: listingsTable,
        users: usersTable,
        categories: categoriesTable,
        subcategories: subcategoriesTable,
        proximity: proximitySql,
        distanceKm: distanceSql,
      })
      .from(listingsTable)
      .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
      .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
      .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
      .where(and(...conds))
      .orderBy(
        // 1. Paid boosts always surface first — sellers paid for this visibility
        desc(listingsTable.isBoosted),
        // 2. New arrivals lead their eligible country/state/city scope. The
        // geographic WHERE conditions above decide eligibility; freshness
        // must not be buried behind referral or subscription ranking.
        desc(listingsTable.createdAt),
        // 3. Nearest first — actual Haversine km; listings without GPS fall to end
        sql`${distanceSql} ASC NULLS LAST`,
        // 4. Text-based proximity for no-coords listings (city/state/country match)
        desc(proximitySql),
        // 5. Referral points remain a tie-breaker for equally fresh listings
        desc(usersTable.referralPoints),
        // 6. Subscription tier remains a final tie-breaker
        desc(subTierSql),
        desc(listingsTable.id),
      );
    // The persisted PROMAX snapshot is the server-owned order.  Fetching the
    // candidate set before slicing is necessary so a late-page item cannot
    // jump ahead merely because the database's legacy order returned it first.
    if (promaxSnapshot) return filterOrganicCountryRows(await query);
    return query;
  }

  const requestedScope = pinnedResolvedScope ?? scope;
  if (requestedScope === "nearby" && geoUser) {
    // Step 1: same city (proximity ≥ 3)
    runConditions = [...baseConditions, sql`(${proximitySql}) >= 3`];
    effectiveScope = "nearby";
  } else if (requestedScope === "city" && geoUser) {
    runConditions = [...baseConditions, sql`(${proximitySql}) >= 3`];
    effectiveScope = "city";
  } else if (requestedScope === "state" && geoUser) {
    // State-level: proximity ≥ 2 (same state or closer)
    runConditions = [...baseConditions, sql`(${proximitySql}) >= 2`];
    effectiveScope = "state";
  } else if (requestedScope === "country") {
    effectiveScope = "country";
  }

  let rows = await runQuery(runConditions);

  // Automatic fallback chain: city → state → country
  if (!pinnedResolvedScope && (scope === "nearby" || scope === "city") && rows.length < 5 && geoUser) {
    expandedFromScope = scope;
    // Step 2: widen to same state (proximity ≥ 2)
    runConditions = [...baseConditions, sql`(${proximitySql}) >= 2`];
    effectiveScope = "state";
    rows = await runQuery(runConditions);
    if (rows.length < 5) {
      // Step 3: whole country
      expandedFromScope = `${scope}->state`;
      effectiveScope = "country";
      runConditions = [...baseConditions];
      rows = await runQuery(runConditions);
    }
  } else if (!pinnedResolvedScope && scope === "state" && rows.length < 5) {
    expandedFromScope = "state";
    effectiveScope = "country";
    runConditions = [...baseConditions];
    rows = await runQuery(runConditions);
  }

  // PROMAX is an ordering enhancement, not a prerequisite for the product
  // feed. If the current snapshot is unavailable during startup/generation,
  // preserve the normal legacy query order and pagination instead of making
  // products disappear behind a 503.
  // Same-country fresh pin: profile country when admin browses "All Countries".
  const freshPinCountry =
    effectiveCountry || canonicalizeMarketplaceCountry(req.user?.country) || null;
  // Fresh discovery pins belong on the open Home feed only. A category, search,
  // or other browse filter must not pull in products from outside that filter.
  const pinFreshDiscovery = !(
    q || category || subcategory || minPrice || maxPrice || condition || location || city || boosted === "true"
  );

  if (!promaxSnapshot) {
    const legacyPage = paginateLegacyPage(rows, pageNum, limitNum);
    let listings = keepPublicListingsWithPhotos(
      await Promise.all(legacyPage.items.map((row) =>
        formatListing(row.listings, row.users!, row.categories, row.subcategories, geoUser, {
          distanceKm: row.distanceKm,
          proximityLevel: scoreToLevel(Number(row.proximity ?? 0)),
          promaxGroup: deriveLegacyPromaxGroup(isActiveVip(row.users ?? {}, promaxNow)),
          promaxPosition: null,
        }),
      )),
    );
    if (pinFreshDiscovery) listings = await pinSameCountryFreshOnDiscoveryPage(listings, {
      pageNum,
      limitNum,
      marketCountry: freshPinCountry,
      formatFresh: (row) =>
        formatListing(row.listings, row.users!, row.categories, row.subcategories, geoUser, {
          distanceKm: null,
          proximityLevel: scoreToLevel(0),
          promaxGroup: deriveLegacyPromaxGroup(isActiveVip(row.users ?? {}, promaxNow)),
          promaxPosition: null,
        }),
    });
    res.json({
      listings,
      total: legacyPage.total,
      page: pageNum,
      totalPages: legacyPage.totalPages,
      scope: effectiveScope,
      expandedFromScope,
      promaxRotation: null,
      promaxFallback: true,
    });
    return;
  }

  const pinnedFresh = pinPromaxFreshItems(
    rows.map((row) => ({ id: row.listings.id, row })),
    promaxSnapshot,
    hasPinnedFreshIds ? requestedFreshIds : undefined,
  );
  rows = pinnedFresh.items.map((item) => item.row);
  const total = rows.length;
  const paidBoostListings = new Set(paidBoostByListing.keys());
  const demotedListingIds = hasPinnedDemotions
    ? requestedDemotions
    : new Set([
      ...sequenceDemotions,
      ...rows
      .filter((row) =>
        isActiveBoost(row.listings, promaxNow) &&
        paidBoostByListing.has(row.listings.id) &&
        !isPromaxPlacementEligible(row.listings),
      )
       .map((row) => row.listings.id),
     ]);
  const promaxDisplayPositions = new Map<number, number>();
  const ordered = orderPromaxItems(rows.map((row, legacyPosition) => {
    const activeBoost = isActiveBoost(row.listings, promaxNow);
    const activeVip = isActiveVip(row.users ?? {}, promaxNow);
    const group = derivePromaxViewerGroup(
      activeBoost,
      paidBoostListings.has(row.listings.id),
      !demotedListingIds.has(row.listings.id),
      activeVip,
    );
    return { id: row.listings.id, group, legacyPosition, row };
  }), promaxSnapshot);
  const eligibleListingIds = new Set(rows.map((row) => row.listings.id));
  rows = ordered.map((entry, position) => {
    promaxDisplayPositions.set(entry.id, position);
    return entry.row;
  }).slice(offset, offset + limitNum);

  let listings = keepPublicListingsWithPhotos(
    await Promise.all(rows.map(r =>
      (() => {
        const activeBoost = isActiveBoost(r.listings, promaxNow);
        const activeVip = isActiveVip(r.users ?? {}, promaxNow);
        const promaxGroup = derivePromaxViewerGroup(
          activeBoost,
          paidBoostListings.has(r.listings.id),
          !demotedListingIds.has(r.listings.id),
          activeVip,
        );
        const promaxPosition = promaxDisplayPositions.get(r.listings.id)
          ?? promaxOrder.get(r.listings.id)?.position
          ?? null;
        return formatListing(r.listings, r.users!, r.categories, r.subcategories, geoUser, {
          distanceKm: r.distanceKm,
          proximityLevel: scoreToLevel(Number(r.proximity ?? 0)),
          promaxGroup,
          promaxPosition,
        });
      })()
    )),
  );
  if (pinFreshDiscovery) listings = await pinSameCountryFreshOnDiscoveryPage(listings, {
    pageNum,
    limitNum,
    marketCountry: freshPinCountry,
    formatFresh: (row) =>
      formatListing(row.listings, row.users!, row.categories, row.subcategories, geoUser, {
        distanceKm: null,
        proximityLevel: scoreToLevel(0),
        promaxGroup: deriveLegacyPromaxGroup(isActiveVip(row.users ?? {}, promaxNow)),
        promaxPosition: null,
      }),
  });
  res.json({
    listings,
    total,
    page: pageNum,
    totalPages: Math.ceil(total / limitNum),
    scope: effectiveScope,
    expandedFromScope,
    promaxRotation: (() => {
      const snapshot = promaxSnapshot;
      return snapshot
        ? {
            hourKey: snapshot.hourKey,
            demotedListingIds: [...demotedListingIds].filter((id) => eligibleListingIds.has(id)),
            demotionsPinned: true,
            freshListingIds: pinnedFresh.freshIds.filter((id) => eligibleListingIds.has(id)),
            freshIdsPinned: true,
            resolvedScope: effectiveScope,
            groups: scopePromaxSnapshotGroups(snapshot.groups, eligibleListingIds),
          }
        : null;
    })(),
  });
  } catch (err: any) {
    req.log.error({ err }, "GET LISTINGS ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Failed to load listings. Please try again." });
  }
});

router.get("/listings/trending", optionalAuth, async (req, res): Promise<void> => {
  try {
  const conditions = [eq(listingsTable.status, "available"), eq(listingsTable.moderationStatus, "approved"), sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended', 'archived')`, listingHasUsableImageSql(), publicListingNotQaSql(), or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)) as any];
  excludeBlockedSellers(conditions, req.userId);
  const isAdmin = hasRole(req.user, "admin");
  const requestedCountry =
    canonicalizeMarketplaceCountry(
      typeof req.query.country === "string" ? req.query.country : "",
    ) ?? "";
  const effectiveTrendCountry = resolveStorefrontQueryCountry(req, req.query.country);
  if (isAdmin) {
    enforceAdminCountryScope(conditions, req.user, requestedCountry || undefined);
  } else if (effectiveTrendCountry) {
    conditions.push(marketplaceCountrySqlCondition(listingsTable.country, effectiveTrendCountry) as any);
  } else {
    conditions.push(sql`false` as any);
  }

  const geoUserT: GeoUser | null = buildSameCountryGeoUser(req.user, effectiveTrendCountry);
  const proximityTrend = geoUserT ? buildProximitySql(geoUserT) : sql<number>`(0)::int`;
  const distanceTrend  = geoUserT ? buildDistanceSql(geoUserT)  : sql<number | null>`NULL::real`;

  const rows = await db.select({
      listings: listingsTable,
      users: usersTable,
      categories: categoriesTable,
      subcategories: subcategoriesTable,
      proximity: proximityTrend,
      distanceKm: distanceTrend,
    })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(and(...conditions))
    .orderBy(
      // Nearest first; popularity (viewCount) breaks ties within the same distance bucket
      sql`${distanceTrend} ASC NULLS LAST`,
      desc(proximityTrend),
      desc(listingsTable.viewCount),
      desc(listingsTable.createdAt),
    )
    .limit(12);

  res.json(keepPublicListingsWithPhotos(
    await Promise.all(rows.map(r => formatListing(r.listings, r.users!, r.categories, r.subcategories, geoUserT, {
      distanceKm: r.distanceKm,
      proximityLevel: scoreToLevel(Number(r.proximity ?? 0)),
    }))),
  ));
  } catch (err: any) {
    req.log.error({ err }, "GET TRENDING ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Failed to load listings." });
  }
});

router.get("/listings/foryou", optionalAuth, async (req, res): Promise<void> => {
  try {
  const conditions = [eq(listingsTable.status, "available"), eq(listingsTable.moderationStatus, "approved"), sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended', 'archived')`, listingHasUsableImageSql(), publicListingNotQaSql(), or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)) as any];
  excludeBlockedSellers(conditions, req.userId);
  const isAdmin = hasRole(req.user, "admin");
  const requestedCountry =
    canonicalizeMarketplaceCountry(
      typeof req.query.country === "string" ? req.query.country : "",
    ) ?? "";
  const effectiveForyouCountry = resolveStorefrontQueryCountry(req, req.query.country);

  if (isAdmin) {
    enforceAdminCountryScope(conditions, req.user, requestedCountry || undefined);
  } else if (effectiveForyouCountry) {
    conditions.push(marketplaceCountrySqlCondition(listingsTable.country, effectiveForyouCountry) as any);
  } else {
    conditions.push(sql`false` as any);
  }

  const geoUserF: GeoUser | null = buildSameCountryGeoUser(req.user, effectiveForyouCountry);

  const proximitySql = geoUserF ? buildProximitySql(geoUserF) : sql<number>`(0)::int`;
  const distanceSql = geoUserF ? buildDistanceSql(geoUserF) : sql<number | null>`NULL::real`;

  const rows = await db.select({
      listings: listingsTable,
      users: usersTable,
      categories: categoriesTable,
      subcategories: subcategoriesTable,
      proximity: proximitySql,
      distanceKm: distanceSql,
    })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(and(...conditions))
    .orderBy(
      // 1. Paid boosts always surface first
      desc(listingsTable.isBoosted),
      // 2. New arrivals lead inside the viewer's country scope
      desc(listingsTable.createdAt),
      // 3. Nearest first
      sql`${distanceSql} ASC NULLS LAST`,
      // 4. Proximity score fallback (for no-GPS listings)
      desc(proximitySql),
      desc(listingsTable.id),
    )
    .limit(24);

  res.json(keepPublicListingsWithPhotos(
    await Promise.all(rows.map(async r => ({
      ...await formatListing(r.listings, r.users!, r.categories, r.subcategories, geoUserF, {
        distanceKm: r.distanceKm,
        proximityLevel: scoreToLevel(Number(r.proximity ?? 0)),
      }),
      proximityScore: Number(r.proximity ?? 0),
    }))),
  ));
  } catch (err: any) {
    req.log.error({ err }, "GET FORYOU ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Failed to load listings." });
  }
});

router.get("/listings/featured", optionalAuth, async (req, res): Promise<void> => {
  try {
  const conditions = [eq(listingsTable.status, "available"), eq(listingsTable.isBoosted, true), eq(listingsTable.moderationStatus, "approved"), listingHasUsableImageSql(), publicListingNotQaSql(), or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)) as any];
  excludeBlockedSellers(conditions, req.userId);
  const isAdmin = hasRole(req.user, "admin");
  const requestedCountry =
    canonicalizeMarketplaceCountry(
      typeof req.query.country === "string" ? req.query.country : "",
    ) ?? "";
  const effectiveFeaturedCountry = resolveStorefrontQueryCountry(req, req.query.country);
  if (isAdmin) {
    enforceAdminCountryScope(conditions, req.user, requestedCountry || undefined);
  } else if (effectiveFeaturedCountry) {
    conditions.push(marketplaceCountrySqlCondition(listingsTable.country, effectiveFeaturedCountry) as any);
  } else {
    conditions.push(sql`false` as any);
  }

  const geoUserFeat: GeoUser | null = buildSameCountryGeoUser(req.user, effectiveFeaturedCountry);
  const proximityFeat = geoUserFeat ? buildProximitySql(geoUserFeat) : sql<number>`(0)::int`;
  const distanceFeat  = geoUserFeat ? buildDistanceSql(geoUserFeat)  : sql<number | null>`NULL::real`;

  const rows = await db.select({
      listings: listingsTable,
      users: usersTable,
      categories: categoriesTable,
      subcategories: subcategoriesTable,
      proximity: proximityFeat,
      distanceKm: distanceFeat,
    })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(and(...conditions))
    .orderBy(
      sql`${distanceFeat} ASC NULLS LAST`,
      desc(proximityFeat),
      desc(listingsTable.createdAt),
    )
    .limit(8);

  res.json(keepPublicListingsWithPhotos(
    await Promise.all(rows.map(r => formatListing(r.listings, r.users!, r.categories, r.subcategories, geoUserFeat, {
      distanceKm: r.distanceKm,
      proximityLevel: scoreToLevel(Number(r.proximity ?? 0)),
    }))),
  ));
  } catch (err: any) {
    req.log.error({ err }, "GET FEATURED ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Failed to load listings." });
  }
});

router.get("/listings/boosted-feed", optionalAuth, async (req, res): Promise<void> => {
  try {
  if (!req.userId || !req.user) {
    res.json({ listings: [] });
    return;
  }

  const isBoostAdmin = hasRole(req.user, "admin");
  const requestedBoostCountry = canonicalizeMarketplaceCountry(
    typeof req.query.country === "string" ? req.query.country : "",
  );
  const userCountry = requestedBoostCountry ?? canonicalizeMarketplaceCountry(req.user.country) ?? null;
  const userState =
    userCountry && listingCountryMatchesViewer(req.user.country, userCountry)
      ? ((req.user as any).state ?? null)
      : null;

  const conditions: ReturnType<typeof eq>[] = [
    eq(listingsTable.isBoosted, true),
    eq(listingsTable.status, "available"),
    eq(listingsTable.moderationStatus, "approved"),
    listingHasUsableImageSql(),
    publicListingNotQaSql(),
    or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)) as any,
    sql`${listingsTable.boostExpiresAt} > NOW()` as any,
    sql`${listingsTable.sellerId} != ${req.userId}` as any,
  ];
  excludeBlockedSellers(conditions, req.userId);

  if (isBoostAdmin) {
    enforceAdminCountryScope(conditions, req.user, requestedBoostCountry ?? undefined);
  } else if (userCountry) {
    // STRICT: listing.country must match the viewer's browsing market. Audience ALL only means
    // unrestricted cities within that same listing country — never cross-border.
    conditions.push(marketplaceCountrySqlCondition(listingsTable.country, userCountry) as any);
    conditions.push(
      sql`(
        ${listingsTable.boostAudienceCountry} IS NULL
        OR ${listingsTable.boostAudienceCountry} = 'ALL'
        OR lower(${listingsTable.boostAudienceCountry}) = ${userCountry.toLowerCase()}
      )` as any
    );
  } else {
    conditions.push(sql`false` as any);
  }

  // Local commune/city matching uses exact catalog place ids in application
  // code (isInterstitialEligibleForGeoPlaces) — never partial ILIKE city names.

  // Gender targeting: only show to matching gender when the seller specified one.
  // 'all' / NULL means no gender restriction — shown to everyone.
  const userGender = (req.user as any).gender ?? null;
  if (userGender) {
    conditions.push(
      sql`(
        ${listingsTable.boostAudienceGender} IS NULL
        OR ${listingsTable.boostAudienceGender} = 'all'
        OR lower(${listingsTable.boostAudienceGender}) = ${userGender.toLowerCase()}
      )` as any
    );
  }

  // Age targeting: compute viewer's age from DOB and filter boosts that target
  // a specific age range. Boosts with no age limits are shown to everyone.
  const userDateOfBirth = (req.user as any).dateOfBirth ?? null;
  if (userDateOfBirth) {
    const todayD = new Date();
    const dob = new Date(userDateOfBirth);
    let viewerAge = todayD.getFullYear() - dob.getFullYear();
    const monthDiff = todayD.getMonth() - dob.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && todayD.getDate() < dob.getDate())) viewerAge--;
    conditions.push(
      sql`(
        ${listingsTable.boostAudienceAgeMin} IS NULL
        OR (
          ${listingsTable.boostAudienceAgeMin} <= ${viewerAge}
          AND ${listingsTable.boostAudienceAgeMax} >= ${viewerAge}
        )
      )` as any
    );
  }

  // Daily budget cap: exclude boosts that have already exhausted their daily
  // impression quota. Cap = dailyBudget_USD × 200 impressions/$.
  // Boosts with no dailyBudget set have no cap and are always included.
  const IMPRESSIONS_PER_USD = 200;
  const todayStr = new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"
  conditions.push(
    sql`(
      ${listingsTable.boostDailyBudget} IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM boosts b
        JOIN boost_daily_impressions bdi ON bdi.boost_id = b.id
        WHERE b.listing_id = ${listingsTable.id}
          AND b.payment_status = 'paid'
          AND b.expires_at > NOW()
          AND bdi.date = ${todayStr}
          AND bdi.impression_count >= FLOOR(${listingsTable.boostDailyBudget} * ${IMPRESSIONS_PER_USD})
      )
    )` as any
  );

  const geoUser: GeoUser = {
    country: userCountry,
    state: userState,
    neighborhood: (req.user as any).neighborhood ?? null,
    location: req.user.location ?? null,
    latitude: (req.user as any).latitude ?? null,
    longitude: (req.user as any).longitude ?? null,
  };

  const proximityBoost = buildProximitySql(geoUser);
  const distanceBoost  = buildDistanceSql(geoUser);

  const gpsAllowedQ = String(req.query.gpsAllowed ?? "").trim().toLowerCase();
  const gpsLat = parseFloat(String(req.query.lat ?? ""));
  const gpsLng = parseFloat(String(req.query.lng ?? ""));
  const gpsAccuracy = parseFloat(String(req.query.accuracyM ?? ""));
  const gpsCapturedAt = parseFloat(String(req.query.capturedAt ?? ""));
  const viewerGps = buildBoostGpsFix({
    allowed:
      gpsAllowedQ === ""
        ? Number.isFinite(gpsLat) && Number.isFinite(gpsLng)
        : ["1", "true", "yes"].includes(gpsAllowedQ),
    lat: Number.isFinite(gpsLat) ? gpsLat : null,
    lng: Number.isFinite(gpsLng) ? gpsLng : null,
    accuracyM: Number.isFinite(gpsAccuracy) ? gpsAccuracy : null,
    capturedAt: Number.isFinite(gpsCapturedAt) ? gpsCapturedAt : Date.now(),
    countryHint: userCountry,
  });
  const decisionNow = Date.now();

  const rowsRaw = await db
    .select({
      listings: listingsTable,
      users: usersTable,
      categories: categoriesTable,
      subcategories: subcategoriesTable,
      proximity: proximityBoost,
      distanceKm: distanceBoost,
    })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(and(...conditions))
    .orderBy(
      // Nearest boosted ads first, then by advertiser budget, then freshness
      sql`${distanceBoost} ASC NULLS LAST`,
      desc(proximityBoost),
      desc(listingsTable.boostDailyBudget),
      desc(listingsTable.createdAt),
    )
    .limit(60);

  const rows = rowsRaw
    .filter((r) =>
      isInterstitialEligibleForGeoPlaces({
        audienceType: r.listings.boostAudienceType,
        boostAudienceCountry: r.listings.boostAudienceCountry,
        boostAudienceInterests: r.listings.boostAudienceInterests,
        boostAudienceRadiusKm: r.listings.boostAudienceRadiusKm,
        boostAudienceState: r.listings.boostAudienceState,
        boostAudienceCity: r.listings.boostAudienceCity,
        boostAudienceCities: r.listings.boostAudienceCities,
        viewer: {
          country: userCountry,
          state: userState,
          city: req.user?.location ?? null,
          lat: Number.isFinite(gpsLat) ? gpsLat : null,
          lng: Number.isFinite(gpsLng) ? gpsLng : null,
        },
        gps: viewerGps,
        now: decisionNow,
      }),
    )
    .slice(0, 20);

  res.json({
    listings: keepPublicListingsWithPhotos(
      await Promise.all(rows.map(r =>
        formatListing(r.listings, r.users!, r.categories, r.subcategories, geoUser, {
          distanceKm: r.distanceKm,
          proximityLevel: scoreToLevel(Number(r.proximity ?? 0)),
        })
      )),
    ),
  });
  } catch (err: any) {
    req.log.error({ err }, "GET BOOSTED FEED ERROR");
    if (!res.headersSent) res.status(500).json({ listings: [] });
  }
});

router.post("/listings", requireAuth, requireListingPublicationAccess, async (req, res): Promise<void> => {
  try {
  const listingFreeze = await getEmergencyBlock("listings");
  if (listingFreeze) {
    res.status(423).json(listingFreeze);
    return;
  }
  const parsed = CreateListingBody.safeParse(req.body);
  if (!parsed.success) {
    // Return the first validation issue as a human-readable string.
    // Never expose Zod's raw JSON serialisation (parsed.error.message) to users.
    const issue = parsed.error.issues[0];
    const field = issue?.path?.length ? issue.path.join(".") : null;
    const msg   = issue?.message ?? "Invalid data";
    res.status(400).json({ error: field ? `${field}: ${msg}` : msg });
    return;
  }
  if (!Number.isFinite(parsed.data.price) || parsed.data.price <= 0) {
    res.status(400).json({ error: "Enter a positive product price." });
    return;
  }
  const imageUrls = await verifiedListingPhotos(parsed.data.images, req.userId!);
  if (!imageUrls) {
    res.status(400).json({ error: "At least one valid product photo is required." });
    return;
  }

  const rawIdempotencyKey = String(
    req.header("Idempotency-Key") ??
      (req.body as { idempotencyKey?: unknown } | undefined)?.idempotencyKey ??
      "",
  ).trim();
  const publishIdempotencyKey =
    rawIdempotencyKey && /^[a-zA-Z0-9_-]{8,128}$/.test(rawIdempotencyKey)
      ? rawIdempotencyKey
      : null;

  if (publishIdempotencyKey) {
    const [existingByKey] = await db
      .select()
      .from(listingsTable)
      .where(and(
        eq(listingsTable.sellerId, req.userId!),
        eq(listingsTable.publishIdempotencyKey, publishIdempotencyKey),
      ))
      .limit(1);
    if (existingByKey) {
      const [existingSeller] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
      const [existingCat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, existingByKey.categoryId));
      let existingSub: { name: string; slug: string } | null = null;
      if (existingByKey.subcategoryId) {
        const [sc] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, existingByKey.subcategoryId));
        existingSub = sc ? { name: sc.name, slug: sc.slug } : null;
      }
      res.status(200).json(await formatListing(existingByKey, existingSeller, existingCat, existingSub));
      return;
    }
  }

  const [cat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, parsed.data.categoryId));
  if (!cat) { res.status(400).json({ error: "Invalid category" }); return; }

  const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));

  const canChangeListingCountry =
    hasRole(seller, "admin") &&
    !isAdminAccessSuspended(seller);
  const sellerCountry = (seller?.country ?? "").trim();
  if (!canChangeListingCountry && !sellerCountry) {
    res.status(400).json({ error: "Add a country to your profile before posting a product." });
    return;
  }
  // Regular sellers stay bound to their profile; admins may choose another country.
  const listingCountry = canChangeListingCountry
    ? ((parsed.data.country ?? "").trim() || sellerCountry || null)
    : sellerCountry;
  let listingCurrency: string;
  try {
    listingCurrency = validateSellerCurrency(
      parsed.data.currency ?? defaultCurrencyForCountry(listingCountry),
      listingCountry,
      { fallbackToLocal: false },
    );
  } catch (e) {
    if (e instanceof FlexaCurrencyError) {
      res.status(e.http).json({ error: e.detail || e.message, code: e.code });
      return;
    }
    throw e;
  }
  const requiresStripePayout = isStripeOnlySale(seller?.country, listingCountry);
  // Publishing does not move money and must not require payout onboarding.
  // Preserve the settlement obligation; checkout and escrow still verify it.

  const submittedDeliveryMethod = parsed.data.deliveryMethod;
  if (submittedDeliveryMethod && !LOCAL_DELIVERY_METHODS.has(submittedDeliveryMethod)) {
    res.status(400).json({ error: "Invalid local delivery method." });
    return;
  }
  let listingDeliveryMethod: string | null;
  try {
    listingDeliveryMethod = resolveListingDeliveryMethod(listingCountry, submittedDeliveryMethod);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
    return;
  }

  const rawCity = (parsed.data.city ?? "").trim();
  if (rawCity === "__other__") { res.status(400).json({ error: "Invalid city" }); return; }
  if (rawCity && listingCountry) {
    const allowed = CITIES_BY_COUNTRY[listingCountry];
    if (allowed && !allowed.includes(rawCity)) {
      res.status(400).json({
        error: `City "${rawCity}" is not a recognized city in ${listingCountry}. Please select a city from the dropdown.`,
      });
      return;
    }
  }

  // ── Subscription entitlement (limits apply when a listing becomes active) ──
  const sellerIsAdmin = hasRole(seller, "admin");
  const acceptLang = String(req.headers["accept-language"] || "").split(",")[0] || "en";
  const entitlement = resolveSellerEntitlement(seller.subscriptionPlan, seller.subscriptionExpiresAt);

  // Video field only for plans that include video (admins bypass)
  if (!sellerIsAdmin && (parsed.data as any).listingVideoUrl && !entitlement.videoEnabled) {
    res.status(403).json({
      error: "Listing video requires a plan that includes video.",
      upgradeRequired: true,
      eligible: ["native_business", "native_professional", "web_business", "web_professional"],
    });
    return;
  }

  // A normalized durable upload returns a short-lived ownership proof. Verify
  // it before persistence, then store only the canonical Wasabi path so a
  // listing remains playable after the proof expires. Legacy listing-video
  // URLs without an asset proof retain their existing behavior.
  const submittedListingVideoUrl = (parsed.data as any).listingVideoUrl as string | undefined;
  const canonicalListingVideoUrl = submittedListingVideoUrl
    ? canonicalizeListingVideoUrl(submittedListingVideoUrl, req.userId!)
    : undefined;
  if (submittedListingVideoUrl && normalizedVideoStorageKey(submittedListingVideoUrl) && !canonicalListingVideoUrl) {
    res.status(400).json({ error: "Listing video upload proof is invalid or expired." });
    return;
  }

  // Daily listing limit for new accounts (admins bypass)
  const accountAgeDays = (Date.now() - new Date(seller.createdAt).getTime()) / (1000 * 60 * 60 * 24);
  if (!sellerIsAdmin && accountAgeDays < 7) {
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const [todayCount] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(listingsTable)
      .where(and(eq(listingsTable.sellerId, req.userId!), gte(listingsTable.createdAt, todayStart)));
    const dailyCount = Number(todayCount.count);
    const limit = accountAgeDays < 1 ? 3 : 5;
    if (dailyCount >= limit) {
      res.status(429).json({
        error: `New accounts can post a maximum of ${limit} listings per day. Your limit resets at midnight.`,
      });
      return;
    }
  }

  let subcatForEligibility: { name: string; slug: string } | null = null;
  if (parsed.data.subcategoryId) {
    const [sc] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, parsed.data.subcategoryId));
    if (!sc) {
      res.status(400).json({
        error: "Invalid subcategory.",
        code: "INVALID_TAXONOMY",
      });
      return;
    }
    if (sc.parentId != null && sc.parentId !== parsed.data.categoryId) {
      res.status(400).json({
        error: "The selected subcategory does not belong to the selected parent category.",
        code: "SUBCATEGORY_PARENT_MISMATCH",
      });
      return;
    }
    subcatForEligibility = { name: sc.name, slug: sc.slug };
  }

  const categoryChallengeAcknowledged = !!(req.body as any)?.categoryChallengeAcknowledged;
  const verification = await evaluateProductVerification({
    title: parsed.data.title,
    description: parsed.data.description ?? "",
    price: parsed.data.price,
    imageUrls,
    categorySlug: cat.slug,
    categoryName: cat.name,
    subcategorySlug: subcatForEligibility?.slug,
    subcategoryName: subcatForEligibility?.name,
    sellerCountry: seller?.country,
    listingCountry,
    categoryChallengeAcknowledged,
  });
  const eligibility = verification;

  if (
    eligibility.rejectionCode === "VALIDATION_FAILED"
    || verification.verificationDecision === "CORRECTION_REQUIRED"
    || verification.verificationDecision === "REJECTED"
  ) {
    res.status(400).json({
      error: eligibility.reason,
      code: eligibility.rejectionCode || verification.verificationDecision,
      verificationDecision: verification.verificationDecision,
      suggestions: verification.suggestions,
      categoryRecommendationMandatory: false,
    });
    return;
  }

  const moderationStatus = eligibility.decision;
  const insertStatus = eligibility.publishStatus;

  // Derive state from city if not explicitly provided
  const listingState = ((parsed.data as any).state ?? "").trim() || STATE_BY_CITY[rawCity] || null;

  // Quota only when this insert would create an active Market listing.
  const lifecycle = String(eligibility.lifecycleOnInsert || "");
  const willBeActive =
    moderationStatus === "approved" &&
    insertStatus === "available" &&
    lifecycle !== "suspended" &&
    lifecycle !== "archived";
  if (willBeActive) {
    const quota = await assertCanActivateMarketListing({
      sellerId: req.userId!,
      isAdmin: sellerIsAdmin,
      lang: acceptLang,
    });
    if (!quota.ok) {
      res.status(quota.status).json(quota.body);
      return;
    }
  }

  let listing;
  try {
    // Hold a seller advisory lock across the final count + insert to block
    // concurrent activations from exceeding the verified Market quota.
    listing = await db.transaction(async (tx) => {
      if (willBeActive && !sellerIsAdmin) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${req.userId!})`);
        const recheck = await assertCanActivateMarketListing({
          sellerId: req.userId!,
          isAdmin: false,
          lang: acceptLang,
          client: tx as any,
          lockHeld: true,
        });
        if (!recheck.ok) {
          const err = new Error("MARKET_LIMIT") as Error & { payload?: unknown };
          err.payload = recheck.body;
          throw err;
        }
      }
      const aiReviewClock =
        moderationStatus === "pending" ? startListingAiReviewClock() : { autoApproveAt: null };
      const [row] = await tx.insert(listingsTable).values({
        ...parsed.data,
        title: trimListingText(parsed.data.title),
        description: String(parsed.data.description ?? "").trim(),
        currency: listingCurrency,
        ...(canonicalListingVideoUrl ? { listingVideoUrl: canonicalListingVideoUrl } : {}),
        images: imageUrls,
        subcategoryId: parsed.data.subcategoryId ?? null,
        city: rawCity || null,
        state: listingState,
        country: listingCountry,
        requiresStripePayout,
        deliveryMethod: listingDeliveryMethod,
        sellerId: req.userId!,
        publishIdempotencyKey,
        status: insertStatus,
        moderationStatus,
        moderationRiskLevel: eligibility.riskLevel,
        moderationReason: eligibility.reason,
        moderationConfidence: eligibility.confidence,
        moderationFlags: eligibility.flags,
        moderationSource: eligibility.source === "policy" ? "rules" : eligibility.source,
        moderatedAt: new Date(),
        autoApproveAt: aiReviewClock.autoApproveAt,
        eligibilityClass: eligibility.eligibilityClass.toLowerCase(),
        lifecycleStatus: eligibility.lifecycleOnInsert,
        rejectionCode: eligibility.rejectionCode,
      }).returning();
      return row;
    });
  } catch (insertErr: any) {
    if (String(insertErr?.message) === "MARKET_LIMIT" && insertErr.payload) {
      res.status(403).json(insertErr.payload);
      return;
    }
    if (String((insertErr.cause ?? insertErr).message || "").includes("MARKET_LIMIT")) {
      const cap = entitlement.marketListingLimit ?? 3;
      res.status(403).json(marketLimitPayload(cap, acceptLang));
      return;
    }
    // Concurrent retries with the same Idempotency-Key race the unique index.
    if (publishIdempotencyKey && String(insertErr?.message ?? "").toLowerCase().includes("listings_seller_publish_idempotency")) {
      const [replay] = await db
        .select()
        .from(listingsTable)
        .where(and(
          eq(listingsTable.sellerId, req.userId!),
          eq(listingsTable.publishIdempotencyKey, publishIdempotencyKey),
        ))
        .limit(1);
      if (replay) {
        const [existingSeller] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
        const [existingCat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, replay.categoryId));
        let existingSub: { name: string; slug: string } | null = null;
        if (replay.subcategoryId) {
          const [sc] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, replay.subcategoryId));
          existingSub = sc ? { name: sc.name, slug: sc.slug } : null;
        }
        res.status(200).json(await formatListing(replay, existingSeller, existingCat, existingSub));
        return;
      }
    }
    throw insertErr;
  }

  // Async Gemini hero-image quality eval (cached by hash — never on homepage rotation)
  {
    const firstImage = Array.isArray(listing.images) ? listing.images[0] : null;
    if (firstImage) enqueueListingHeroImageEval(listing.id, firstImage);
  }

  // Fraud: assess listing for scam content + rapid posting (fire-and-forget)
  void import("../lib/fraudEngine").then(({ assessListing }) => {
    void assessListing(
      req.userId!,
      listing.id,
      parsed.data.title ?? "",
      parsed.data.description ?? "",
      parsed.data.price ?? 0,
    );
  });

  // Per-asset visual moderation — keep new media private until approved.
  void enqueueListingMedia({
    ownerId: req.userId!,
    listingId: listing.id,
    imageUrls,
    listingVideoUrl: listing.listingVideoUrl,
  }).catch((err) => logger.warn({ err, listingId: listing.id }, "enqueue listing media failed"));

  if (moderationStatus === "approved") {
    await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, cat.id));
    if (listing.subcategoryId) {
      await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, listing.subcategoryId));
    }
    await db.update(usersTable).set({ listingCount: sql`${usersTable.listingCount} + 1` }).where(eq(usersTable.id, req.userId!));

    const followers = await db
      .select({ followerId: followsTable.followerId })
      .from(followsTable)
      .where(and(
        eq(followsTable.followingId, listing.sellerId),
        ne(followsTable.followerId, listing.sellerId),
      ));

    if (followers.length > 0) {
      await db.insert(notificationsTable).values(followers.map(({ followerId }) => ({
        userId: followerId,
        actorId: listing.sellerId,
        type: "new_listing",
        listingId: listing.id,
        message: `${seller?.name ?? "Yon vandè"} ajoute yon nouvo pwodwi.`,
      }))).onConflictDoNothing();

      // Push is intentionally delayed and grouped per recipient. This keeps
      // the in-app feed complete without creating one alert per followed seller.
      for (const { followerId } of followers) {
        queueNewListingPush(followerId, seller?.name ?? "Yon vandè");
      }
    }
  }

  if (moderationStatus !== "approved") {
    // Only notify admins who are global (no country scope) OR scoped to the same country as the listing.
    // Super-admins always get notified (they have no scope restriction).
    const admins = await db
      .select({
        id: usersTable.id,
        adminScopeCountry: usersTable.adminScopeCountry,
        adminScopeCountries: usersTable.adminScopeCountries,
        adminScopeDepartment: usersTable.adminScopeDepartment,
        adminScopeCity: usersTable.adminScopeCity,
        country: usersTable.country,
        isSuperAdmin: usersTable.isSuperAdmin,
      })
      .from(usersTable)
      .where(eq(usersTable.isAdmin, true));
    const relevantAdmins = admins.filter((a) => listingInAdminScope(a as any, {
      country: listingCountry,
      city: listing.city,
      location: listing.location,
    }));
    if (relevantAdmins.length > 0) {
      await db.insert(notificationsTable).values(relevantAdmins.map((a) => ({
        userId: a.id,
        actorId: req.userId!,
        type: moderationStatus === "rejected" ? "moderation_rejected" : "moderation_pending",
        listingId: listing.id,
      })));
    }
    // Seller: Message System + bell — under review / rejected (localized).
    void notifySellerListingModeration({
      sellerId: req.userId!,
      listingId: listing.id,
      listingTitle: listing.title,
      event: moderationStatus === "rejected" ? "rejected" : "pending",
      reason: eligibility.reason,
    });
  } else {
    // Auto-approved on create — confirm in Message System too.
    void notifySellerListingModeration({
      sellerId: req.userId!,
      listingId: listing.id,
      listingTitle: listing.title,
      event: "approved",
    });
  }

  let subcat: { name: string; slug: string } | null = null;
  if (listing.subcategoryId) {
    const [sc] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, listing.subcategoryId));
    subcat = sc ? { name: sc.name, slug: sc.slug } : null;
  }

  const formatted = await formatListing(listing, seller, cat, subcat, null, { includeUnapprovedMedia: true });
  res.status(201).json({
    ...formatted,
    verification: {
      decision: verification.verificationDecision,
      suggestions: verification.suggestions,
      allowsPublication: verification.allowsPublication,
      mode: verification.mode,
      categoryRecommendationMandatory: false,
      challengeAllowed: true,
    },
  });
  } catch (err: any) {
    req.log.error({ err }, "CREATE LISTING ERROR");
    const isSchemaError =
      typeof err?.message === "string" &&
      (err.message.includes("column") || err.message.includes("does not exist") || err.message.includes("relation"));
    const message = isSchemaError
      ? "Server configuration error. Please try again later or contact support."
      : (err?.message ?? "Failed to create listing. Please try again.");
    if (!res.headersSent) res.status(500).json({ error: message });
  }
});

// ─── GET /listings/my-count — total & active listing counts for logged-in user ─
router.get("/listings/my-count", requireAuth, async (req, res): Promise<void> => {
  const [activeRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(listingsTable)
    .where(and(
      eq(listingsTable.sellerId, req.userId!),
      eq(listingsTable.status, "available"),
      eq(listingsTable.moderationStatus, "approved"),
      sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended', 'archived')`,
    ));
  const [totalRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(listingsTable)
    .where(eq(listingsTable.sellerId, req.userId!));
  res.json({
    activeCount: Number(activeRow.count ?? 0),
    totalCount: Number(totalRow.count ?? 0),
  });
});

/**
 * POST /listings/search-history
 * Upsert a search term for the authenticated user.
 * Body: { query: string, category?: string }
 * Called silently from the Search page whenever the user types a meaningful query.
 * History is per account (userId) — same house / Wi-Fi never merges two people.
 */
router.post("/listings/search-history", requireAuth, async (req, res): Promise<void> => {
  try {
    const { query, category } = req.body as { query?: string; category?: string };
    if (!query || query.trim().length < 2) {
      res.status(400).json({ error: "query too short" });
      return;
    }
    const q = query.trim().toLowerCase().slice(0, 120);
    const categoryValue = typeof category === "string" && category.trim()
      ? category.trim().slice(0, 80)
      : null;

    await db
      .insert(searchHistoryTable)
      .values({
        userId: req.userId!,
        query: q,
        category: categoryValue,
        searchCount: 1,
        lastSearchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [searchHistoryTable.userId, searchHistoryTable.query],
        set: {
          searchCount: sql`${searchHistoryTable.searchCount} + 1`,
          lastSearchedAt: new Date(),
          ...(categoryValue ? { category: categoryValue } : {}),
        },
      });

    res.json({ ok: true });
  } catch (err: any) {
    // Non-blocking telemetry — search still works if history table is mid-migrate.
    req.log?.warn?.({ err }, "POST search-history ERROR — ignored");
    if (!res.headersSent) res.json({ ok: false, skipped: true });
  }
});

/**
 * GET /listings/search-history
 * Returns the user's top recent searches (max 10), ordered by frequency then recency.
 */
router.get("/listings/search-history", requireAuth, async (req, res): Promise<void> => {
  try {
    const rows = await db
      .select({ query: searchHistoryTable.query, count: searchHistoryTable.searchCount })
      .from(searchHistoryTable)
      .where(eq(searchHistoryTable.userId, req.userId!))
      .orderBy(desc(searchHistoryTable.searchCount), desc(searchHistoryTable.lastSearchedAt))
      .limit(10);
    res.json({ searches: rows });
  } catch (err: any) {
    // Table may not exist until startup migration runs — never break Search UI.
    req.log?.warn?.({ err }, "GET search-history ERROR — returning empty");
    if (!res.headersSent) res.json({ searches: [] });
  }
});

/**
 * GET /listings/personalized  ("Pour toi" / For You)
 * Continuous personalized pagination — every page stays personalized while
 * candidates remain. Backward-compatible: clients that ignore pagination still
 * receive listings[] + searches[].
 */
router.get("/listings/personalized", requireAuth, async (req, res): Promise<void> => {
  try {
    res.set("Cache-Control", "private, no-store");
    const uid = req.userId!;
    // Explicit browsing country wins over registration country (HT → Haiti).
    const requestedMarket = canonicalizeMarketplaceCountry(
      typeof req.query.country === "string" ? req.query.country : "",
    );
    const profileMarket = canonicalizeMarketplaceCountry(req.user?.country);
    const isAdminViewer = hasRole(req.user, "admin");
    let market = requestedMarket ?? profileMarket ?? null;
    if (isAdminViewer && market && req.user && !req.user.isSuperAdmin && !hasGlobalCountryAdminScope(req.user)) {
      const allowedCountries = getAdminScopeCountriesList(req.user);
      if (allowedCountries.length > 0 && !allowedCountries.some((c) => listingCountryMatchesViewer(c, market))) {
        market = null;
      }
    }
    const limit = clampFeedLimit(req.query.limit, 20);
    const mode = parseFeedMode(req.query.mode);
    const sessionId = String(req.query.sessionId || `s-${uid}`).slice(0, 64);
    const categoryFilter = String(req.query.category || "").trim() || null;

    const emptyPage = (extra: Record<string, unknown> = {}) => {
      res.json({
        listings: [],
        searches: [],
        personalized: mode === "for_you",
        degraded: false,
        feedMode: mode,
        pagination: { limit, nextCursor: null, hasMore: false },
        ...extra,
      });
    };

    if (!market) {
      emptyPage({ degraded: true });
      return;
    }

    const cursorState = decodeFeedCursor(String(req.query.cursor || ""), {
      userId: uid,
      mode,
      country: market,
      sessionId,
    });
    if (!cursorState) {
      res.status(400).json({ error: "Invalid cursor" });
      return;
    }
    const offset = cursorState.offset;
    const rankingNow = new Date();
    const since = new Date(Date.now() - 90 * 86400000);
    const emptyIds = [] as Array<{ id: number | null; at?: Date | null }>;

    const [historyRows, views, favorites, orders, feedbackRows] = await Promise.all([
      Promise.resolve(
        db
          .select({
            query: searchHistoryTable.query,
            searchCount: searchHistoryTable.searchCount,
            category: searchHistoryTable.category,
            lastSearchedAt: searchHistoryTable.lastSearchedAt,
          })
          .from(searchHistoryTable)
          .where(and(eq(searchHistoryTable.userId, uid), gte(searchHistoryTable.lastSearchedAt, since)))
          .orderBy(desc(searchHistoryTable.searchCount), desc(searchHistoryTable.lastSearchedAt))
          .limit(12),
      ).catch((err) => {
        req.log?.warn?.({ err }, "personalized: search_history unavailable — continuing");
        return [] as Array<{
          query: string;
          searchCount: number;
          category: string | null;
          lastSearchedAt: Date;
        }>;
      }),
      Promise.resolve(
        db
          .select({ id: listingViewsTable.listingId, at: listingViewsTable.viewedAt })
          .from(listingViewsTable)
          .where(and(eq(listingViewsTable.userId, uid), gte(listingViewsTable.viewedAt, since)))
          .orderBy(desc(listingViewsTable.viewedAt))
          .limit(60),
      ).catch(() => emptyIds),
      Promise.resolve(
        db
          .select({ id: favoritesTable.listingId, at: favoritesTable.createdAt })
          .from(favoritesTable)
          .where(eq(favoritesTable.userId, uid))
          .orderBy(desc(favoritesTable.createdAt))
          .limit(40),
      ).catch(() => emptyIds),
      Promise.resolve(
        db
          .select({ id: transactionsTable.listingId, at: transactionsTable.createdAt })
          .from(transactionsTable)
          .where(
            and(
              eq(transactionsTable.userId, uid),
              eq(transactionsTable.type, "purchase"),
              eq(transactionsTable.paymentStatus, "completed"),
              gte(transactionsTable.createdAt, since),
            ),
          )
          .orderBy(desc(transactionsTable.createdAt))
          .limit(25),
      ).catch(() => emptyIds),
      Promise.resolve(
        db.execute(sql`
          SELECT listing_id, seller_id, action
          FROM recommendation_feedback
          WHERE user_id = ${uid}
            AND created_at >= ${since}
          LIMIT 200
        `).then((r: any) => (r?.rows ?? r ?? []) as Array<{
          listing_id?: number;
          seller_id?: number | null;
          action?: string;
        }>),
      ).catch(() => [] as Array<{ listing_id?: number; seller_id?: number | null; action?: string }>),
    ]);

    const hiddenListingIds = new Set<number>();
    const hiddenSellerIds = new Set<number>();
    for (const row of feedbackRows) {
      const action = String(row.action || "");
      if ((action === "not_interested" || action === "hide_listing") && row.listing_id) {
        hiddenListingIds.add(Number(row.listing_id));
      }
      if (action === "hide_seller" && row.seller_id) {
        hiddenSellerIds.add(Number(row.seller_id));
      }
    }

    const signalWeights = new Map<number, number>();
    const viewCounts = new Map<number, number>();
    for (const row of views) {
      if (row.id == null) continue;
      viewCounts.set(row.id, (viewCounts.get(row.id) ?? 0) + 1);
      const decay = row.at ? calculateInterestDecay(new Date(row.at), rankingNow) : 1;
      const occ = viewCounts.get(row.id) ?? 1;
      const w = occ >= 3
        ? RECOMMENDATION_WEIGHTS.repeatView
        : occ >= 2
          ? RECOMMENDATION_WEIGHTS.meaningfulView
          : RECOMMENDATION_WEIGHTS.productView;
      signalWeights.set(row.id, (signalWeights.get(row.id) ?? 0) + w * decay);
    }
    for (const row of favorites) {
      if (row.id == null) continue;
      const decay = row.at ? calculateInterestDecay(new Date(row.at), rankingNow) : 1;
      signalWeights.set(
        row.id,
        (signalWeights.get(row.id) ?? 0) + RECOMMENDATION_WEIGHTS.favorite * decay,
      );
    }
    for (const row of orders) {
      if (row.id == null) continue;
      const decay = row.at ? calculateInterestDecay(new Date(row.at), rankingNow) : 1;
      signalWeights.set(
        row.id,
        (signalWeights.get(row.id) ?? 0) + RECOMMENDATION_WEIGHTS.completedPurchase * decay,
      );
    }

    const interests = new Map<number, number>();
    if (signalWeights.size) {
      const sources = await db
        .select({ id: listingsTable.id, category: listingsTable.categoryId })
        .from(listingsTable)
        .where(
          and(
            inArray(listingsTable.id, [...signalWeights.keys()]),
            ne(listingsTable.sellerId, uid),
            marketplaceCountrySqlCondition(listingsTable.country, market) as any,
          ),
        );
      for (const item of sources) {
        if (item.category == null) continue;
        interests.set(
          item.category,
          Math.min(18, (interests.get(item.category) ?? 0) + (signalWeights.get(item.id) ?? 0)),
        );
      }
    }

    const slugs = historyRows.flatMap((r) => (r.category ? [r.category] : []));
    if (slugs.length) {
      const cats = await db
        .select({ id: categoriesTable.id })
        .from(categoriesTable)
        .where(inArray(categoriesTable.slug, slugs));
      for (const cat of cats) {
        interests.set(
          cat.id,
          (interests.get(cat.id) ?? 0) + RECOMMENDATION_WEIGHTS.categorySearch,
        );
      }
    }

    const weightedTerms = historyRows.map((r) => ({
      query: r.query,
      weight: Math.min(
        10,
        Math.max(
          1,
          Number(r.searchCount) || 1,
        ) * (r.lastSearchedAt
          ? calculateInterestDecay(new Date(r.lastSearchedAt), rankingNow)
          : 1),
      ),
    }));
    const topTerms = weightedTerms.map((r) => r.query);

    const termConditions = topTerms.map(
      (term) =>
        or(
          ilike(listingsTable.title, `%${escapeIlikePattern(term)}%`),
          ilike(listingsTable.description, `%${escapeIlikePattern(term)}%`),
        )!,
    );

    // Include the viewer's own listings so a seller can confirm a new post on Home
    // ("Pour toi"). Diversity still caps how many consecutive cards share a seller.
    const baseConditions = [
      eq(listingsTable.status, "available"),
      eq(listingsTable.moderationStatus, "approved"),
      listingHasUsableImageSql(),
      publicListingNotQaSql(),
      or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0))!,
      marketplaceCountrySqlCondition(listingsTable.country, market) as any,
      sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('deleted','suspended','archived','rejected','sold')`,
    ];
    if (categoryFilter) {
      baseConditions.push(
        or(
          eq(categoriesTable.slug, categoryFilter),
          eq(listingsTable.categoryId, Number(categoryFilter) || -1),
        )!,
      );
    }
    excludeBlockedSellers(baseConditions, req.userId);
    if (hiddenListingIds.size) {
      baseConditions.push(sql`${listingsTable.id} NOT IN (${sql.join([...hiddenListingIds].map((id) => sql`${id}`), sql`,`)})`);
    }
    if (hiddenSellerIds.size) {
      baseConditions.push(sql`${listingsTable.sellerId} NOT IN (${sql.join([...hiddenSellerIds].map((id) => sql`${id}`), sql`,`)})`);
    }

    const geoUserP: GeoUser | null = buildSameCountryGeoUser(req.user, market);

    const proximitySqlP = geoUserP ? buildProximitySql(geoUserP) : sql<number>`(0)::int`;
    const distanceSqlP = geoUserP ? buildDistanceSql(geoUserP) : sql<number | null>`NULL::real`;

    const interestIds = [...interests.keys()];
    const matchFilter =
      termConditions.length || interestIds.length
        ? or(
            ...(termConditions.length ? termConditions : []),
            ...(interestIds.length ? [inArray(listingsTable.categoryId, interestIds)] : []),
          )
        : undefined;

    const selectPersonalized = () =>
      db
        .select({
          listings: listingsTable,
          users: usersTable,
          categories: categoriesTable,
          subcategories: subcategoriesTable,
          proximity: proximitySqlP,
          distanceKm: distanceSqlP,
        })
        .from(listingsTable)
        .innerJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
        .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
        .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id));

    type CandidateRow = Awaited<ReturnType<typeof selectPersonalized>>[number];

    const candidates = async (
      kind: "match" | "popular" | "new" | "nearby" | "promotions",
      take: number,
    ): Promise<CandidateRow[]> => {
      const whereParts = [...baseConditions];
      if (kind === "match" && matchFilter) whereParts.push(matchFilter);
      if (kind === "promotions") {
        whereParts.push(
          or(
            eq(listingsTable.isFeatured, true),
            ilike(listingsTable.title, "%promo%"),
            ilike(listingsTable.title, "%sale%"),
            ilike(listingsTable.title, "%soldes%"),
            ilike(listingsTable.title, "%rabais%"),
          )!,
        );
      }
      if (kind === "nearby" && geoUserP?.latitude == null) {
        // No coords — fall back to city/state proximity score only (no invented GPS).
      }

      let query = selectPersonalized().where(and(...whereParts)).$dynamic();

      if (kind === "popular") {
        query = query.orderBy(
          desc(listingsTable.viewCount),
          desc(listingsTable.favoriteCount),
          desc(listingsTable.createdAt),
          desc(listingsTable.id),
        );
      } else if (kind === "nearby") {
        query = query.orderBy(
          desc(proximitySqlP),
          sql`${distanceSqlP} ASC NULLS LAST`,
          desc(listingsTable.createdAt),
          desc(listingsTable.id),
        );
      } else if (kind === "match" && termConditions.length) {
        query = query.orderBy(
          sql`CASE WHEN ${or(...termConditions)} THEN 0 ELSE 1 END`,
          desc(listingsTable.createdAt),
          desc(listingsTable.id),
        );
      } else {
        query = query.orderBy(desc(listingsTable.createdAt), desc(listingsTable.id));
      }

      return query.limit(take);
    };

    // Bound candidate selection — grow with cursor so pages 2+ stay personalized
    // without downloading the entire catalog into memory.
    const poolSize = Math.min(500, Math.max(80, offset + limit * 5));

    let ranked: Array<{ id: number; row: CandidateRow; sellerId: number; categoryId: number | null }> = [];

    if (mode === "newest") {
      const rows = await candidates("new", offset + limit + 5);
      ranked = rows.map((r) => ({
        id: r.listings.id,
        row: r,
        sellerId: r.listings.sellerId,
        categoryId: r.listings.categoryId,
      }));
    } else if (mode === "nearby") {
      const rows = await candidates("nearby", offset + limit + 5);
      ranked = rows.map((r) => ({
        id: r.listings.id,
        row: r,
        sellerId: r.listings.sellerId,
        categoryId: r.listings.categoryId,
      }));
    } else if (mode === "popular") {
      const rows = await candidates("popular", offset + limit + 5);
      ranked = rows.map((r) => ({
        id: r.listings.id,
        row: r,
        sellerId: r.listings.sellerId,
        categoryId: r.listings.categoryId,
      }));
    } else if (mode === "promotions") {
      const [promo, popular] = await Promise.all([
        candidates("promotions", poolSize),
        candidates("popular", 40),
      ]);
      const wrap = (row: CandidateRow) => ({
        id: row.listings.id,
        row,
        sellerId: row.listings.sellerId,
        categoryId: row.listings.categoryId,
      });
      ranked = mixHomePicks(promo.map(wrap), popular.map(wrap), [], offset + limit + 10);
    } else {
      // for_you — continuous personalized mix (larger recent pool so new posts
      // surface for other accounts whose interests don't match yet).
      const [rows, popular, recent] = await Promise.all([
        matchFilter ? candidates("match", poolSize) : Promise.resolve([] as CandidateRow[]),
        candidates("popular", Math.min(60, poolSize)),
        candidates("new", Math.min(80, poolSize)),
      ]);

      const maxInterest = Math.max(1, ...[...interests.values(), 1]);
      const maxSignal = Math.max(1, ...[...signalWeights.values(), 1]);

      const matches = sortPersonalizedRank(
        rows.map((r) => {
          const searchRaw = scoreSearchRelevance(
            r.listings.title,
            r.listings.description,
            weightedTerms,
            null,
            r.categories?.name ?? null,
          );
          const catInterest = interests.get(r.listings.categoryId) ?? 0;
          const fav = favorites.some((f) => f.id === r.listings.id) ? 1 : 0;
          const purchased = orders.some((o) => o.id === r.listings.id) ? 1 : 0;
          const viewW = signalWeights.get(r.listings.id) ?? 0;
          const dist = r.distanceKm == null ? null : Number(r.distanceKm);
          const ageDays = r.listings.createdAt
            ? (rankingNow.getTime() - new Date(r.listings.createdAt).getTime()) / 86_400_000
            : 365;
          const freshness = Math.max(0, 1 - Math.min(1, ageDays / 60));
          const pop = Math.min(1, Number(r.listings.viewCount || 0) / 500);
          const score = calculateRecommendationScore({
            searchRelevance: Math.min(1, searchRaw / 50),
            categoryInterest: catInterest / maxInterest,
            brandInterest: 0,
            cartInterest: Math.min(1, viewW / maxSignal) * 0.4,
            favoriteInterest: fav,
            purchaseInterest: purchased,
            proximityScore: Math.min(1, Number(r.proximity ?? 0) / 3),
            freshnessScore: freshness,
            popularityScore: pop,
            repetitionPenalty: 0,
            negativeFeedbackPenalty: hiddenListingIds.has(r.listings.id) ? 1 : 0,
          });
          return {
            row: r,
            id: r.listings.id,
            relevance: score + catInterest + searchRaw,
            isBoosted: Boolean(r.listings.isBoosted),
            distanceKm: dist,
            proximity: Number(r.proximity ?? 0),
            createdAt: r.listings.createdAt,
          };
        }),
      );

      const wrap = (row: CandidateRow) => ({
        id: row.listings.id,
        row,
        sellerId: row.listings.sellerId,
        categoryId: row.listings.categoryId,
      });

      // Build a long mixed stream then slice by cursor offset.
      ranked = mixHomePicks(
        matches.map((m) => wrap(m.row)),
        popular.map(wrap),
        recent.map(wrap),
        offset + limit + 20,
      );
    }

    let pageSlice = diversifyProducts(
      ranked.slice(offset),
      limit,
      ranked.slice(Math.max(0, offset - 5), offset),
    );

    // First page: surface both the seller's own newest listings AND recent
    // country-wide listings (≤7 days) so every user in that country sees
    // newly posted products in Pour toi — not only the listing owner.
    // Then weave additional marketplace-fresh listings via injectFreshExploration.
    if (offset === 0 && mode === "for_you") {
      let pinCount = 0;
      const recentCutoff = new Date(rankingNow.getTime() - 7 * 86_400_000);
      const [ownRecent, countryRecent] = await Promise.all([
        selectPersonalized()
          .where(and(
            ...baseConditions,
            eq(listingsTable.sellerId, uid),
            gte(listingsTable.createdAt, recentCutoff),
          ))
          .orderBy(desc(listingsTable.createdAt), desc(listingsTable.id))
          .limit(3),
        selectPersonalized()
          .where(and(
            ...baseConditions,
            gte(listingsTable.createdAt, recentCutoff),
          ))
          .orderBy(desc(listingsTable.createdAt), desc(listingsTable.id))
          .limit(12),
      ]);
      const freshCombined = [...ownRecent, ...countryRecent].map((row) => ({
        id: row.listings.id,
        row,
        sellerId: row.listings.sellerId,
        categoryId: row.listings.categoryId,
      }));
      const pinnedFresh = diversifyProducts(
        freshCombined,
        Math.min(8, Math.max(4, Math.floor(limit / 2))),
      );
      if (pinnedFresh.length) {
        const pinnedIds = new Set(pinnedFresh.map((p) => p.id));
        const rest = pageSlice.filter((item) => !pinnedIds.has(item.id));
        pageSlice = [...pinnedFresh, ...rest].slice(0, limit);
        pinCount = pinnedFresh.length;
      }

      const freshRows = await candidates("new", 12);
      const fresh = freshRows.map((row) => ({
        id: row.listings.id,
        row,
        sellerId: row.listings.sellerId,
        categoryId: row.listings.categoryId,
      }));
      pageSlice = injectFreshExploration(pageSlice, fresh, {
        maxFresh: 4,
        limit,
        pinCount,
      });
    }

    const nextOffset = offset + pageSlice.length;
    const hasMore = nextOffset < ranked.length && pageSlice.length > 0;
    const nextCursor = hasMore
      ? encodeFeedCursor({
          userId: uid,
          mode,
          country: market,
          offset: nextOffset,
          sessionId: cursorState.sessionId,
        })
      : null;

    const listings = keepPublicListingsWithPhotos(
      await Promise.all(
        pageSlice.map(({ row: r }) => {
          const searchHit = scoreSearchRelevance(
            r.listings.title,
            r.listings.description,
            weightedTerms,
          ) > 0;
          const reasons = whyThisProductReasons({
            searchHit,
            favoriteRelated: favorites.some((f) => f.id === r.listings.id)
              || (r.listings.categoryId != null && interests.has(r.listings.categoryId)),
            categoryRelated: r.listings.categoryId != null && interests.has(r.listings.categoryId),
            nearby: Number(r.proximity ?? 0) >= 2,
            isNew: r.listings.createdAt
              ? rankingNow.getTime() - new Date(r.listings.createdAt).getTime() < 7 * 86_400_000
              : false,
            isSponsored: Boolean(r.listings.isBoosted),
          });
          return formatListing(r.listings, r.users, r.categories, r.subcategories, geoUserP, {
            distanceKm: r.distanceKm,
            proximityLevel: scoreToLevel(Number(r.proximity ?? 0)),
          }).then((formatted) => ({
            ...formatted,
            recommendationReasons: reasons,
          }));
        }),
      ),
    );

    res.json({
      listings,
      searches: topTerms,
      personalized: mode === "for_you",
      degraded: false,
      feedMode: mode,
      pagination: {
        limit,
        nextCursor,
        hasMore: Boolean(nextCursor),
      },
    });
  } catch (err: any) {
    req.log?.error?.({ err }, "GET personalized ERROR — returning empty feed");
    if (!res.headersSent) {
      res.json({
        listings: [],
        searches: [],
        personalized: false,
        degraded: true,
        feedMode: parseFeedMode(req.query.mode),
        pagination: { limit: clampFeedLimit(req.query.limit, 20), nextCursor: null, hasMore: false },
      });
    }
  }
});

/** Persist recommendation feedback (not interested / hide listing / hide seller). */
router.post("/recommendations/feedback", requireAuth, async (req, res): Promise<void> => {
  const uid = req.userId!;
  const listingId = Number(req.body?.listingId);
  const action = String(req.body?.action || "").trim();
  const allowed = new Set(["not_interested", "hide_listing", "hide_seller", "undo"]);
  if (!Number.isSafeInteger(listingId) || listingId <= 0 || !allowed.has(action)) {
    res.status(400).json({ error: "listingId and action are required" });
    return;
  }

  try {
    if (action === "undo") {
      await db.execute(sql`
        DELETE FROM recommendation_feedback
        WHERE user_id = ${uid} AND listing_id = ${listingId}
      `);
      res.json({ ok: true, undone: true });
      return;
    }

    let sellerId: number | null = null;
    if (action === "hide_seller") {
      const [row] = await db
        .select({ sellerId: listingsTable.sellerId })
        .from(listingsTable)
        .where(eq(listingsTable.id, listingId))
        .limit(1);
      sellerId = row?.sellerId ?? null;
      if (sellerId == null) {
        res.status(404).json({ error: "Listing not found" });
        return;
      }
      await db.execute(sql`
        INSERT INTO user_blocks (blocker_id, blocked_id)
        VALUES (${uid}, ${sellerId})
        ON CONFLICT DO NOTHING
      `);
    }

    await db.execute(sql`
      INSERT INTO recommendation_feedback (user_id, listing_id, seller_id, action)
      VALUES (${uid}, ${listingId}, ${sellerId}, ${action})
    `);
    res.json({ ok: true, action, listingId, sellerId });
  } catch (err: any) {
    req.log?.error?.({ err }, "POST recommendations/feedback failed");
    res.status(500).json({ error: "Could not save feedback" });
  }
});

router.get("/listings/:id", optionalAuth, async (req, res): Promise<void> => {
  try {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  // Named routes (/personalized, /search-history, …) must register above this handler.
  // Reject non-numeric ids so a mis-ordered route cannot look like a listing fetch.
  if (!/^\d+$/.test(String(rawId ?? ""))) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  const id = parseInt(rawId, 10);

  const [row] = await db.select().from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(eq(listingsTable.id, id));
   if (!row) { res.status(404).json({ error: "Listing not found" }); return; }
   if (req.userId && Number(req.userId) !== Number(row.listings.sellerId)) {
     const blocked = await db.execute(sql`SELECT 1 FROM user_blocks WHERE blocker_id = ${req.userId} AND blocked_id = ${row.listings.sellerId} LIMIT 1`);
     if (blocked.rows.length) { res.status(404).json({ error: "Listing not found" }); return; }
   }
   const isAdminD = hasRole(req.user, "admin");
   const isOwnerD = Number(req.userId) === Number(row.listings.sellerId);
   if (isAdminD && !isOwnerD && !listingInAdminScope(req.user!, {
     country: row.listings.country,
     city: row.listings.city,
     location: row.listings.location,
   })) {
     res.status(404).json({ error: "Listing not found" });
     return;
   }
   // Owners must still open their own listing to replace a missing photo.
   if (!hasUsableListingImage(row.listings.images) && !isAdminD && !isOwnerD) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
   if (isQaListing({ ...row.listings, sellerName: row.users?.name }) && !isAdminD && !isOwnerD) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  // Country isolation: explicit storefront browsing country (query ?country=) takes
  // precedence when provided; otherwise fall back to profile country for signed-in shoppers.
  // ISO codes (HT / DO / US) and aliases canonicalize to listing labels.
  if (!isAdminD && !isOwnerD && row.listings.country) {
    const profileCountry = canonicalizeMarketplaceCountry(req.user?.country);
    const selectedCountry = canonicalizeMarketplaceCountry(
      typeof req.query.country === "string" ? req.query.country : "",
    );
    const effectiveCountry = selectedCountry || profileCountry;
    if (!effectiveCountry) {
      res.status(400).json({
        error: req.userId
          ? "Your account country is required to view this listing. Update your profile country."
          : "Select a marketplace country.",
        code: "COUNTRY_REQUIRED",
      });
      return;
    }
    if (!listingCountryMatchesViewer(row.listings.country, effectiveCountry)) {
      // Distinct from genuine 404 — clients must offer a country switch, not "Listing not found".
      res.status(403).json({
        error: "This product is not available in your selected marketplace country.",
        code: "LISTING_COUNTRY_MISMATCH",
        listingCountry: row.listings.country,
        selectedCountry: effectiveCountry,
      });
      return;
    }
  }
  if (row.listings.moderationStatus !== "approved" && !isAdminD && !isOwnerD) {
    res.status(404).json({ error: "Listing not found" }); return;
  }
  if (
    !isPubliclyDiscoverable({
      status: row.listings.status,
      moderationStatus: row.listings.moderationStatus,
      lifecycleStatus: (row.listings as any).lifecycleStatus,
    }) && !isAdminD && !isOwnerD
  ) {
    res.status(404).json({ error: "Listing not found" }); return;
  }

  // View count is now tracked via dedicated POST /listings/:id/view endpoint
  // (with IP+user deduplication). The GET endpoint no longer auto-increments
  // to prevent bot inflation and refresh spam.

  let isFavorited = false;
  if (req.userId) {
    const [fav] = await db.select().from(favoritesTable)
      .where(and(eq(favoritesTable.userId, req.userId), eq(favoritesTable.listingId, id)));
    isFavorited = !!fav;
  }

  const geoUserD: GeoUser | null = req.user
    ? {
        country: req.user.country ?? null,
        state: (req.user as any).state ?? null,
        neighborhood: (req.user as any).neighborhood ?? null,
        location: req.user.location ?? null,
        latitude: (req.user as any).latitude ?? null,
        longitude: (req.user as any).longitude ?? null,
      }
    : null;

  // Fetch seller's verified MonCash number for direct P2P payment display.
  const [payoutAccount] = await db
    .select({ moncashNumber: sellerPayoutAccountsTable.moncashNumber, moncashVerified: sellerPayoutAccountsTable.moncashVerified })
    .from(sellerPayoutAccountsTable)
    .where(eq(sellerPayoutAccountsTable.userId, row.listings.sellerId));
  const sellerMonCashNumber = (payoutAccount?.moncashVerified && payoutAccount?.moncashNumber) ? payoutAccount.moncashNumber : null;

  const isOwnerDetail = Number(req.userId) === Number(row.listings.sellerId);
  const isStaffDetail = hasRole(req.user, "moderator");
  const base = await formatListing(row.listings, row.users!, row.categories, row.subcategories, geoUserD, {
    includeUnapprovedMedia: isOwnerDetail || isStaffDetail,
  });
  res.json({
    ...base,
    sellerPhone: publicSellerPhone(row.users?.phone, {
      isOwner: isOwnerDetail,
      isStaff: isStaffDetail,
      listing: base,
    }),
    isFavorited,
    isOwner: isOwnerDetail,
    sellerMonCashNumber,
  });
  } catch (err: any) {
    req.log.error({ err }, "GET LISTING BY ID ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Failed to load listing. Please try again." });
  }
});

async function updateListingHandler(req: any, res: any): Promise<void> {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (Number(existing.sellerId) !== Number(req.userId)) { res.status(403).json({ error: "Forbidden" }); return; }

  const parsed = UpdateListingBody.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path?.length ? issue.path.join(".") : null;
    const msg   = issue?.message ?? "Invalid data";
    res.status(400).json({ error: field ? `${field}: ${msg}` : msg });
    return;
  }
  if (parsed.data.price != null && (!Number.isFinite(parsed.data.price) || parsed.data.price <= 0)) {
    res.status(400).json({ error: "Enter a positive product price." });
    return;
  }
  const updatedImages = await verifiedListingPhotos(parsed.data.images ?? existing.images ?? [], req.userId!, existing.images ?? []);
  if (!updatedImages) {
    res.status(400).json({ error: "A listing must keep at least one product photo." });
    return;
  }
  const canChangeListingCountry =
    hasRole(req.user, "admin") &&
    !isAdminAccessSuspended(req.user);
  const updatedCountry = canChangeListingCountry
    ? (parsed.data.country ?? existing.country ?? "").trim()
    : (existing.country ?? "").trim();
  const submittedDeliveryMethod = parsed.data.deliveryMethod;
  if (submittedDeliveryMethod && !LOCAL_DELIVERY_METHODS.has(submittedDeliveryMethod)) {
    res.status(400).json({ error: "Invalid local delivery method." });
    return;
  }
  let listingDeliveryMethod: string | null;
  try {
    listingDeliveryMethod = resolveListingDeliveryMethod(updatedCountry, submittedDeliveryMethod, existing.deliveryMethod);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message });
    return;
  }

  // Defense in depth — the OpenAPI-generated schema currently allows any
  // string for `status`, but only three values are meaningful in our state
  // machine. Reject anything else so a malicious client can't write garbage.
  const ALLOWED_STATUSES = ["available", "sold", "removed"] as const;
  if (parsed.data.status !== undefined && !ALLOWED_STATUSES.includes(parsed.data.status as any)) {
    res.status(400).json({ error: `status must be one of ${ALLOWED_STATUSES.join(", ")}` });
    return;
  }

  const submittedListingVideoUrl = (parsed.data as any).listingVideoUrl as string | null | undefined;
  // Explicit null clears the product video; omit leaves it unchanged.
  const clearingListingVideo = submittedListingVideoUrl === null;
  const canonicalListingVideoUrl = clearingListingVideo
    ? null
    : submittedListingVideoUrl
      ? canonicalizeListingVideoUrl(submittedListingVideoUrl, req.userId!, existing.listingVideoUrl)
      : undefined;
  if (
    typeof submittedListingVideoUrl === "string"
    && submittedListingVideoUrl
    && normalizedVideoStorageKey(submittedListingVideoUrl)
    && !canonicalListingVideoUrl
  ) {
    res.status(400).json({ error: "Listing video upload proof is invalid or expired." });
    return;
  }
  // Adding/replacing a product video requires a video-enabled plan (admins/superadmins bypass).
  if (
    typeof submittedListingVideoUrl === "string"
    && submittedListingVideoUrl
    && canonicalListingVideoUrl
    && canonicalListingVideoUrl !== existing.listingVideoUrl
  ) {
    const editorIsAdmin = hasRole(req.user, "admin");
    const editorEntitlement = resolveSellerEntitlement(
      (req.user as { subscriptionPlan?: string | null })?.subscriptionPlan,
      (req.user as { subscriptionExpiresAt?: Date | string | null })?.subscriptionExpiresAt
        ? new Date(String((req.user as any).subscriptionExpiresAt))
        : null,
    );
    if (!editorIsAdmin && !editorEntitlement.videoEnabled) {
      res.status(403).json({
        error: "Listing video requires a plan that includes video.",
        upgradeRequired: true,
        eligible: ["native_business", "native_professional", "web_business", "web_professional"],
      });
      return;
    }
  }

  // Suspended listings cannot self-republish via edit — admin must clear suspension.
  if ((existing as any).lifecycleStatus === "suspended") {
    res.status(403).json({ error: "This listing is suspended. Contact support or wait for an admin review." });
    return;
  }

  const nextTitle = trimListingText(parsed.data.title ?? existing.title);
  const nextDescription = String(parsed.data.description ?? existing.description ?? "").trim();
  const taxonomyPatch = parsed.data as typeof parsed.data & {
    categoryId?: number;
    subcategoryId?: number | null;
  };
  const nextCategoryId = taxonomyPatch.categoryId ?? existing.categoryId;
  const nextSubcategoryId = taxonomyPatch.subcategoryId !== undefined ? taxonomyPatch.subcategoryId : existing.subcategoryId;
  // Price-only and stock-only updates must NOT re-run AI / eligibility.
  const contentChanged =
    nextTitle !== existing.title ||
    nextDescription !== existing.description ||
    JSON.stringify(updatedImages) !== JSON.stringify(existing.images ?? []) ||
    nextCategoryId !== existing.categoryId ||
    nextSubcategoryId !== existing.subcategoryId;

  const [cat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, nextCategoryId));
  if (!cat) {
    res.status(400).json({ error: "Invalid category", code: "INVALID_TAXONOMY" });
    return;
  }
  let subcat: { name: string; slug: string } | null = null;
  if (nextSubcategoryId) {
    const [sc] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, nextSubcategoryId));
    if (!sc) {
      res.status(400).json({ error: "Invalid subcategory", code: "INVALID_TAXONOMY" });
      return;
    }
    if (sc.parentId != null && sc.parentId !== nextCategoryId) {
      res.status(400).json({
        error: "The selected subcategory does not belong to the selected parent category.",
        code: "SUBCATEGORY_PARENT_MISMATCH",
      });
      return;
    }
    subcat = { name: sc.name, slug: sc.slug };
  }

  let eligibilityPatch: Record<string, unknown> = {};
  if (contentChanged) {
    const categoryChallengeAcknowledged = !!(req.body as any)?.categoryChallengeAcknowledged;
    const verification = await evaluateProductVerification({
      title: nextTitle,
      description: nextDescription,
      price: parsed.data.price ?? existing.price,
      imageUrls: updatedImages,
      categorySlug: cat?.slug,
      categoryName: cat?.name,
      subcategorySlug: subcat?.slug,
      subcategoryName: subcat?.name,
      sellerCountry: (req.user as any)?.country,
      listingCountry: updatedCountry,
      categoryChallengeAcknowledged,
    });
    const eligibility = verification;
    if (
      eligibility.rejectionCode === "VALIDATION_FAILED"
      || verification.verificationDecision === "CORRECTION_REQUIRED"
      || verification.verificationDecision === "REJECTED"
    ) {
      res.status(400).json({
        error: eligibility.reason,
        code: eligibility.rejectionCode || verification.verificationDecision,
        verificationDecision: verification.verificationDecision,
        suggestions: verification.suggestions,
        categoryRecommendationMandatory: false,
      });
      return;
    }
    eligibilityPatch = {
      moderationStatus: eligibility.decision,
      moderationRiskLevel: eligibility.riskLevel,
      moderationReason: eligibility.reason,
      moderationConfidence: eligibility.confidence,
      moderationFlags: eligibility.flags,
      moderationSource: eligibility.source === "policy" ? "rules" : eligibility.source,
      moderatedAt: new Date(),
      autoApproveAt:
        eligibility.decision === "pending"
          ? startListingAiReviewClock().autoApproveAt
          : null,
      eligibilityClass: eligibility.eligibilityClass.toLowerCase(),
      lifecycleStatus: eligibility.lifecycleOnInsert,
      rejectionCode: eligibility.rejectionCode,
      // Content edits that fail policy leave discovery; approved edits republish.
      status: eligibility.decision === "rejected"
        ? "removed"
        : (parsed.data.status === "sold" ? "sold" : eligibility.publishStatus),
      appealStatus: null,
      appealNote: null,
      appealAt: null,
      // New content = a fresh AI cycle. Any older AI/manual-review state is void.
      aiReviewState: null,
      aiReviewAttempts: 0,
      aiReviewNextAt: null,
      aiReviewResult: null,
    };
  }

  let listing;
  try {
    [listing] = await db.update(listingsTable).set({
      ...parsed.data,
      ...(parsed.data.title !== undefined ? { title: nextTitle } : {}),
      ...(parsed.data.description !== undefined ? { description: nextDescription } : {}),
      ...(parsed.data.images !== undefined ? { images: updatedImages } : {}),
      ...(canonicalListingVideoUrl !== undefined ? { listingVideoUrl: canonicalListingVideoUrl } : {}),
      country: updatedCountry || null,
      deliveryMethod: listingDeliveryMethod,
      ...eligibilityPatch,
    }).where(eq(listingsTable.id, id)).returning();
  } catch (updateErr: any) {
    if (String((updateErr.cause ?? updateErr).message || "").includes("MARKET_LIMIT")) {
      const lang = String(req.headers["accept-language"] || "").split(",")[0] || "en";
      const sellerPlan = String((req.user as any)?.subscriptionPlan || "basic");
      const sellerEnd = (req.user as any)?.subscriptionExpiresAt
        ? new Date((req.user as any).subscriptionExpiresAt)
        : null;
      const cap = resolveSellerEntitlement(sellerPlan, sellerEnd).marketListingLimit ?? 3;
      res.status(403).json(marketLimitPayload(cap, lang));
      return;
    }
    throw updateErr;
  }

  // Re-review any newly attached / replaced media versions.
  const imagesChanged = parsed.data.images !== undefined;
  const videoChanged = !!canonicalListingVideoUrl && canonicalListingVideoUrl !== existing.listingVideoUrl;
  if (imagesChanged || videoChanged) {
    void enqueueListingMedia({
      ownerId: req.userId!,
      listingId: listing.id,
      imageUrls: imagesChanged ? updatedImages : undefined,
      listingVideoUrl: videoChanged ? listing.listingVideoUrl : undefined,
    }).catch((err) => logger.warn({ err, listingId: listing.id }, "enqueue listing media failed"));
  }

  if (contentChanged) {
    void recordListingModerationEvent({
      listingId: listing.id,
      event: "content_changed",
      actorId: req.userId!,
      reason: "Seller edited the listing; moderation restarted on the new content",
    });
    void syncAdminReviewQueueNotice().catch(() => undefined);
  }

  if (contentChanged && eligibilityPatch.moderationStatus) {
    const event =
      eligibilityPatch.moderationStatus === "rejected"
        ? "rejected"
        : eligibilityPatch.moderationStatus === "pending"
          ? "pending"
          : eligibilityPatch.moderationStatus === "approved"
            ? "approved"
            : null;
    if (event) {
      void notifySellerListingModeration({
        sellerId: listing.sellerId,
        listingId: listing.id,
        listingTitle: listing.title,
        event,
        reason: event === "rejected" ? String(eligibilityPatch.moderationReason || "") : undefined,
      });
    }
  }

  const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, listing.sellerId));
  res.json(await formatListing(listing, seller, cat ?? null, subcat, null, { includeUnapprovedMedia: true }));
}

router.put("/listings/:id", requireAuth, updateListingHandler);
// Clients historically called PATCH; keep parity with PUT update semantics.
router.patch("/listings/:id", requireAuth, updateListingHandler);

/** Seller appeal / correction request for a rejected or pending listing. */
router.post("/listings/:id/appeal", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const note = String(req.body?.note ?? req.body?.message ?? "").trim().slice(0, 2000);
  if (!note) {
    res.status(400).json({ error: "Appeal note is required." });
    return;
  }
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (Number(existing.sellerId) !== Number(req.userId)) { res.status(403).json({ error: "Forbidden" }); return; }
  if (!["rejected", "pending"].includes(existing.moderationStatus) && (existing as any).lifecycleStatus !== "suspended") {
    res.status(400).json({ error: "Only pending, rejected, or suspended listings can be appealed." });
    return;
  }
  if ((existing as any).appealStatus === "open") {
    res.status(409).json({ error: "An appeal is already open for this listing." });
    return;
  }
  const [listing] = await db.update(listingsTable).set({
    appealStatus: "open",
    appealNote: note,
    appealAt: new Date(),
    appealResolvedAt: null,
    appealResolvedBy: null,
  } as any).where(eq(listingsTable.id, id)).returning();

  const admins = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.isAdmin, true)).limit(50);
  if (admins.length) {
    await db.insert(notificationsTable).values(admins.map((a) => ({
      userId: a.id,
      actorId: req.userId!,
      type: "listing_appeal",
      listingId: id,
      message: `Seller appealed listing #${id}`,
    }))).catch(() => {});
  }
  res.json({ ok: true, appealStatus: (listing as any).appealStatus, rejectionCode: (listing as any).rejectionCode, moderationReason: listing.moderationReason });
});

/**
 * Seller resubmit after editing a rejected listing — re-runs eligibility.
 * Prefer PUT with content changes (auto re-check); this endpoint forces re-evaluation.
 */
router.post("/listings/:id/resubmit", requireAuth, requireListingPublicationAccess, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (Number(existing.sellerId) !== Number(req.userId)) { res.status(403).json({ error: "Forbidden" }); return; }
  if ((existing as any).lifecycleStatus === "suspended") {
    res.status(403).json({ error: "Suspended listings cannot be resubmitted by the seller." });
    return;
  }
  const images = await verifiedListingPhotos(existing.images ?? [], req.userId!, existing.images ?? []);
  if (!images) {
    res.status(400).json({ error: "Add at least one valid product photo before resubmitting." });
    return;
  }
  const [cat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, existing.categoryId));
  let subcat: { name: string; slug: string } | null = null;
  if (existing.subcategoryId) {
    const [sc] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, existing.subcategoryId));
    subcat = sc ? { name: sc.name, slug: sc.slug } : null;
  }
  const verification = await evaluateProductVerification({
    title: existing.title,
    description: existing.description,
    price: existing.price,
    imageUrls: images,
    categorySlug: cat?.slug,
    categoryName: cat?.name,
    subcategorySlug: subcat?.slug,
    subcategoryName: subcat?.name,
    sellerCountry: (req.user as any)?.country,
    listingCountry: existing.country,
  });
  const eligibility = verification;
  if (
    verification.verificationDecision === "CORRECTION_REQUIRED"
    || verification.verificationDecision === "REJECTED"
    || eligibility.rejectionCode === "VALIDATION_FAILED"
  ) {
    res.status(400).json({
      error: eligibility.reason,
      code: eligibility.rejectionCode || verification.verificationDecision,
      verificationDecision: verification.verificationDecision,
      suggestions: verification.suggestions,
      categoryRecommendationMandatory: false,
    });
    return;
  }
  let listing;
  try {
    [listing] = await db.update(listingsTable).set({
      moderationStatus: eligibility.decision,
      moderationRiskLevel: eligibility.riskLevel,
      moderationReason: eligibility.reason,
      moderationConfidence: eligibility.confidence,
      moderationFlags: eligibility.flags,
      moderationSource: eligibility.source === "policy" ? "rules" : eligibility.source,
      moderatedAt: new Date(),
      autoApproveAt:
        eligibility.decision === "pending"
          ? startListingAiReviewClock().autoApproveAt
          : null,
      eligibilityClass: eligibility.eligibilityClass.toLowerCase(),
      lifecycleStatus: eligibility.lifecycleOnInsert,
      rejectionCode: eligibility.rejectionCode,
      status: eligibility.publishStatus,
      appealStatus: eligibility.decision === "approved" ? "resolved" : (existing as any).appealStatus,
      appealResolvedAt: eligibility.decision === "approved" ? new Date() : (existing as any).appealResolvedAt,
    } as any).where(eq(listingsTable.id, id)).returning();
  } catch (updateErr: any) {
    if (String((updateErr.cause ?? updateErr).message || "").includes("MARKET_LIMIT")) {
      const lang = String(req.headers["accept-language"] || "").split(",")[0] || "en";
      const sellerPlan = String((req.user as any)?.subscriptionPlan || "basic");
      const sellerEnd = (req.user as any)?.subscriptionExpiresAt
        ? new Date((req.user as any).subscriptionExpiresAt)
        : null;
      const cap = resolveSellerEntitlement(sellerPlan, sellerEnd).marketListingLimit ?? 3;
      res.status(403).json(marketLimitPayload(cap, lang));
      return;
    }
    throw updateErr;
  }
  if (eligibility.decision === "pending") {
    void notifySellerListingModeration({
      sellerId: listing.sellerId,
      listingId: listing.id,
      listingTitle: listing.title,
      event: "pending",
    });
  } else if (eligibility.decision === "approved") {
    void notifySellerListingModeration({
      sellerId: listing.sellerId,
      listingId: listing.id,
      listingTitle: listing.title,
      event: "approved",
    });
  } else if (eligibility.decision === "rejected") {
    void notifySellerListingModeration({
      sellerId: listing.sellerId,
      listingId: listing.id,
      listingTitle: listing.title,
      event: "rejected",
      reason: eligibility.reason,
    });
  }
  const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, listing.sellerId));
  const formatted = await formatListing(listing, seller, cat ?? null, subcat);
  res.json({
    ...formatted,
    verification: {
      decision: verification.verificationDecision,
      suggestions: verification.suggestions,
      allowsPublication: verification.allowsPublication,
      mode: verification.mode,
      categoryRecommendationMandatory: false,
    },
  });
});

router.delete("/listings/:id", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  try {
    const outcome = await db.transaction(async (tx) => {
      // Lock the listing so concurrent/retried DELETE requests cannot issue the
      // same paid-boost refund twice or partially repeat the cleanup.
      const [existing] = await tx
        .select()
        .from(listingsTable)
        .where(eq(listingsTable.id, id))
        .for("update");
      // DELETE is idempotent. Retried admin actions and stale cached detail
      // pages should succeed when the listing is already gone.
      if (!existing) return { status: 200 as const, alreadyMissing: true };

      const isOwner = Number(existing.sellerId) === Number(req.userId);
      const isScopedModerator =
        hasRole(req.user, "moderator") &&
        !isAdminAccessSuspended(req.user) &&
        listingInDestructiveAdminScope(req.user, existing);
      if (!isOwner && !isScopedModerator) {
        return { status: 403 as const, error: "Forbidden" };
      }

      let refundNotification: { amount: number; title: string } | null = null;
      const [activeBoost] = await tx
        .select()
        .from(boostsTable)
        .where(and(
          eq(boostsTable.listingId, id),
          eq(boostsTable.paymentStatus, "paid"),
          gt(boostsTable.expiresAt, new Date()),
        ))
        .orderBy(desc(boostsTable.createdAt))
        .limit(1);

      if (activeBoost) {
        const now = new Date();
        const startAt = (existing as any).boostStartAt
          ? new Date((existing as any).boostStartAt)
          : (activeBoost.createdAt ?? now);
        const expiresAt = activeBoost.expiresAt!;
        const totalMs = expiresAt.getTime() - new Date(startAt).getTime();
        const remainingMs = Math.max(0, expiresAt.getTime() - now.getTime());
        const refundRatio = totalMs > 0 ? remainingMs / totalMs : 0;
        const budget = (activeBoost as any).budget ?? 0;
        const refundUsd = parseFloat((budget * refundRatio).toFixed(2));

        if (refundUsd > 0) {
          await tx
            .update(promoWalletTable)
            .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundUsd}`, updatedAt: new Date() })
            .where(eq(promoWalletTable.userId, existing.sellerId));
          await tx.insert(walletTransactionsTable).values({
            userId: existing.sellerId,
            type: "boost_refund",
            amountUsd: refundUsd,
            status: "completed",
            note: `Rembourseman boost — lis efase: ${existing.title}`,
          });
          refundNotification = { amount: refundUsd, title: existing.title };
        }
      }

      // Preserve financial/chat/review history, but remove listing-specific data.
      await tx.update(transactionsTable).set({ listingId: null }).where(eq(transactionsTable.listingId, id));
      await tx.update(deliveriesTable).set({ listingId: null }).where(eq(deliveriesTable.listingId, id));
      await tx.update(conversationsTable).set({ listingId: null }).where(eq(conversationsTable.listingId, id));
      await tx.update(reviewsTable).set({ listingId: null }).where(eq(reviewsTable.listingId, id));
      await tx.delete(notificationsTable).where(eq(notificationsTable.listingId, id));

      const listingComments = await tx
        .select({ id: commentsTable.id })
        .from(commentsTable)
        .where(eq(commentsTable.listingId, id));
      if (listingComments.length > 0) {
        await tx
          .delete(commentLikesTable)
          .where(inArray(commentLikesTable.commentId, listingComments.map((comment) => comment.id)));
      }
      await tx.delete(commentsTable).where(eq(commentsTable.listingId, id));
      await tx.delete(listingViewsTable).where(eq(listingViewsTable.listingId, id));
      await tx.delete(offersTable).where(eq(offersTable.listingId, id));
      await tx.delete(favoritesTable).where(eq(favoritesTable.listingId, id));

      const listingBoosts = await tx
        .select({ id: boostsTable.id })
        .from(boostsTable)
        .where(eq(boostsTable.listingId, id));
      if (listingBoosts.length > 0) {
        await tx
          .delete(boostDailyImpressionsTable)
          .where(inArray(boostDailyImpressionsTable.boostId, listingBoosts.map((boost) => boost.id)));
      }
      await tx.delete(boostsTable).where(eq(boostsTable.listingId, id));
      await tx.delete(listingsTable).where(eq(listingsTable.id, id));

      // Removed listings were already subtracted by moderation. Available and
      // sold approved listings still contribute to the stored listing counters.
      if (existing.status !== "removed" && existing.moderationStatus === "approved") {
        await tx
          .update(categoriesTable)
          .set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` })
          .where(eq(categoriesTable.id, existing.categoryId));
        if (existing.subcategoryId) {
          await tx
            .update(categoriesTable)
            .set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` })
            .where(eq(categoriesTable.id, existing.subcategoryId));
        }
        await tx
          .update(usersTable)
          .set({ listingCount: sql`GREATEST(${usersTable.listingCount} - 1, 0)` })
          .where(eq(usersTable.id, existing.sellerId));
      }

      if (refundNotification) {
        await tx.insert(notificationsTable).values({
          userId: existing.sellerId,
          actorId: existing.sellerId,
          type: "boost_refund",
          listingId: null,
          message: `$${refundNotification.amount.toFixed(2)} remboursé sou FM Wallet ou — boost pou "${refundNotification.title}" anile akòz efaseman lis la.`,
          isRead: false,
        });
      }

      return { status: 200 as const };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ message: "Deleted" });
  } catch (err) {
    req.log.error({ err }, "[listings] delete failed");
    if (!res.headersSent) res.status(500).json({ error: "Could not delete listing. Please try again." });
  }
});

router.delete("/listings/:id/video", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  try {
    const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    if (Number(existing.sellerId) !== Number(req.userId)) { res.status(403).json({ error: "Forbidden" }); return; }

    const [updated] = await db
      .update(listingsTable)
      .set({ listingVideoUrl: null })
      .where(eq(listingsTable.id, id))
      .returning();

    const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, updated.sellerId));
    const [cat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, updated.categoryId));
    let subcat: { name: string; slug: string } | null = null;
    if (updated.subcategoryId) {
      const [sc] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, updated.subcategoryId));
      subcat = sc ? { name: sc.name, slug: sc.slug } : null;
    }
    res.json(await formatListing(updated, seller, cat ?? null, subcat));
  } catch (err) {
    req.log.error({ err }, "[listings] remove video failed");
    if (!res.headersSent) res.status(500).json({ error: "Could not remove video. Please try again." });
  }
});

router.post("/listings/:id/boost", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (Number(existing.sellerId) !== Number(req.userId) && !hasRole(req.user, "admin")) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const body = req.body as Record<string, unknown>;

  // Support both old plan-based API and new Facebook-like audience API
  const objective = String(body.objective ?? "auto");
  const audienceType = String(body.audienceType ?? "advantage_plus");
  const audienceName = body.audienceName ? String(body.audienceName) : null;
  const ageMin = body.ageMin ? parseInt(String(body.ageMin), 10) : 18;
  const ageMax = body.ageMax ? parseInt(String(body.ageMax), 10) : 65;
  const gender = String(body.gender ?? "all");
  const cities: string[] = Array.isArray(body.cities) ? body.cities.map(String) : [];
  const country = String(body.country ?? existing.country ?? "Haiti");
  const interests: string[] = Array.isArray(body.interests) ? body.interests.map(String) : [];
  const dailyBudget = body.dailyBudget ? parseFloat(String(body.dailyBudget)) : 5;
  const durationDays = body.durationDays ? parseInt(String(body.durationDays), 10) : 3;
  const paymentMethod = String(body.paymentMethod ?? "card");
  const paymentRef = body.paymentRef ? String(body.paymentRef) : null;

  if (dailyBudget < 1 || dailyBudget > 1000) {
    res.status(400).json({ error: "Daily budget must be $1–$1000" }); return;
  }
  if (durationDays < 1 || durationDays > 30) {
    res.status(400).json({ error: "Duration must be 1–30 days" }); return;
  }

  // Never trust a client-supplied paymentRef to mark a boost paid / activate feed placement.
  // Use /boost/initiate + /boost/confirm (Stripe/wallet) for paid activation.
  if (paymentRef || paymentMethod === "card" || paymentMethod === "stripe" || paymentMethod === "apple_pay" || paymentMethod === "google_pay") {
    res.status(400).json({
      error: "Use the Boost checkout flow to pay. Client payment references cannot activate a boost.",
      code: "USE_BOOST_CHECKOUT",
    });
    return;
  }

  const totalPrice = Math.round(dailyBudget * durationDays * 100) / 100;
  const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

  // Keep plan field for backward compatibility
  const plan = durationDays === 1 ? "1day" : durationDays <= 3 ? "3day" : "7day";

  // Wallet path only: debit first, then mark paid + activate.
  if (paymentMethod !== "wallet" && paymentMethod !== "fm_wallet") {
    res.status(400).json({
      error: "Unsupported boost payment method on this endpoint",
      code: "USE_BOOST_CHECKOUT",
    });
    return;
  }

  const { deductWalletHybrid } = await import("./wallet");
  const debit = await deductWalletHybrid(
    req.userId!,
    totalPrice,
    `Boost listing #${id} — ${durationDays}d`,
    "boost_debit",
    req.userId!,
  );
  if (!debit.ok) {
    const available = Math.round((((debit as any).promoBalance ?? 0) + ((debit as any).realBalance ?? 0)) * 100) / 100;
    res.status(402).json({
      error: `Insufficient wallet balance. Need $${totalPrice.toFixed(2)}, have $${available.toFixed(2)}`,
      code: "INSUFFICIENT_BALANCE",
    });
    return;
  }

  const [boost] = await db.insert(boostsTable).values({
    listingId: id,
    userId: req.userId!,
    plan,
    price: totalPrice,
    budget: totalPrice,
    dailyBudget,
    durationDays,
    objective,
    audienceType,
    audienceName,
    audienceCountry: country,
    audienceCities: cities.length > 0 ? cities : null,
    audienceCity: cities[0] ?? null,
    audienceAgeMin: ageMin,
    audienceAgeMax: ageMax,
    audienceGender: gender,
    audienceInterests: interests.length > 0 ? interests : null,
    paymentMethod: "wallet",
    paymentStatus: "paid",
    paymentRef: `wallet:${req.userId}:${Date.now()}`,
    expiresAt,
  }).returning();

  // Activate listing boost only after successful wallet debit.
  await db.update(listingsTable).set({
    isBoosted: true,
    boostStartAt: new Date(),
    boostExpiresAt: expiresAt,
    boostAudienceCountry: country,
    boostAudienceCities: cities.length > 0 ? cities : null,
    boostAudienceCity: cities[0] ?? null,
    boostAudienceAgeMin: ageMin,
    boostAudienceAgeMax: ageMax,
    boostAudienceGender: gender,
    boostAudienceInterests: interests.length > 0 ? interests : null,
    boostAudienceObjective: objective,
    boostAudienceType: audienceType,
    boostDailyBudget: dailyBudget,
    boostDurationDays: durationDays,
  }).where(eq(listingsTable.id, id));

  res.json({
    ...boost,
    expiresAt: boost.expiresAt.toISOString(),
    createdAt: boost.createdAt.toISOString(),
    totalPrice,
  });
});

router.post("/listings/:id/purchase", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (await hasContactOnlyListing([listing])) {
    res.status(409).json(contactOnlyError);
    return;
  }
  if (Number(listing.sellerId) === Number(req.userId)) { res.status(400).json({ error: "Cannot buy your own listing" }); return; }
  if (listing.status === "sold") { res.status(409).json({ error: "Listing already sold" }); return; }
  if ((listing as any).moderationStatus && (listing as any).moderationStatus !== "approved") {
    res.status(409).json({ error: "Listing is not available for purchase", code: "LISTING_NOT_APPROVED" });
    return;
  }

  const paymentMethod = String(req.body?.paymentMethod ?? "").trim();
  const paymentRef = String(req.body?.paymentRef ?? "").trim();
  // Card/Apple/SEPA must go through Stripe Checkout — never trust a client paymentRef.
  if (["card", "sepa", "apple", "stripe"].includes(paymentMethod)) {
    res.status(400).json({
      error: "Use Stripe Checkout for card payments",
      code: "USE_STRIPE_CHECKOUT",
    });
    return;
  }
  const ALLOWED_METHODS = ["usdt", "moncash", "natcash", "wallet"];
  if (!ALLOWED_METHODS.includes(paymentMethod)) { res.status(400).json({ error: "Invalid payment method" }); return; }
  if (paymentRef.length < 6) { res.status(400).json({ error: "Invalid payment reference" }); return; }
  // Off-platform rails require admin verification before funds are considered paid.
  const requiresManualVerification = paymentMethod === "usdt" || paymentMethod === "moncash" || paymentMethod === "natcash";
  const purchasePaymentStatus = paymentMethod === "wallet" ? "completed" : "pending_review";

  // Enforce the current seller geography for every new purchase, including older
  // listings. Existing orders retain their frozen settlement obligation.
  let requiresStripePayout: boolean;
  try {
    requiresStripePayout = await requireNewSalePayout(listing);
  } catch {
    res.status(409).json({ code: "STRIPE_SETUP_REQUIRED", error: NEW_SALE_PAYOUT_ERROR });
    return;
  }

  // Offer price override — buyer negotiated a custom price via the offers system.
  // If offerId is supplied, we validate it server-side and use the agreed price
  // instead of listing.price for all calculations (commission, wallet, transaction).
  const rawOfferId = typeof req.body?.offerId === "number" ? req.body.offerId : null;
  let productPrice = listing.price;
  // Convert non-USD listing currencies to USD for all financial calculations.
  // listing.price stores the value in the seller's chosen currency (HTG, DOP, etc.)
  // but all wallet charges, commissions and escrow amounts must be in USD.
  const listingCurrencyForPurchase = (listing as any).currency ?? (listing.country === "Haiti" ? "HTG" : "USD");
  if (listingCurrencyForPurchase === "HTG") {
    const { displayRate } = await getDisplayRate();
    productPrice = parseFloat((productPrice / displayRate).toFixed(2));
  } else if (listingCurrencyForPurchase === "DOP") {
    productPrice = parseFloat((productPrice / 59).toFixed(2));
  }
  if (rawOfferId !== null) {
    const [offerRow] = await db.select()
      .from(offersTable)
      .where(and(
        eq(offersTable.id, rawOfferId),
        eq(offersTable.listingId, id),
        eq(offersTable.buyerId, req.userId!),
        eq(offersTable.status, "accepted"),
      ));
    if (!offerRow) { res.status(400).json({ error: "Offer not found or not accepted for this listing" }); return; }
    // counterAmount = seller's counter that buyer accepted; amount = buyer's original that seller accepted
    productPrice = offerRow.counterAmount ?? offerRow.amount;
  }

  // Shipping details (required for purchases — needed to print delivery labels).
  const shipping = req.body?.shipping ?? {};
  const shippingName = String(shipping.name ?? "").trim();
  const shippingPhone = String(shipping.phone ?? "").trim();
  const shippingEmail = String(shipping.email ?? "").trim();
  const shippingStreet = String(shipping.street ?? "").trim();
  const shippingCity = String(shipping.city ?? "").trim();
  const shippingRegion = String(shipping.region ?? "").trim();
  if (shippingName.length < 2) { res.status(400).json({ error: "Shipping name is required" }); return; }
  if (shippingPhone.replace(/\D/g, "").length < 6) { res.status(400).json({ error: "A valid shipping phone is required" }); return; }
  if (shippingStreet.length < 3) { res.status(400).json({ error: "Shipping street address is required" }); return; }
  if (shippingCity.length < 2) { res.status(400).json({ error: "Shipping city is required" }); return; }
  if (shippingRegion.length < 2) { res.status(400).json({ error: "Shipping region/state is required" }); return; }
  if (shippingEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(shippingEmail)) { res.status(400).json({ error: "Invalid shipping email" }); return; }

  // Optional buyer-submitted promo code — validated server-side.
  const rawPromoCode = typeof req.body?.promoCode === "string" ? req.body.promoCode.trim().toUpperCase() : null;
  let appliedPromoCode: typeof promoCodesTable.$inferSelect | null = null;
  let discountAmount = 0;

  if (rawPromoCode) {
    const [promoRow] = await db.select().from(promoCodesTable)
      .where(and(eq(promoCodesTable.code, rawPromoCode), eq(promoCodesTable.active, true)));
    if (!promoRow) { res.status(400).json({ error: "Kòd promo sa a pa valab oswa inaktif" }); return; }
    if (promoRow.expiresAt && new Date(promoRow.expiresAt) < new Date()) {
      res.status(400).json({ error: "Kòd promo sa a ekspire" }); return;
    }
    if (promoRow.maxUses !== null && promoRow.usesCount >= promoRow.maxUses) {
      res.status(400).json({ error: "Kòd promo sa a rive nan limit itilizasyon li" }); return;
    }
    const [userUse] = await db.select({ count: sql<number>`count(*)::int` }).from(promoCodeUsesTable)
      .where(and(eq(promoCodeUsesTable.codeId, promoRow.id), eq(promoCodeUsesTable.userId, req.userId!)));
    if ((userUse?.count ?? 0) >= promoRow.maxUsesPerUser) {
      res.status(400).json({ error: "Ou deja itilize kòd sa a" }); return;
    }
    if (productPrice < promoRow.minOrderValue) {
      res.status(400).json({ error: `Kòmand minimòm pou kòd sa a: $${promoRow.minOrderValue.toFixed(2)}` }); return;
    }
    if (promoRow.discountType === "percent") {
      discountAmount = parseFloat(((productPrice * promoRow.discountValue) / 100).toFixed(2));
    } else {
      discountAmount = Math.min(promoRow.discountValue, productPrice);
    }
    appliedPromoCode = promoRow;
  }

  // Optional delivery fee submitted by the buyer (validated/calculated on the frontend
  // using the /api/delivery/calculate-price endpoint; server trusts the value with a
  // reasonable sanity cap).
  const rawDeliveryFee = typeof req.body?.deliveryFeeUsd === "number" ? req.body.deliveryFeeUsd : null;
  let safeDeliveryFee = rawDeliveryFee !== null && rawDeliveryFee > 0 && rawDeliveryFee < 500 ? rawDeliveryFee : 0;
  let deliveryMethodForTx = typeof req.body?.deliveryMethod === "string" ? req.body.deliveryMethod : null;
  try {
    const shipping = resolveDominicanCheckout(listing, deliveryMethodForTx);
    if (shipping) { safeDeliveryFee = shipping.fee; deliveryMethodForTx = shipping.method; }
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const deliveryPickupCityForTx = typeof req.body?.deliveryPickupCity === "string" ? req.body.deliveryPickupCity : null;
  const deliveryTypeForTx = listing.country === "Dominican Republic" ? "delivery" : typeof req.body?.deliveryType === "string" ? req.body.deliveryType : "delivery";
  const buyerProposedFeeForTx = listing.country !== "Dominican Republic" && typeof req.body?.buyerProposedDeliveryFee === "number" && req.body.buyerProposedDeliveryFee > 0 ? req.body.buyerProposedDeliveryFee : null;

  // ── Referral surcharge — $0.50 charged to referred buyers on purchases > $14.99 ─
  const REFERRAL_SURCHARGE = 0.50;
  let referralFee = 0;
  let buyerReferredByUserId: number | null = null;
  if (productPrice > 14.99) {
    const [buyerRef] = await db.select({ referredByUserId: usersTable.referredByUserId })
      .from(usersTable).where(eq(usersTable.id, req.userId!));
    buyerReferredByUserId = buyerRef?.referredByUserId ?? null;
    if (buyerReferredByUserId) referralFee = REFERRAL_SURCHARGE;
  }

  // Commission breakdown — computed authoritatively on the server using
  // current rules (new-seller promo / category override / platform default).
  // Delivery fee is passed through so buyerTotal correctly includes it.
  const commission = await quoteForListing(
    { sellerId: listing.sellerId, categoryId: listing.categoryId, price: productPrice },
    paymentMethod,
    safeDeliveryFee || null,
  );

  // Wallet / promo payment: verify + pre-deduct balance BEFORE marking listing sold.
  // If the listing transaction fails afterward, we refund — avoiding orphaned charges.
  let walletDeducted = false;
  if (paymentMethod === "wallet") {
    const effectivePrice = productPrice - discountAmount;
    // Buyer pays product price + delivery fee + referral surcharge (if applicable)
    const walletChargeTotal = effectivePrice + safeDeliveryFee + referralFee;
    const result = await deductWalletHybrid(
      req.userId!,
      walletChargeTotal,
      `Purchase listing #${id} — "${listing.title}"${safeDeliveryFee > 0 ? ` + livrezon $${safeDeliveryFee.toFixed(2)}` : ""}${referralFee > 0 ? ` + frè referans $${referralFee.toFixed(2)}` : ""}`,
      "purchase_debit",
      req.userId!,
    );
    if (!result.ok) {
      res.status(402).json({
        error: result.error,
        promoBalance: result.promoBalance,
        realBalance: result.realBalance,
      });
      return;
    }
    walletDeducted = true;
  }

  // Atomic purchase: conditional UPDATE of listing.status guarded by status='available',
  // then insert the transaction (UNIQUE INDEX on payment_ref enforces idempotency).
  // Any failure inside db.transaction() rolls back the UPDATE so we never end up with
  // a "sold" listing without a recorded payment.
  //
  // Stock-aware decrement:
  //   • stockQuantity === null → single-item listing → mark sold immediately
  //   • stockQuantity > 1     → decrement, keep status='available'
  //   • stockQuantity === 1   → decrement to 0, mark sold
  // The WHERE clause guards stock_quantity > 0 to prevent overselling on concurrent purchases.
  let updated: typeof listingsTable.$inferSelect | null = null;
  let insertedTxId: number | null = null;
  const hasStock = listing.stockQuantity !== null && listing.stockQuantity !== undefined;
  try {
    const result = await db.transaction(async (tx) => {
      let upd: (typeof listingsTable.$inferSelect)[];
      if (!hasStock) {
        // Single-item listing — mark sold immediately
        upd = await tx.update(listingsTable)
          .set({ status: "sold" })
          .where(and(eq(listingsTable.id, id), eq(listingsTable.status, "available")))
          .returning();
      } else {
        // Multi-stock listing — decrement atomically; mark sold only when stock hits 0
        upd = await tx.update(listingsTable)
          .set({
            stockQuantity: sql`GREATEST(0, ${listingsTable.stockQuantity} - 1)`,
            status: sql`CASE WHEN ${listingsTable.stockQuantity} <= 1 THEN 'sold' ELSE 'available' END`,
          } as any)
          .where(and(
            eq(listingsTable.id, id),
            eq(listingsTable.status, "available"),
            sql`${listingsTable.stockQuantity} > 0`,
          ))
          .returning();
      }
      if (upd.length === 0) {
        throw Object.assign(new Error("ALREADY_SOLD"), { httpStatus: 409, body: { error: "Listing already sold or out of stock" } });
      }
      const [txRow] = await tx.insert(transactionsTable).values({
        userId: req.userId!,
        listingId: id,
        requiresStripePayout,
        sellerUserId: listing.sellerId,
        type: "purchase",
        amount: productPrice,
        currency: (listing.currency ?? (listing.country === "Haiti" ? "HTG" : "USD")) as string,
        paymentMethod,
        paymentStatus: purchasePaymentStatus,
        paymentRef,
        description: requiresManualVerification
          ? `Purchase of "${listing.title}" (awaiting payment verification)`
          : `Purchase of "${listing.title}"`,
        shippingName,
        shippingPhone,
        shippingEmail: shippingEmail || null,
        shippingStreet,
        shippingCity,
        shippingRegion,
        // Commission split — frozen at sale time so historical orders are
        // unaffected by later platform-rate changes.
        commissionRate: commission.rate,
        commissionAmount: commission.commissionAmount,
        sellerEarnings: commission.sellerEarnings,
        // Wallet/promo/MonCash: buyer fee = 0 (exempt)
        buyerFeeRate: commission.buyerFeeRate,
        buyerFeeAmount: commission.buyerFeeAmount,
        // Delivery fee — charged to buyer at checkout; paid to driver on delivery
        deliveryFeeUsd: safeDeliveryFee > 0 ? safeDeliveryFee : null,
        deliveryMethod: deliveryMethodForTx,
        deliveryPickupCity: deliveryPickupCityForTx,
        deliveryDestCity: shippingCity ?? null,
        deliveryType: deliveryTypeForTx,
        buyerProposedDeliveryFee: buyerProposedFeeForTx,
        buyerTotal: commission.buyerTotal,
        listingCurrency: listing.currency ?? "USD",
        listingPriceOriginal: listing.price,
      }).returning({ id: transactionsTable.id });
      return { listing: upd[0], txId: txRow.id };
    });
    updated = result.listing;
    insertedTxId = result.txId;
  } catch (e: any) {
    // Wallet was pre-deducted — refund it since the listing transaction failed.
    if (walletDeducted) {
      const effectivePrice = productPrice - discountAmount;
      const walletChargeTotal = effectivePrice + safeDeliveryFee;
      await db.update(promoWalletTable)
        .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${walletChargeTotal}`, updatedAt: new Date() })
        .where(eq(promoWalletTable.userId, req.userId!))
        .catch(refundErr => req.log.error({ err: refundErr }, "[purchase] wallet refund failed"));
    }
    if (e?.httpStatus) { res.status(e.httpStatus).json(e.body); return; }
    // Postgres unique violation = idempotent replay of the same payment reference.
    if (e?.code === "23505" || /unique/i.test(String(e?.message))) {
      res.status(409).json({ error: "This payment reference has already been used" }); return;
    }
    req.log.error({ err: e }, "[purchase] transaction failed");
    res.status(500).json({ error: "Could not complete purchase" }); return;
  }

  // Record promo code use + update usage counter (best-effort, non-fatal).
  if (appliedPromoCode) {
    await Promise.all([
      db.insert(promoCodeUsesTable).values({
        codeId: appliedPromoCode.id,
        userId: req.userId!,
        transactionId: insertedTxId,
        discountAmount,
        originalPrice: listing.price,
      }),
      db.update(promoCodesTable)
        .set({ usesCount: sql`${promoCodesTable.usesCount} + 1` })
        .where(eq(promoCodesTable.id, appliedPromoCode.id)),
    ]).catch(e => req.log.error({ err: e }, "[purchase] promo code recording failed"));
  }

  // Referral commission: 5% of Flexa net revenue; one per referred user (purchase or sale).
  if (insertedTxId && Number(commission.commissionAmount) > 0) {
    void import("../lib/referralCommissions")
      .then(async ({ awardReferralCommission }) => {
        if (buyerReferredByUserId) {
          await awardReferralCommission({
            referrerUserId: buyerReferredByUserId,
            referredUserId: req.userId!,
            transactionId: insertedTxId!,
            platformRevenueAmount: Number(commission.commissionAmount) || 0,
            purchaseAmount: productPrice,
            currency: listing.currency || "USD",
            sourceType: "purchase",
          });
        }
        // First sale path: referred seller's first qualifying sale.
        const [sellerRef] = await db
          .select({ referredByUserId: usersTable.referredByUserId })
          .from(usersTable)
          .where(eq(usersTable.id, listing.sellerId))
          .limit(1);
        if (sellerRef?.referredByUserId) {
          await awardReferralCommission({
            referrerUserId: sellerRef.referredByUserId,
            referredUserId: listing.sellerId,
            transactionId: insertedTxId!,
            platformRevenueAmount: Number(commission.commissionAmount) || 0,
            purchaseAmount: productPrice,
            currency: listing.currency || "USD",
            sourceType: "sale",
          });
        }
      })
      .catch((commErr) => {
        req.log.error({ err: commErr }, "[purchase] commission award failed (non-fatal)");
      });
  }

  // Best-effort notifications (non-critical).
  // Seller is told the item sold; buyer gets an order-confirmation receipt.
  await db.insert(notificationsTable).values([
    { userId: listing.sellerId, actorId: req.userId!, type: "purchase", listingId: id, referenceId: insertedTxId },
    { userId: req.userId!, actorId: listing.sellerId, type: "order_confirmed", listingId: id, referenceId: insertedTxId },
  ]).catch((e) => { req.log.error({ err: e }, "[purchase] notification insert failed"); });

  // Urgent push alert to seller + their store manager (direct wallet purchase)
  const sellerPushBody = requiresManualVerification
    ? `New ${paymentMethod.toUpperCase()} order for "${listing.title}" — wait for payment verification before shipping.`
    : `You received a new order for "${listing.title}". Get the package ready!`;
  void sendPushToUser(listing.sellerId, {
    title: requiresManualVerification ? "Order pending payment verification" : "🛍️ New Order Received!",
    body: sellerPushBody,
    url: insertedTxId ? `/orders/${insertedTxId}` : "/sales",
    tag: `new-order-${insertedTxId ?? Date.now()}`,
  });
  void sendNewOrderAlertsForSeller(listing.sellerId, {
    title: requiresManualVerification ? "Order pending payment verification" : "🛍️ New Order Received!",
    body: sellerPushBody,
    data: { url: insertedTxId ? `/orders/${insertedTxId}` : "/sales" },
    sound: "default",
    channelId: "orders",
    priority: "high",
    ttl: 300,
  });

  // Congratulatory push notification to buyer (best-effort).
  const buyerPushBody = requiresManualVerification
    ? "Nou resevwa demann ou. Peman w ap verifye anvan vandè a prepare kòmand lan."
    : "Mèsi pou konfyans ou. Kòmand ou an konfime epi vandè ap prepare li pou ou.";
  void sendPushToUser(req.userId!, {
    title: requiresManualVerification ? "Peman ap verifye" : "Felisitasyon pou achte ou! 🎉",
    body: buyerPushBody,
    url: insertedTxId ? `/orders/${insertedTxId}` : "/orders",
    tag: `purchase-congrats-${insertedTxId}`,
  });
  void sendExpoPushToUser(req.userId!, {
    title: requiresManualVerification ? "Peman ap verifye" : "Felisitasyon pou achte ou! 🎉",
    body: buyerPushBody,
    data: { url: insertedTxId ? `/orders/${insertedTxId}` : "/orders" },
    sound: "default",
  });

  const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, updated!.sellerId));
  const [cat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, updated!.categoryId));
  res.json({
    ...await formatListing(updated!, seller, cat ?? null, null),
    discountAmount,
    promoCodeApplied: appliedPromoCode?.code ?? null,
    transactionId: insertedTxId ?? null,
    paymentStatus: purchasePaymentStatus,
    awaitingPaymentVerification: requiresManualVerification,
  });
});

// ─── POST /listings/:id/view — deduplicated view counter ─────────────────────
// Counted only when:
//   – A real browser has observed the post for ≥2.5 seconds (enforced client-side)
//   – The same IP+user has NOT viewed this listing in the last 30 minutes
// Server-side deduplication prevents refresh spam and bot inflation.
router.post("/listings/:id/view", optionalAuth, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (!id) { res.status(400).json({ error: "Invalid listing" }); return; }

  // Privacy-preserving IP fingerprint — we store the hash, never the raw IP
  const rawIp =
    (Array.isArray(req.headers["x-forwarded-for"])
      ? req.headers["x-forwarded-for"][0]
      : req.headers["x-forwarded-for"])?.split(",")[0]?.trim()
    ?? req.ip
    ?? "unknown";
  const ipHash = createHash("sha256").update(rawIp).digest("hex");
  const userId = req.userId ?? null;
  const country = (req.body?.country as string | null) ?? null;
  const cooldownAgo = new Date(Date.now() - 30 * 60 * 1000);

  try {
    const [existingListing] = await db
      .select({ viewCount: listingsTable.viewCount })
      .from(listingsTable)
      .where(eq(listingsTable.id, id))
      .limit(1);
    if (!existingListing) { res.status(404).json({ error: "Not found" }); return; }

    // Dedup: same IP OR same logged-in user within the 30-minute window
    const dupParts = [eq(listingViewsTable.ipHash, ipHash)];
    if (userId) dupParts.push(eq(listingViewsTable.userId, userId));
    const dupFilter = and(
      eq(listingViewsTable.listingId, id),
      gte(listingViewsTable.viewedAt, cooldownAgo),
      or(...dupParts),
    );

    const [dup] = await db
      .select({ id: listingViewsTable.id })
      .from(listingViewsTable)
      .where(dupFilter)
      .limit(1);

    if (dup) {
      res.json({ viewCount: existingListing.viewCount ?? 0, counted: false });
      return;
    }

    // Record the unique view event
    await db.insert(listingViewsTable).values({ listingId: id, userId, ipHash, country, viewedAt: new Date() });

    // Increment the canonical counter
    const [updated] = await db
      .update(listingsTable)
      .set({ viewCount: sql`COALESCE(${listingsTable.viewCount}, 0) + 1` })
      .where(eq(listingsTable.id, id))
      .returning({ viewCount: listingsTable.viewCount });

    if (!updated) { res.status(404).json({ error: "Not found" }); return; }

    // Push real-time update to everyone watching this listing's video post page
    emitListingEngagement(id, { viewCount: updated.viewCount });

    res.json({ viewCount: updated.viewCount, counted: true });
  } catch (err) {
    req.log.error({ err }, "POST /listings/:id/view error");
    res.status(500).json({ error: "Failed to track view" });
  }
});

// ─── POST /listings/:id/share — increment share counter ──────────────────────
// Optionally auth (guests can share too); simply tracks the count.
router.post("/listings/:id/share", optionalAuth, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (!id) { res.status(400).json({ error: "Invalid listing" }); return; }
  try {
    const [updated] = await db
      .update(listingsTable)
      .set({ sharesCount: sql`${listingsTable.sharesCount} + 1` })
      .where(eq(listingsTable.id, id))
      .returning({ sharesCount: listingsTable.sharesCount, sellerId: listingsTable.sellerId });
    if (!updated) { res.status(404).json({ error: "Not found" }); return; }

    // Notify seller when a logged-in user (who is not the seller) shares
    if (req.userId && Number(req.userId) !== Number(updated.sellerId)) {
      await db.insert(notificationsTable).values({
        userId: updated.sellerId, actorId: req.userId, type: "share", listingId: id,
      }).catch(() => {});
    }

    res.json({ sharesCount: updated.sharesCount });
  } catch {
    res.status(500).json({ error: "Failed to track share" });
  }
});

// ─── POST /listings/:id/impression — record boost impression ─────────────────
// Called when a boosted video post is displayed on screen.
router.post("/listings/:id/impression", optionalAuth, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (!id) { res.status(400).json({ error: "Invalid listing" }); return; }
  try {
    const today = new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"
    const [boost] = await db
      .select({
        id: boostsTable.id,
        budget: boostsTable.budget,
        impressions: boostsTable.impressions,
      })
      .from(boostsTable)
      .where(and(
        eq(boostsTable.listingId, id),
        eq(boostsTable.paymentStatus, "paid"),
        gt(boostsTable.expiresAt, new Date()),
      ))
      .orderBy(desc(boostsTable.createdAt))
      .limit(1);
    if (boost) {
      const [listing] = await db.select({ dailyBudget: listingsTable.boostDailyBudget })
        .from(listingsTable).where(eq(listingsTable.id, id)).limit(1);
      const [daily] = await db.select({ impressionCount: boostDailyImpressionsTable.impressionCount })
        .from(boostDailyImpressionsTable).where(and(
          eq(boostDailyImpressionsTable.boostId, boost.id),
          eq(boostDailyImpressionsTable.date, today),
        )).limit(1);
      // Hard stop when lifetime delivery would exceed the authorized campaign budget.
      const authorizedBudget = Number(boost.budget ?? 0);
      if (authorizedBudget > 0) {
        const lifetimeCap = Math.floor(authorizedBudget * BOOST_IMPRESSIONS_PER_USD);
        if ((boost.impressions ?? 0) >= lifetimeCap) {
          res.json({ ok: true, capped: true, reason: "campaign_budget" });
          return;
        }
      }
      if (!isWithinPromaxDailyBudget(listing?.dailyBudget, daily?.impressionCount ?? 0)) {
        res.json({ ok: true, capped: true, reason: "daily_budget" });
        return;
      }
      await Promise.all([
        // Increment lifetime impressions
        db
          .update(boostsTable)
          .set({ impressions: sql`${boostsTable.impressions} + 1` })
          .where(eq(boostsTable.id, boost.id)),
        // Upsert today's daily impression count for budget-cap enforcement
        db
          .insert(boostDailyImpressionsTable)
          .values({ boostId: boost.id, date: today, impressionCount: 1 })
          .onConflictDoUpdate({
            target: [boostDailyImpressionsTable.boostId, boostDailyImpressionsTable.date],
            set: { impressionCount: sql`${boostDailyImpressionsTable.impressionCount} + 1` },
          }),
      ]);
    }
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Failed to track impression" });
  }
});

router.post("/listings/:id/mark-sold", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (Number(existing.sellerId) !== Number(req.userId)) { res.status(403).json({ error: "Forbidden" }); return; }

  const update = decrementStock(existing);
  const [listing] = await db.update(listingsTable).set(update).where(eq(listingsTable.id, id)).returning();
  const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, listing.sellerId));
  const [cat] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, listing.categoryId));
  res.json(await formatListing(listing, seller, cat ?? null, null));
});

/**
 * Compute the stock/status update for a single sale.
 * - stockQuantity === null  → single-item listing, just mark sold
 * - stockQuantity > 1       → decrement, keep available
 * - stockQuantity <= 1      → decrement to 0, mark sold
 */
function decrementStock(listing: typeof listingsTable.$inferSelect): Partial<typeof listingsTable.$inferInsert> {
  if (listing.stockQuantity === null || listing.stockQuantity === undefined) {
    return { status: "sold" };
  }
  const next = listing.stockQuantity - 1;
  return next > 0
    ? { stockQuantity: next }
    : { stockQuantity: 0, status: "sold" };
}

// ─── PATCH /listings/:id/restock ──────────────────────────────────────────────
//
// Seller quickly adds stock to a listing. If the listing was "sold" and had
// stockQuantity=0 it is automatically re-set to "available".

router.patch("/listings/:id/restock", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  if (!id || Number.isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const add = parseInt(String(req.body?.add ?? "0"), 10);
  if (!add || add < 1 || add > 9999) { res.status(400).json({ error: "add must be 1-9999" }); return; }

  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  if (Number(existing.sellerId) !== Number(req.userId)) { res.status(403).json({ error: "Forbidden" }); return; }

  const currentQty = existing.stockQuantity ?? 0;
  const newQty = currentQty + add;
  const willActivate = existing.status === "sold";
  if (willActivate) {
    if (!await verifiedListingPhotos(existing.images, req.userId!, existing.images ?? [])) {
      res.status(400).json({ error: "Upload a valid product photo before restocking." });
      return;
    }
    const acceptLang = String(req.headers["accept-language"] || "").split(",")[0] || "en";
    const quota = await assertCanActivateMarketListing({
      sellerId: req.userId!,
      isAdmin: hasRole(req.user, "admin"),
      lang: acceptLang,
      alreadyActive: false,
    });
    if (!quota.ok) {
      res.status(quota.status).json(quota.body);
      return;
    }
  }
  const newStatus = willActivate ? "available" : existing.status;

  let updated;
  try {
    [updated] = await db
      .update(listingsTable)
      .set({ stockQuantity: newQty, status: newStatus })
      .where(eq(listingsTable.id, id))
      .returning();
  } catch (updateErr: any) {
    if (String((updateErr.cause ?? updateErr).message || "").includes("MARKET_LIMIT")) {
      const lang = String(req.headers["accept-language"] || "").split(",")[0] || "en";
      const sellerPlan = String((req.user as any)?.subscriptionPlan || "basic");
      const sellerEnd = (req.user as any)?.subscriptionExpiresAt
        ? new Date((req.user as any).subscriptionExpiresAt)
        : null;
      const cap = resolveSellerEntitlement(sellerPlan, sellerEnd).marketListingLimit ?? 3;
      res.status(403).json(marketLimitPayload(cap, lang));
      return;
    }
    throw updateErr;
  }

  res.json({ ok: true, stockQuantity: updated.stockQuantity, status: updated.status });
});

// ─── Search History ────────────────────────────────────────────────────────────

export default router;
