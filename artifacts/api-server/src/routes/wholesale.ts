import { loadShowStockBySellerIds, wholesaleManagedSellerIds, viewerOwnsWholesaleProduct } from "../lib/wholesaleViewer";
import { validCount, validListingCounts } from "../lib/wholesaleInput";
import { wholesaleChatDenial, wholesaleChatScope } from "../lib/wholesaleChatAccess";
import { transitionWholesaleOrder } from "../lib/wholesaleOrderState";
import { catalogCountries, selectedCatalogCountries, catalogFilter, matchesCatalogCountry, mayManageCatalog, wholesaleRecordFilter } from "../lib/catalogScope";
import { canonicalizeMarketplaceCountry } from "../lib/marketplaceCountryEligibility";
import { Router } from "express";
import { limitModuleWrites } from "../lib/moduleWriteRateLimit";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  notificationsTable,
  userBlocksTable,
  conversationsTable,
  messagesTable,
  wholesalePriceTiersTable,
  wholesaleSellerSettingsTable,
  wholesaleProductsTable,
  wholesaleWarehousesTable,
  wholesaleInventoryTable,
  wholesaleFavoritesTable,
  wholesaleProductLikesTable,
  wholesaleProductCommentsTable,
  wholesaleInquiriesTable,
  wholesaleQuotationsTable,
  wholesaleOrdersTable,
  wholesaleDisputesTable,
  wholesaleReviewsTable,
  wholesaleReportsTable,
  wholesaleTeamMembersTable,
  wholesaleCompareTable,
  sellerIdentityProfilesTable,
} from "@workspace/db";
import { getRole, isAdminAccessSuspended, hasRole, requireAuth, optionalAuth, requireNotRestricted } from "../middlewares/auth";
import {
  WHOLESALE_COMMENT_MAX_LEN,
  WHOLESALE_COMMENT_PAGE_SIZE,
  isWholesaleCommentSpam,
  normalizeWholesaleCommentBody,
  parseWholesaleSocialAction,
} from "../lib/wholesaleProductSocial";
import { requireSellerModule } from "../middlewares/sellerModules";
import {
  countriesMatch,
  countryColumnMatches,
  escapeIlikePattern,
  isWarehouseBuyerVisible,
  normalizeWholesaleCountry,
  parsePagination,
  resolveBuyerCountry,
  sqlCountryCanon,
} from "../lib/wholesaleCountry";
import {
  WHOLESALE_CARD_MESSAGE_TYPE,
  buildWholesaleCardPayload,
  serializeWholesaleCard,
  wholesaleCardClientMessageId,
  wholesaleCardPreview,
} from "../lib/wholesaleChatCard";
import {
  clampWholesaleQty,
  validateWholesaleQuantity,
  isWholesaleConfigComplete,
  parseWholesaleTiers,
  validateWholesalePublishFields,
} from "../lib/wholesalePackaging";
import {
  isWarehouseCompleteForAutoApprove,
  normalizePostalForCountry,
  postalRequiredForCountry,
  validateCoordinates,
  validateWarehouse,
} from "../lib/wholesaleWarehouseValidation";
import {
  geocodeManualAddress,
  postalsConsistent,
  resolveWarehouseAddress,
  searchWarehouseAddresses,
  validatePostalForCountry,
} from "../lib/wholesaleWarehouseAddress";
import rateLimit from "express-rate-limit";
import {
  WHOLESALE_CATEGORIES,
  canonicalizeWholesaleCategory,
  findWholesaleCategory,
  isWholesaleQaListing,
  wholesaleCategoryMatchKeys,
} from "../lib/wholesaleTaxonomy";
import { validateMarketplaceCategoryForm } from "../lib/marketplaceFormSchemas";
import { emitConvUpdate, emitNewMessage } from "../lib/socketServer";
import { publicDisplayName } from "../lib/publicDisplayName";
import {
  moduleReviewApiFields,
  rejectModuleReviewFields,
  startModuleReviewClock,
} from "../lib/modulePublicationReview";
import { logAdminAction } from "../lib/auditLogger";
import {
  currenciesForWarehouseCountry,
  decideWarehouseCreateStatus,
  detectDuplicateWarehouse,
  emptyEvidence,
  isCurrencyAllowedForCountry,
  isWarehouseVerifiedForPublish,
  loadSellerIdentityVerified,
  normalizeWarehouseStatus,
  parseAddressVisibility,
  parseWarehouseType,
  serializeOwnerWarehouse,
  serializePublicWarehouse,
  serializeMapPin,
} from "../lib/wholesaleWarehouseVerification";
import { getWholesaleSellerSettlementStatus } from "../lib/wholesaleStripe";

const router = Router();
router.use(limitModuleWrites);

/** Keep in sync with marketplace `WHOLESALE_PUBLIC_LAUNCH`. */
const WHOLESALE_PUBLIC_LAUNCH = true;

/** Super Admin — used for elevated wholesale ops (verify depot, SA self-chat, etc.). */
function isWholesaleSuperAdmin(user: { isSuperAdmin?: boolean; role?: string | null } | null | undefined): boolean {
  if (!user) return false;
  return !!user.isSuperAdmin || getRole(user as any) === "superadmin";
}

/** Menu / API browse while public launch is false: Super Admin, Admin, Moderator. */
function canAccessWholesaleStaff(
  user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin || user.isAdmin) return true;
  const role = String(getRole(user as any) || user.role || "").trim().toLowerCase();
  return role === "superadmin" || role === "admin" || role === "moderator";
}

/**
 * Staff who can switch marketplace country in the app (matches mobile
 * `hasMinRole(..., "moderator")`). When true, catalog browse honors `?country=`
 * so admins preview the same verified inventory a buyer in that country sees.
 */
function canWholesaleStaffBrowseCountry(
  user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined,
): boolean {
  return hasRole(user as any, "moderator");
}

export {
  countriesMatch,
  isWarehouseBuyerVisible,
  normalizeWholesaleCountry,
  parsePagination,
  resolveBuyerCountry,
} from "../lib/wholesaleCountry";

/** Shared SQL predicates: product must sit in an owned, active, verified depot. */
function buyerVerifiedWarehouseConds() {
  return [
    eq(wholesaleWarehousesTable.verificationStatus, "verified"),
    eq(wholesaleWarehousesTable.isActive, true),
    sql`${wholesaleWarehousesTable.sellerId} = ${wholesaleProductsTable.sellerId}`,
    sql`${sqlCountryCanon(wholesaleWarehousesTable.country)} = ${sqlCountryCanon(wholesaleProductsTable.country)}`,
  ];
}

/** Buyer-visible product for one marketplace country. */
function buyerVisibleWarehouseConds(buyerCountry: string) {
  return [
    ...buyerVerifiedWarehouseConds(),
    countryColumnMatches(wholesaleProductsTable.country, buyerCountry),
  ];
}

async function loadProductWithWarehouse(productId: number) {
  const [row] = await db
    .select({
      product: wholesaleProductsTable,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleProductsTable)
    .leftJoin(wholesaleWarehousesTable, eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id))
    .where(eq(wholesaleProductsTable.id, productId))
    .limit(1);
  return row ?? null;
}

/**
 * Module access:
 * - Public launch ON → optional auth (guests may browse; token still attaches profile).
 * - Public launch OFF → authenticated staff only.
 * Seller/admin write routes use requireWholesaleAuthAccess.
 */
async function requireWholesaleAccess(req: Parameters<typeof requireAuth>[0], res: Parameters<typeof requireAuth>[1], next: Parameters<typeof requireAuth>[2]) {
  if (WHOLESALE_PUBLIC_LAUNCH) {
    await optionalAuth(req, res, next);
    return;
  }
  await requireAuth(req, res, async () => {
    if (canAccessWholesaleStaff(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Wholesale preview is Admin / Moderator only" });
  });
}

/** Authenticated wholesale actions (favorites, inquiries, seller tools). */
async function requireWholesaleAuthAccess(req: Parameters<typeof requireAuth>[0], res: Parameters<typeof requireAuth>[1], next: Parameters<typeof requireAuth>[2]) {
  await requireAuth(req, res, async () => {
    if (WHOLESALE_PUBLIC_LAUNCH || canAccessWholesaleStaff(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Wholesale preview is Admin / Moderator only" });
  });
}

function sanitizeHttpsUrlList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const u = String(item || "").trim();
    if (!/^https:\/\//i.test(u)) continue;
    if (/^(data:|blob:|file:)/i.test(u)) continue;
    out.push(u);
    if (out.length >= max) break;
  }
  return out;
}

function sanitizeOptionalHttpsUrl(raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  const u = String(raw).trim();
  if (!/^https:\/\//i.test(u)) return null;
  if (/^(data:|blob:|file:)/i.test(u)) return null;
  return u.slice(0, 2048);
}

const WHOLESALE_HOUR_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

function normalizeWholesaleHours(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const day of WHOLESALE_HOUR_DAYS) {
    const value = String((raw as Record<string, unknown>)[day] ?? "").trim().slice(0, 40);
    if (value) out[day] = value;
  }
  return out;
}

router.get("/wholesale/seller/settings", requireWholesaleAuthAccess, async (req, res) => {
  const [settings] = await db.select().from(wholesaleSellerSettingsTable)
    .where(eq(wholesaleSellerSettingsTable.sellerId, req.userId!));
  res.json({
    settings: settings
      ? {
          company: settings.company,
          chatAuto: settings.chatAuto,
          showStock: settings.showStock,
          logoUrl: settings.logoUrl ?? null,
          coverUrl: settings.coverUrl ?? null,
          hours: normalizeWholesaleHours((settings as any).hours),
        }
      : {
          company: "",
          chatAuto: true,
          showStock: true,
          logoUrl: null,
          coverUrl: null,
          hours: {},
        },
  });
});

router.put("/wholesale/seller/settings", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const { company, chatAuto, showStock, logoUrl, coverUrl, hours } = req.body ?? {};
  if (typeof company !== "string" || company.trim().length > 160 ||
      typeof chatAuto !== "boolean" || typeof showStock !== "boolean") {
    res.status(400).json({ error: "Invalid seller settings" });
    return;
  }
  // Preserve existing hours when the client omits the field (older clients / settings-only saves).
  let nextHours = normalizeWholesaleHours(hours);
  if (hours === undefined) {
    const [existing] = await db
      .select({ hours: wholesaleSellerSettingsTable.hours })
      .from(wholesaleSellerSettingsTable)
      .where(eq(wholesaleSellerSettingsTable.sellerId, req.userId!))
      .limit(1);
    nextHours = normalizeWholesaleHours(existing?.hours);
  }
  const values = {
    company: company.trim(),
    chatAuto,
    showStock,
    logoUrl: sanitizeOptionalHttpsUrl(logoUrl),
    coverUrl: sanitizeOptionalHttpsUrl(coverUrl),
    hours: nextHours,
  };
  await db.insert(wholesaleSellerSettingsTable).values({ sellerId: req.userId!, ...values })
    .onConflictDoUpdate({ target: wholesaleSellerSettingsTable.sellerId, set: values });
  res.json({ settings: values });
});

function shapeWarehouse(
  row: typeof wholesaleWarehousesTable.$inferSelect,
  sellerName?: string | null,
  opts?: { confidential?: boolean },
) {
  const review = moduleReviewApiFields({
    reviewStatus: row.verificationStatus,
    status: row.verificationStatus,
    reviewSubmittedAt: (row as any).reviewSubmittedAt,
    autoApproveAt: (row as any).autoApproveAt,
    rejectionReason: row.rejectionReason,
    rejectedAt: (row as any).rejectedAt,
    rejectedBy: (row as any).rejectedBy,
  });
  if (opts?.confidential) {
    return { ...serializeOwnerWarehouse(row, sellerName), ...review };
  }
  const pub = serializePublicWarehouse(row, sellerName);
  if (pub) return { ...pub, ...review };
  // Non-verified public browse: city/country only (never street/GPS/docs).
  return {
    id: row.id,
    sellerId: row.sellerId,
    sellerName: sellerName ?? null,
    name: row.name,
    country: row.country,
    region: row.region,
    city: row.city,
    address: null,
    postalCode: null,
    email: null,
    phone: null,
    latitude: null,
    longitude: null,
    photos: [],
    logoUrl: (row as any).logoUrl ?? null,
    coverImageUrl: (row as any).coverImageUrl ?? null,
    description: (row as any).description ?? null,
    warehouseType: String((row as any).warehouseType || "private"),
    addressVisibility: "private",
    acceptsCustomers: !!(row as any).acceptsCustomers,
    verificationStatus: normalizeWarehouseStatus(row.verificationStatus),
    isActive: row.isActive,
    ...review,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function pauseWarehouseListings(warehouseId: number, sellerId: number): Promise<void> {
  await db
    .update(wholesaleProductsTable)
    .set({ status: "archived", updatedAt: new Date() } as any)
    .where(and(
      eq(wholesaleProductsTable.warehouseId, warehouseId),
      eq(wholesaleProductsTable.sellerId, sellerId),
      eq(wholesaleProductsTable.status, "active"),
    ));
}

function shapeProduct(
  row: typeof wholesaleProductsTable.$inferSelect,
  seller: { id: number; name: string; avatar: string | null } | null,
  tiers: Array<typeof wholesalePriceTiersTable.$inferSelect> = [],
  warehouse: typeof wholesaleWarehousesTable.$inferSelect | null = null,
  opts?: { hideStock?: boolean },
) {
  const hideStock = !!opts?.hideStock;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    unitPrice: row.unitPrice,
    currency: row.currency,
    images: row.images ?? [],
    videos: (row as { videos?: string[] | null }).videos ?? [],
    category: row.category,
    categorySlug: row.categorySlug,
    categoryAttributes: hideStock ? undefined : row.categoryAttributes,
    country: row.country,
    city: row.city,
    warehouseId: row.warehouseId,
    warehouseName: row.warehouseName ?? warehouse?.name ?? null,
    warehouseCity: row.warehouseCity ?? warehouse?.city ?? null,
    warehouse: warehouse ? shapeWarehouse(warehouse) : null,
    minOrderQty: row.minOrderQty,
    wholesaleUnitType: row.wholesaleUnitType,
    itemsPerPackage: Math.max(1, Number((row as any).itemsPerPackage) || 1),
    quantityIncrement: Math.max(1, Number((row as any).quantityIncrement) || 1),
    wholesaleConfigComplete: isWholesaleConfigComplete(row),
    // showStock=false must hide stock from non-owners in API responses, not only UI.
    stockQuantity: hideStock ? null : row.stockQuantity,
    stockVisible: !hideStock,
    sku: row.sku,
    status: row.status,
    ...moduleReviewApiFields({
      reviewStatus: (row as any).reviewStatus,
      reviewSubmittedAt: (row as any).reviewSubmittedAt,
      autoApproveAt: (row as any).autoApproveAt,
      rejectionReason: (row as any).rejectionReason,
      rejectedAt: (row as any).rejectedAt,
      rejectedBy: (row as any).rejectedBy,
    }),
    contactOnly: row.contactOnly,
    offersLocalDelivery: row.offersLocalDelivery,
    offersWarehousePickup: row.offersWarehousePickup,
    sellerId: row.sellerId,
    sellerName: seller?.name ?? null,
    sellerAvatar: seller?.avatar ?? null,
    tiers: tiers
      .slice()
      .sort((a, b) => a.minQuantity - b.minQuantity)
      .map((t) => ({
        id: t.id,
        minQuantity: t.minQuantity,
        maxQuantity: t.maxQuantity,
        unitPrice: t.unitPrice,
      })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Keep public launch metadata for menu / hub. */
router.get("/wholesale/launch", (req, res): void => {
  const raw = process.env.FLEXA_WHOLESALE_PUBLIC_URL || process.env.FLEXA_WHOLESALE_BASE_URL || "";
  const base = raw.trim().replace(/\/$/, "") || null;
  const langRaw = String(req.query.lang ?? "").trim().toLowerCase();
  const lang = /^[a-z]{2}(-[a-z0-9]+)?$/.test(langRaw) ? langRaw.split("-")[0] : null;
  const url =
    base && lang
      ? `${base}${base.includes("?") ? "&" : "?"}lang=${encodeURIComponent(lang)}`
      : base;
  res.json({
    configured: !!base,
    url,
    label: "Flexa Wholesale",
    native: true,
    publicLaunch: WHOLESALE_PUBLIC_LAUNCH,
    lang: lang || null,
    categories: WHOLESALE_CATEGORIES,
  });
});

/* ─── Warehouses ─────────────────────────────────────────────────────────── */

router.get("/wholesale/warehouses", requireWholesaleAccess, async (req, res): Promise<void> => {
  const mine = String(req.query.mine ?? "") === "1";
  // Public Accueil/Fabricants: never auto-elevate into pending/unverified catalog.
  // Explicit ?admin=1 is required for staff audits (keeps QA fixtures off buyer UI).
  const requestsAdmin = String(req.query.admin ?? "") === "1";
  const adminAll = requestsAdmin && (getRole(req.user) === "admin" || getRole(req.user) === "superadmin") && !isAdminAccessSuspended(req.user);
  if (requestsAdmin && !adminAll) { res.status(403).json({ error: "Admin only" }); return; }
  const staffBrowse = canWholesaleStaffBrowseCountry(req.user);
  if ((mine || adminAll) && !req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const userId = req.userId!;
  const { limit, offset } = parsePagination(req.query);

  // Seller management (`mine`) must never be rejected for missing buyer country.
  // Staff with the marketplace country switcher honor ?country= (buyer-visible rules).
  const resolved = resolveBuyerCountry({
    queryCountry: String(req.query.country ?? ""),
    profileCountry: req.user?.country ?? null,
    mine,
    admin: !mine && (adminAll || staffBrowse),
  });
  if (resolved.error && !mine && !adminAll && !resolved.allCountries) {
    res.status(400).json({ error: resolved.error });
    return;
  }
  const country = resolved.country;

  const conds = [];
  if (staffBrowse && !mine) conds.push(catalogFilter("wholesale_warehouses", catalogCountries(req.user!)));
  if (mine) {
    const managedSellerIds = await wholesaleManagedSellerIds(userId);
    conds.push(inArray(wholesaleWarehousesTable.sellerId, managedSellerIds));
    // Sellers see all their depots across countries (pending / inactive included).
    // Optional country query is intentionally NOT applied — multi-country ownership.
  } else if (adminAll) {
    conds.push(catalogFilter("wholesale_warehouses", selectedCatalogCountries(req.user!, req.query.country)));
    const status = String(req.query.status ?? "").trim();
    if (status) {
      conds.push(eq(wholesaleWarehousesTable.verificationStatus, status));
    }
  } else {
    // Buyer / staff country-preview browse: only active verified depots.
    // Public users must never bypass verification with verified=0.
    conds.push(eq(wholesaleWarehousesTable.isActive, true));
    conds.push(eq(wholesaleWarehousesTable.verificationStatus, "verified"));
    if (!resolved.allCountries) {
      if (!country) {
        res.status(400).json({ error: "COUNTRY_REQUIRED" });
        return;
      }
      conds.push(countryColumnMatches(wholesaleWarehousesTable.country, country));
    }
  }

  const whereClause = and(...conds);
  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(wholesaleWarehousesTable)
    .where(whereClause);
  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      warehouse: wholesaleWarehousesTable,
      sellerName: usersTable.name,
      sellerAvatar: usersTable.avatar,
    })
    .from(wholesaleWarehousesTable)
    .leftJoin(usersTable, eq(wholesaleWarehousesTable.sellerId, usersTable.id))
    .where(whereClause)
    .orderBy(desc(wholesaleWarehousesTable.createdAt))
    .limit(limit)
    .offset(offset);

  const visible = mine || adminAll
    ? rows
    : rows.filter(
        (r) =>
          !isWholesaleQaListing({
            title: r.warehouse.name,
            sellerName: r.sellerName,
            description: null,
            sku: null,
          }),
      );

  res.json({
    warehouses: visible.map((r) => {
      const shaped = shapeWarehouse(r.warehouse, r.sellerName, { confidential: mine || (adminAll && !!req.user?.isSuperAdmin) });
      return adminAll ? { ...shaped, sellerAvatar: r.sellerAvatar ?? null } : shaped;
    }),
    pagination: {
      limit,
      offset,
      total: mine || adminAll ? total : Math.max(0, total - (rows.length - visible.length)),
      hasMore: offset + rows.length < total,
    },
    countryFilter: !mine && !adminAll ? country : country,
  });
});

const warehouseAddressLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many address searches. Please wait a moment." },
});

const wholesaleWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many wholesale requests. Please wait a moment." },
});

async function applyWarehouseAddress(body: Record<string, unknown>, country: string, address: string, postalCode: string | null) {
  const source = body.addressSource === "suggestion" ? "suggestion" : "manual";
  const placeId = typeof body.placeId === "string" ? body.placeId.trim().slice(0, 180) : "";
  let city = body.city != null ? String(body.city).trim().slice(0, 80) : "";
  let region = body.region != null ? String(body.region).trim().slice(0, 80) : "";
  let latitude = body.latitude != null && body.latitude !== "" ? Number(body.latitude) : null;
  let longitude = body.longitude != null && body.longitude !== "" ? Number(body.longitude) : null;
  let nextPostal = postalCode;
  let addressValidated = false;
  let resolvedPlaceId: string | null = source === "suggestion" && placeId ? placeId : null;

  if (source === "suggestion" && placeId) {
    try {
      const details = await resolveWarehouseAddress(placeId, country);
      city = details.city || city;
      region = details.region || region;
      latitude = details.latitude;
      longitude = details.longitude;
      if (!nextPostal && details.postalCode) nextPostal = details.postalCode;
      if (nextPostal && details.postalCode && !postalsConsistent(nextPostal, details.postalCode)) {
        return { error: "POSTAL_MISMATCH" as const };
      }
      // Coordinates alone are not proof of a verified commercial address.
      addressValidated = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message === "COUNTRY_MISMATCH") return { error: "COUNTRY_MISMATCH" as const };
      // Place expired or provider unavailable — keep the typed address.
      resolvedPlaceId = null;
    }
  } else {
    const geo = await geocodeManualAddress(address, country);
    if (geo) {
      city = geo.city || city;
      region = geo.region || region;
      latitude = geo.latitude;
      longitude = geo.longitude;
      if (!nextPostal && geo.postalCode) nextPostal = geo.postalCode;
      // Manual geocoding may fill city/region/GPS, but does not auto-verify the address.
      addressValidated = false;
    } else {
      // Manual addresses stay valid when geocoding returns nothing.
      latitude = Number.isFinite(latitude as number) ? latitude : null;
      longitude = Number.isFinite(longitude as number) ? longitude : null;
    }
  }

  if (nextPostal) {
    const normalizedPostal = normalizePostalForCountry(country, nextPostal);
    const postalErr = validatePostalForCountry(country, normalizedPostal);
    if (postalErr) {
      // A geocoder postal must not block a save when the seller left the field empty.
      if (!postalCode) nextPostal = null;
      else return { error: postalErr };
    } else {
      nextPostal = normalizedPostal || null;
    }
  }
  if (!nextPostal && postalRequiredForCountry(country)) {
    return { error: "INVALID_POSTAL_CODE" };
  }

  const lat = latitude != null && Number.isFinite(latitude) ? latitude : null;
  const lng = longitude != null && Number.isFinite(longitude) ? longitude : null;
  if (!validateCoordinates(lat, lng)) {
    return { error: "INVALID_COORDINATES" };
  }

  return {
    city: city || "",
    region: region || null,
    postalCode: nextPostal,
    latitude: lat,
    longitude: lng,
    placeId: resolvedPlaceId,
    addressSource: resolvedPlaceId ? "suggestion" : "manual",
    addressValidated,
  };
}

router.get(
  "/wholesale/warehouses/address-search",
  requireWholesaleAuthAccess,
  warehouseAddressLimiter,
  async (req, res): Promise<void> => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const country = typeof req.query.country === "string" ? req.query.country.trim() : "";
    if (q.length > 300) {
      res.status(400).json({ error: "Query too long" });
      return;
    }
    if (!country) {
      res.status(400).json({ error: "Country required" });
      return;
    }
    try {
      const results = await searchWarehouseAddresses(q, country, 5);
      res.json({ results });
    } catch {
      res.status(502).json({ error: "Address search temporarily unavailable", results: [] });
    }
  },
);

router.get(
  "/wholesale/warehouses/address-resolve",
  requireWholesaleAuthAccess,
  warehouseAddressLimiter,
  async (req, res): Promise<void> => {
    const id = typeof req.query.id === "string" ? req.query.id.trim() : "";
    const country = typeof req.query.country === "string" ? req.query.country.trim() : "";
    if (!id || !country) {
      res.status(400).json({ error: "Place and country required" });
      return;
    }
    try {
      const details = await resolveWarehouseAddress(id, country);
      res.json({ details });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message === "COUNTRY_MISMATCH") {
        res.status(422).json({ error: "COUNTRY_MISMATCH" });
        return;
      }
      res.status(404).json({ error: "PLACE_NOT_FOUND" });
    }
  },
);

router.post("/wholesale/warehouses", requireWholesaleAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const body = req.body ?? {};
  const validation = validateWarehouse(body as Record<string, unknown>, { requireContact: true });
  if (!validation.valid) {
    res.status(422).json({
      error: "VALIDATION_ERROR",
      fields: validation.errors,
    });
    return;
  }

  const postalCode = body.postalCode != null ? String(body.postalCode).trim().slice(0, 20) || null : null;
  const resolvedAddress = await applyWarehouseAddress(
    body as Record<string, unknown>,
    validation.data.country,
    validation.data.address,
    postalCode,
  );
  if ("error" in resolvedAddress) {
    res.status(422).json({ error: "VALIDATION_ERROR", fields: { address: resolvedAddress.error } });
    return;
  }
  const region = resolvedAddress.region;
  const latitude = resolvedAddress.latitude;
  const longitude = resolvedAddress.longitude;
  const photos = sanitizeHttpsUrlList(body.photos, 12);
  const documents = sanitizeHttpsUrlList(body.documents, 12);
  const logoUrl = sanitizeOptionalHttpsUrl(body.logoUrl ?? body.logo_url);
  const coverImageUrl = sanitizeOptionalHttpsUrl(body.coverImageUrl ?? body.cover_image_url);
  const description = body.description != null ? String(body.description).trim().slice(0, 2000) : null;
  const warehouseType = parseWarehouseType(body.warehouseType ?? body.type);
  const addressVisibility = parseAddressVisibility(body.addressVisibility ?? body.visibility);
  const acceptsCustomers = body.acceptsCustomers === true || body.acceptsCustomers === "true";

  if (!validateCoordinates(latitude, longitude)) {
    res.status(400).json({ error: "Invalid coordinates" });
    return;
  }

  // Never force GPS — optional only. Country is independent from residential profile.
  const identityVerified = await loadSellerIdentityVerified(userId);
  const duplicateConflict = await detectDuplicateWarehouse({
    sellerId: userId,
    country: validation.data.country,
    city: resolvedAddress.city || validation.data.city,
    address: validation.data.address,
  });
  // Prefer geocoded city; fall back so complete contact+address depots are not stuck pending.
  const cityForComplete =
    resolvedAddress.city
    || validation.data.city
    || resolvedAddress.region
    || validation.data.country
    || "";
  const evidence = emptyEvidence({
    identityVerified,
    addressValidated: resolvedAddress.addressValidated,
    warehouseEvidenceVerified: photos.length > 0 || documents.length > 0,
    ownershipOrUsageVerified: false,
    stockEvidenceVerified: false,
    duplicateConflict,
    fraudDetected: false,
    automatedChecksAvailable: false,
  });
  // Complete depots enter review; identity + sweep/admin required before verified.
  const decision = decideWarehouseCreateStatus({
    complete: isWarehouseCompleteForAutoApprove({
      name: validation.data.name,
      country: validation.data.country,
      city: cityForComplete,
      address: validation.data.address,
      email: validation.data.email,
      phone: validation.data.phone,
    }),
    identityVerified,
    duplicateConflict,
    fraudDetected: false,
  });
  const warehouseReviewClock = decision.status === "verified" ? null : startModuleReviewClock();

  const [created] = await db
    .insert(wholesaleWarehousesTable)
    .values({
      ...validation.data,
      country: canonicalizeMarketplaceCountry(validation.data.country) || validation.data.country,
      city: cityForComplete,
      sellerId: userId,
      region,
      postalCode: resolvedAddress.postalCode,
      placeId: resolvedAddress.placeId,
      addressSource: resolvedAddress.addressSource,
      latitude: latitude != null && Number.isFinite(latitude) ? latitude : null,
      longitude: longitude != null && Number.isFinite(longitude) ? longitude : null,
      photos,
      documents,
      logoUrl,
      coverImageUrl,
      description,
      warehouseType,
      addressVisibility,
      acceptsCustomers,
      verificationStatus: decision.status,
      verificationMethod: decision.method,
      verificationReason: decision.reason,
      verificationEvidence: evidence as any,
      reviewSubmittedAt: warehouseReviewClock?.reviewSubmittedAt ?? new Date(),
      autoApproveAt: warehouseReviewClock?.autoApproveAt ?? null,
      verifiedAt: decision.status === "verified" ? new Date() : null,
      verifiedBy: null,
      rejectionReason: null,
      rejectedAt: null,
      rejectedBy: null,
      isActive: true,
    } as typeof wholesaleWarehousesTable.$inferInsert)
    .returning();

  res.status(201).json({
    warehouse: shapeWarehouse(created, null, { confidential: true }),
    evaluation: decision,
  });
});

/**
 * Public map pins — rounded / city-approx GPS for depot coverage map only.
 * Does not change serializePublicWarehouse (street GPS stays private on list/detail).
 */
router.get("/wholesale/warehouses/map-pins", requireWholesaleAccess, async (req, res): Promise<void> => {
  const staffBrowse = canWholesaleStaffBrowseCountry(req.user);
  const resolved = resolveBuyerCountry({
    queryCountry: String(req.query.country ?? ""),
    profileCountry: req.user?.country ?? null,
    mine: false,
    admin: staffBrowse,
  });
  if (resolved.error && !resolved.allCountries) {
    res.status(400).json({ error: resolved.error });
    return;
  }
  const country = resolved.country;
  const conds = [
    eq(wholesaleWarehousesTable.isActive, true),
    eq(wholesaleWarehousesTable.verificationStatus, "verified"),
  ];
  const scope = staffBrowse && catalogFilter("wholesale_warehouses", catalogCountries(req.user!));
  if (scope) conds.push(scope);
  if (!resolved.allCountries) {
    if (!country) {
      res.status(400).json({ error: "COUNTRY_REQUIRED" });
      return;
    }
    conds.push(countryColumnMatches(wholesaleWarehousesTable.country, country));
  }

  const rows = await db
    .select({
      warehouse: wholesaleWarehousesTable,
      sellerName: usersTable.name,
    })
    .from(wholesaleWarehousesTable)
    .leftJoin(usersTable, eq(wholesaleWarehousesTable.sellerId, usersTable.id))
    .where(and(...conds))
    .orderBy(desc(wholesaleWarehousesTable.createdAt))
    .limit(200);

  const pins = rows
    .filter(
      (r) =>
        !isWholesaleQaListing({
          title: r.warehouse.name,
          sellerName: r.sellerName,
          description: null,
          sku: null,
        }),
    )
    .map((r) => serializeMapPin(r.warehouse, r.sellerName))
    .filter((p): p is Record<string, unknown> => p != null);

  res.json({
    pins,
    countryFilter: country,
    count: pins.length,
  });
});

router.get("/wholesale/warehouses/:id", requireWholesaleAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid warehouse id" });
    return;
  }

  const [row] = await db
    .select({
      warehouse: wholesaleWarehousesTable,
      sellerName: usersTable.name,
    })
    .from(wholesaleWarehousesTable)
    .leftJoin(usersTable, eq(wholesaleWarehousesTable.sellerId, usersTable.id))
    .where(eq(wholesaleWarehousesTable.id, id))
    .limit(1);

  if (!row) {
    res.status(404).json({ error: "Warehouse not found" });
    return;
  }

  const isOwner = Number(req.userId) === Number(row.warehouse.sellerId);
  const isAdmin = !!req.user?.isSuperAdmin;
  const staffBrowse = canWholesaleStaffBrowseCountry(req.user);
  if (!isOwner && staffBrowse && !matchesCatalogCountry(catalogCountries(req.user!), row.warehouse.country)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (!isOwner && !isAdmin) {
    if (!row.warehouse.isActive || row.warehouse.verificationStatus !== "verified") {
      res.status(404).json({ error: "Warehouse not found" });
      return;
    }
    const resolvedCountry = resolveBuyerCountry({
      queryCountry: String(req.query.country ?? ""),
      profileCountry: req.user?.country ?? null,
      admin: staffBrowse,
    });
    const buyerCountry = resolvedCountry.country;
    if (
      !resolvedCountry.allCountries
      && (!buyerCountry || !countriesMatch(row.warehouse.country, buyerCountry))
    ) {
      res.status(404).json({ error: "Warehouse not found" });
      return;
    }
  }

  res.json({
    warehouse: shapeWarehouse(row.warehouse, row.sellerName, {
      confidential: isOwner || isAdmin,
    }),
  });
});

router.patch("/wholesale/warehouses/:id", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.userId!;
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid warehouse id" });
    return;
  }

  const [existing] = await db.select().from(wholesaleWarehousesTable).where(eq(wholesaleWarehousesTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Warehouse not found" });
    return;
  }
  const isOwner = existing.sellerId === userId;
  const isSuperAdmin = !!req.user?.isSuperAdmin || getRole(req.user as any) === "superadmin";
  const isWholesaleAdmin =
    isSuperAdmin
    || !!req.user?.isAdmin
    || String(getRole(req.user as any) || "").toLowerCase() === "admin";

  if (isWholesaleAdmin && !matchesCatalogCountry(catalogCountries(req.user!), existing.country)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (!isOwner && !isWholesaleAdmin) {
    res.status(403).json({ error: "Not allowed", code: "ACCESS_DENIED" });
    return;
  }
  // Sellers can never approve / suspend their own warehouses.
  if (isOwner && !isWholesaleAdmin && req.body?.verificationStatus != null) {
    res.status(403).json({ error: "Sellers cannot change verification status", code: "ACCESS_DENIED" });
    return;
  }

  const body = req.body ?? {};
  if (body.sellerId != null && Number(body.sellerId) !== existing.sellerId) {
    res.status(403).json({ error: "sellerId changes are not allowed" });
    return;
  }

  const patch: Record<string, unknown> = {};
  let pauseListings = false;
  let adminAction: string | null = null;

  const ADMIN_STATUSES = [
    "pending",
    "auto_review",
    "manual_review",
    "under_review",
    "needs_information",
    "verified",
    "rejected",
    "suspended",
  ];

  // Admin verification — sellers cannot change verificationStatus.
  if (body.verificationStatus != null) {
    if (!isWholesaleAdmin) {
      res.status(403).json({ error: "Only admins can change verification status" });
      return;
    }
    let status = String(body.verificationStatus).toLowerCase();
    if (status === "approve") status = "verified";
    if (status === "reject") status = "rejected";
    if (status === "suspend") status = "suspended";
    if (status === "restore") status = "manual_review";
    if (status === "needs_info" || status === "request_information") status = "needs_information";
    if (!ADMIN_STATUSES.includes(status)) {
      res.status(400).json({ error: "Invalid verification status" });
      return;
    }
    adminAction = status;
    if (status === "rejected") {
      const reason = body.rejectionReason ? String(body.rejectionReason) : "Rejected by admin";
      const rej = rejectModuleReviewFields({ reason, rejectedBy: userId });
      patch.verificationStatus = "rejected";
      patch.verificationMethod = "manual";
      patch.verificationReason = "ADMIN_REJECTED";
      patch.verifiedAt = null;
      patch.verifiedBy = null;
      patch.rejectionReason = rej.rejectionReason;
      patch.rejectedAt = rej.rejectedAt;
      patch.rejectedBy = rej.rejectedBy;
      patch.autoApproveAt = null;
      patch.isActive = false;
      pauseListings = true;
    } else if (status === "suspended") {
      patch.verificationStatus = "suspended";
      patch.verificationMethod = "manual";
      patch.verificationReason = String(body.reason || "ADMIN_SUSPENDED").slice(0, 120);
      patch.isActive = false;
      patch.autoApproveAt = null;
      pauseListings = true;
    } else if (status === "needs_information") {
      patch.verificationStatus = "needs_information";
      patch.verificationMethod = "manual";
      patch.verificationReason = String(body.reason || "NEEDS_INFORMATION").slice(0, 120);
      patch.rejectionReason = body.rejectionReason ? String(body.rejectionReason).slice(0, 500) : "Additional information required";
      patch.autoApproveAt = null;
      pauseListings = true;
    } else if (status === "verified") {
      patch.verificationStatus = "verified";
      patch.verificationMethod = "manual";
      patch.verificationReason = "ADMIN_APPROVED";
      patch.verifiedAt = new Date();
      patch.verifiedBy = userId;
      patch.rejectionReason = null;
      patch.rejectedAt = null;
      patch.rejectedBy = null;
      patch.autoApproveAt = null;
      patch.isActive = true;
    } else {
      // restore / pending / manual_review / auto_review
      patch.verificationStatus = status === "under_review" ? "manual_review" : status;
      patch.verificationMethod = "manual";
      patch.verificationReason = String(body.reason || "ADMIN_STATUS_UPDATE").slice(0, 120);
      if (status === "manual_review" || status === "auto_review" || status === "pending") {
        const clock = startModuleReviewClock();
        patch.reviewSubmittedAt = clock.reviewSubmittedAt;
        patch.autoApproveAt = clock.autoApproveAt;
        patch.verifiedAt = null;
        patch.verifiedBy = null;
        patch.isActive = true;
      }
    }
  }

  if (body.name != null) patch.name = String(body.name).trim().slice(0, 120);
  if (body.country != null) {
    const nextCountry = canonicalizeMarketplaceCountry(String(body.country).slice(0, 80)) || "";
    if (isWholesaleAdmin && !matchesCatalogCountry(catalogCountries(req.user!), nextCountry)) {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    patch.country = nextCountry;
  }
  if (body.region != null) patch.region = String(body.region).trim().slice(0, 80) || null;
  if (body.city != null) patch.city = String(body.city).trim().slice(0, 80);
  if (body.address != null) patch.address = String(body.address).trim().slice(0, 300);
  if (body.postalCode != null) patch.postalCode = String(body.postalCode).trim().slice(0, 20) || null;
  // Never trust client-supplied warehouse verification status.
  delete (body as { verificationStatus?: unknown }).verificationStatus;
  if (body.email != null) patch.email = String(body.email).trim().toLowerCase().slice(0, 254) || null;
  if (body.phone != null) {
    const phone = String(body.phone).replace(/[\s()-]/g, "");
    patch.phone = phone || null;
  }
  if (body.description != null) {
    patch.description = String(body.description).trim().slice(0, 2000) || null;
  }
  if (body.logoUrl !== undefined || body.logo_url !== undefined) {
    patch.logoUrl = sanitizeOptionalHttpsUrl(body.logoUrl ?? body.logo_url);
  }
  if (body.coverImageUrl !== undefined || body.cover_image_url !== undefined) {
    patch.coverImageUrl = sanitizeOptionalHttpsUrl(body.coverImageUrl ?? body.cover_image_url);
  }
  if (body.isActive != null && (isWholesaleAdmin || existing.sellerId === userId)) {
    patch.isActive = !!body.isActive;
  }
  if (body.photos != null) patch.photos = sanitizeHttpsUrlList(body.photos, 12);
  if (body.documents != null) patch.documents = sanitizeHttpsUrlList(body.documents, 12);
  if (body.warehouseType != null || body.type != null) {
    patch.warehouseType = parseWarehouseType(body.warehouseType ?? body.type);
  }
  if (body.addressVisibility != null || body.visibility != null) {
    patch.addressVisibility = parseAddressVisibility(body.addressVisibility ?? body.visibility);
  }
  if (body.acceptsCustomers != null) {
    patch.acceptsCustomers = body.acceptsCustomers === true || body.acceptsCustomers === "true";
  }
  if (body.latitude != null) {
    const latitude = Number(body.latitude);
    patch.latitude = Number.isFinite(latitude) ? latitude : null;
  }
  if (body.longitude != null) {
    const longitude = Number(body.longitude);
    patch.longitude = Number.isFinite(longitude) ? longitude : null;
  }

  const mergedContact = {
    name: (patch.name as string | undefined) ?? existing.name,
    country: (patch.country as string | undefined) ?? existing.country,
    city: (patch.city as string | undefined) ?? existing.city,
    address: (patch.address as string | undefined) ?? existing.address,
    email: (patch.email as string | null | undefined) ?? (existing as any).email ?? "",
    phone: (patch.phone as string | null | undefined) ?? (existing as any).phone ?? "",
    postalCode: (patch.postalCode as string | null | undefined) ?? (existing as any).postalCode ?? "",
  };
  const legacyMissingContact =
    !String((existing as any).email ?? "").trim() && !String((existing as any).phone ?? "").trim();
  const validation = validateWarehouse(mergedContact, {
    // Legacy warehouses without contact stay editable; new contact values must still validate.
    requireContact: !legacyMissingContact || !!(body.email != null || body.phone != null),
  });
  if (!validation.valid) {
    res.status(422).json({
      error: "VALIDATION_ERROR",
      fields: validation.errors,
    });
    return;
  }
  if (patch.name != null) patch.name = validation.data.name;
  if (patch.country != null) patch.country = validation.data.country;
  if (patch.city != null) patch.city = validation.data.city;
  if (patch.address != null) patch.address = validation.data.address;
  if (patch.email != null) patch.email = validation.data.email || null;
  if (patch.phone != null) patch.phone = validation.data.phone || null;

  const addressTouched =
    body.address != null || body.postalCode != null || body.placeId != null || body.country != null;
  if (addressTouched) {
    const resolvedAddress = await applyWarehouseAddress(
      body as Record<string, unknown>,
      validation.data.country,
      validation.data.address,
      (patch.postalCode as string | null | undefined) ?? (existing as any).postalCode ?? null,
    );
    if ("error" in resolvedAddress) {
      res.status(422).json({ error: "VALIDATION_ERROR", fields: { address: resolvedAddress.error } });
      return;
    }
    patch.city = resolvedAddress.city || validation.data.city || "";
    patch.region = resolvedAddress.region;
    patch.postalCode = resolvedAddress.postalCode;
    patch.latitude = resolvedAddress.latitude;
    patch.longitude = resolvedAddress.longitude;
    patch.placeId = resolvedAddress.placeId;
    patch.addressSource = resolvedAddress.addressSource;
  }

  // Physical address / country changes trigger reverification + pause listings.
  const locationTouched =
    patch.country != null
    || patch.city != null
    || patch.address != null
    || patch.postalCode != null
    || patch.latitude != null
    || patch.longitude != null;
  const locationChanged =
    locationTouched
    && (
      (patch.country != null && patch.country !== existing.country)
      || (patch.city != null && patch.city !== existing.city)
      || (patch.address != null && patch.address !== existing.address)
      || (patch.postalCode != null && patch.postalCode !== (existing as any).postalCode)
      || (patch.latitude != null && patch.latitude !== existing.latitude)
      || (patch.longitude != null && patch.longitude !== existing.longitude)
    );

  if (isOwner && locationChanged && !adminAction) {
    const identityVerified = await loadSellerIdentityVerified(userId);
    const duplicateConflict = await detectDuplicateWarehouse({
      sellerId: userId,
      country: String(patch.country ?? existing.country),
      city: String(patch.city ?? existing.city),
      address: String(patch.address ?? existing.address),
      excludeId: id,
    });
    const evidence = emptyEvidence({
      identityVerified,
      warehouseEvidenceVerified:
        (Array.isArray(patch.photos) ? (patch.photos as string[]).length : existing.photos?.length || 0) > 0
        || (Array.isArray(patch.documents) ? (patch.documents as string[]).length : ((existing as any).documents?.length || 0)) > 0,
      duplicateConflict,
      automatedChecksAvailable: false,
    });
    const mergedForComplete = {
      name: String(patch.name ?? existing.name ?? ""),
      country: String(patch.country ?? existing.country ?? ""),
      city: String(patch.city ?? existing.city ?? ""),
      address: String(patch.address ?? existing.address ?? ""),
      email: String(patch.email ?? (existing as any).email ?? ""),
      phone: String(patch.phone ?? (existing as any).phone ?? ""),
    };
    const decision = decideWarehouseCreateStatus({
      complete: isWarehouseCompleteForAutoApprove(mergedForComplete),
      identityVerified,
      duplicateConflict,
      fraudDetected: false,
    });
    const warehouseReviewClock = decision.status === "verified" ? null : startModuleReviewClock();
    patch.verificationStatus = decision.status;
    patch.verificationMethod = decision.method;
    patch.verificationReason = decision.reason;
    patch.verificationEvidence = evidence;
    patch.verifiedAt = decision.status === "verified" ? new Date() : null;
    patch.verifiedBy = null;
    patch.reviewSubmittedAt = warehouseReviewClock?.reviewSubmittedAt ?? new Date();
    patch.autoApproveAt = warehouseReviewClock?.autoApproveAt ?? null;
    patch.rejectionReason = null;
    patch.rejectedAt = null;
    patch.rejectedBy = null;
    if (decision.status !== "verified") pauseListings = true;
  }

  const [updated] = await db
    .update(wholesaleWarehousesTable)
    .set({ ...patch, updatedAt: new Date() } as typeof wholesaleWarehousesTable.$inferInsert)
    .where(and(eq(wholesaleWarehousesTable.id, id),
      isWholesaleAdmin ? catalogFilter("wholesale_warehouses", catalogCountries(req.user!)) : undefined))
    .returning();
  if (!updated) { res.status(403).json({ error: "Forbidden" }); return; }

  if (pauseListings) {
    await pauseWarehouseListings(id, existing.sellerId);
  }

  if (adminAction && isWholesaleAdmin) {
    await logAdminAction(req as any, {
      actionType: `wholesale_warehouse_${adminAction}`,
      actionCategory: "moderation",
      description: `Warehouse #${id} → ${adminAction}`,
      targetType: "wholesale_warehouse",
      targetId: id,
      targetName: updated.name,
      beforeState: { verificationStatus: existing.verificationStatus, isActive: existing.isActive },
      afterState: {
        verificationStatus: updated.verificationStatus,
        isActive: updated.isActive,
        verificationMethod: (updated as any).verificationMethod,
        verificationReason: (updated as any).verificationReason,
      },
      riskLevel: adminAction === "suspended" || adminAction === "rejected" ? "high" : "medium",
    });
  }

  res.json({
    warehouse: shapeWarehouse(updated, null, { confidential: true }),
  });
});

/* ─── Products ───────────────────────────────────────────────────────────── */

router.get("/wholesale/products", requireWholesaleAccess, async (req, res): Promise<void> => {
  const q = String(req.query.q ?? "").trim().slice(0, 100);
  const category = String(req.query.category ?? "").trim().slice(0, 80) || null;
  const warehouseId = req.query.warehouseId != null ? Number(req.query.warehouseId) : null;
  const statusFilter = String(req.query.status ?? "").trim();
  const mine = String(req.query.mine ?? "") === "1";
  const staffBrowse = canWholesaleStaffBrowseCountry(req.user);
  if (mine && !req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const userId = req.userId!;
  const { limit, offset } = parsePagination(req.query);

  const resolved = resolveBuyerCountry({
    queryCountry: String(req.query.country ?? ""),
    profileCountry: req.user?.country ?? null,
    mine,
    admin: staffBrowse && !mine,
  });
  if (resolved.error) {
    res.status(400).json({ error: resolved.error });
    return;
  }
  const country = resolved.country;

  const conds = [];
  if (mine) {
    const managedSellerIds = await wholesaleManagedSellerIds(userId);
    conds.push(inArray(wholesaleProductsTable.sellerId, managedSellerIds));
    if (statusFilter && ["active", "draft", "hidden", "archived"].includes(statusFilter)) {
      conds.push(eq(wholesaleProductsTable.status, statusFilter));
    }
    // Owner inventory is multi-country by default. Only apply country when the
    // client explicitly asked via ?country= (not the resolved shopping default alone).
    const explicitCountry = String(req.query.country ?? "").trim();
    if (explicitCountry) {
      conds.push(countryColumnMatches(wholesaleProductsTable.country, explicitCountry));
    }
  } else {
    if (staffBrowse) conds.push(catalogFilter("wholesale_products", catalogCountries(req.user!)));
    const approvedPublic = and(
      eq(wholesaleProductsTable.status, "active"),
      eq((wholesaleProductsTable as any).reviewStatus, "approved"),
    );
    // The seller can see their own published product while the 5-minute review is still open.
    if (req.userId) {
      conds.push(or(
        approvedPublic,
        and(
          eq(wholesaleProductsTable.sellerId, req.userId),
          eq(wholesaleProductsTable.status, "active"),
          eq((wholesaleProductsTable as any).reviewStatus, "under_review"),
        ),
      )!);
    } else {
      conds.push(approvedPublic!);
    }
    if (!resolved.allCountries) {
      if (!country) {
        res.status(400).json({ error: "Your account country is required" });
        return;
      }
      // Buyer / staff country preview: selected country + verified depot only.
      conds.push(...buyerVisibleWarehouseConds(country));
    } else {
      // Staff all-countries preview still respects verified-depot production rules.
      conds.push(...buyerVerifiedWarehouseConds());
    }
  }
  if (category) {
    const keys = wholesaleCategoryMatchKeys(category);
    const catDef = findWholesaleCategory(category);
    if (keys.length) {
      const lowered = keys.map((k) => k.toLowerCase());
      const prefix = (catDef?.name ?? keys[0] ?? "").toLowerCase();
      // Match exact aliases OR "Canonical > Subcategory" stored values.
      conds.push(
        sql`(
          lower(trim(coalesce(${wholesaleProductsTable.category}, ''))) in (${sql.join(
            lowered.map((k) => sql`${k}`),
            sql`, `,
          )})
          OR lower(trim(coalesce(${wholesaleProductsTable.category}, ''))) like ${`${prefix} >%`}
          OR lower(trim(coalesce(${wholesaleProductsTable.category}, ''))) like ${`${prefix}|%`}
        )`,
      );
    }
  }
  if (warehouseId && Number.isFinite(warehouseId)) {
    conds.push(eq(wholesaleProductsTable.warehouseId, warehouseId));
  }
  const cityFilter = String(req.query.city ?? "").trim().slice(0, 80);
  if (cityFilter) {
    const cityLike = cityFilter.toLowerCase();
    conds.push(sql`(
      lower(trim(coalesce(${wholesaleProductsTable.city}, ''))) = ${cityLike}
      OR lower(trim(coalesce(${wholesaleProductsTable.warehouseCity}, ''))) = ${cityLike}
      OR EXISTS (
        SELECT 1 FROM ${wholesaleWarehousesTable}
        WHERE ${wholesaleWarehousesTable.id} = ${wholesaleProductsTable.warehouseId}
          AND lower(trim(coalesce(${wholesaleWarehousesTable.city}, ''))) = ${cityLike}
      )
    )`);
  }
  if (q) {
    // Product · supplier · warehouse search (B2B catalog).
    const like = `%${escapeIlikePattern(q)}%`;
    conds.push(sql`(
      ${wholesaleProductsTable.title} ILIKE ${like} ESCAPE '\\'
      OR ${wholesaleProductsTable.description} ILIKE ${like} ESCAPE '\\'
      OR ${wholesaleProductsTable.warehouseName} ILIKE ${like} ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM ${usersTable}
        WHERE ${usersTable.id} = ${wholesaleProductsTable.sellerId}
          AND ${usersTable.name} ILIKE ${like} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1 FROM ${wholesaleWarehousesTable}
        WHERE ${wholesaleWarehousesTable.id} = ${wholesaleProductsTable.warehouseId}
          AND (
            ${wholesaleWarehousesTable.name} ILIKE ${like} ESCAPE '\\'
            OR ${wholesaleWarehousesTable.city} ILIKE ${like} ESCAPE '\\'
            OR ${wholesaleWarehousesTable.country} ILIKE ${like} ESCAPE '\\'
          )
      )
    )`);
  }

  const supplierFilter = String(req.query.supplier ?? "").trim().slice(0, 100);
  if (supplierFilter) {
    const like = `%${escapeIlikePattern(supplierFilter)}%`;
    conds.push(sql`EXISTS (
      SELECT 1 FROM ${usersTable}
      WHERE ${usersTable.id} = ${wholesaleProductsTable.sellerId}
      AND ${usersTable.name} ILIKE ${like} ESCAPE '\\'
    )`);
  }
  const warehouseFilter = String(req.query.warehouse ?? "").trim().slice(0, 100);
  if (warehouseFilter) {
    const like = `%${escapeIlikePattern(warehouseFilter)}%`;
    conds.push(sql`(
      ${wholesaleProductsTable.warehouseName} ILIKE ${like} ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM ${wholesaleWarehousesTable}
        WHERE ${wholesaleWarehousesTable.id} = ${wholesaleProductsTable.warehouseId}
        AND ${wholesaleWarehousesTable.name} ILIKE ${like} ESCAPE '\\'
      )
    )`);
  }

  const minPrice = req.query.minPrice == null ? null : Number(req.query.minPrice);
  const maxPrice = req.query.maxPrice == null ? null : Number(req.query.maxPrice);
  const maxMoq = req.query.maxMoq == null ? null : Number(req.query.maxMoq);
  const invalidFilters =
    [minPrice, maxPrice, maxMoq].some(
      (value) => value !== null && (!Number.isFinite(value) || value < 0),
    ) ||
    (maxMoq !== null && !Number.isSafeInteger(maxMoq)) ||
    (minPrice !== null && maxPrice !== null && minPrice > maxPrice);

  if (invalidFilters) {
    res.status(400).json({ error: "INVALID_WHOLESALE_FILTERS" });
    return;
  }

  if (minPrice !== null) {
    conds.push(sql`${wholesaleProductsTable.unitPrice} >= ${minPrice}`);
  }
  if (maxPrice !== null) {
    conds.push(sql`${wholesaleProductsTable.unitPrice} <= ${maxPrice}`);
  }
  if (maxMoq !== null) {
    conds.push(sql`${wholesaleProductsTable.minOrderQty} <= ${maxMoq}`);
  }
  if (req.query.inStockOnly === "1") {
    conds.push(sql`${wholesaleProductsTable.stockQuantity} > 0`);
    if (!mine && !staffBrowse) {
      conds.push(
        sql`(
          ${wholesaleProductsTable.sellerId} = ${req.userId ?? null}
          OR NOT EXISTS (
            SELECT 1
            FROM ${wholesaleSellerSettingsTable}
            WHERE
              ${wholesaleSellerSettingsTable.sellerId} = ${wholesaleProductsTable.sellerId}
              AND ${wholesaleSellerSettingsTable.showStock} = false
          )
        )`,
      );
    }
  }

  const featuredOnly = String(req.query.featured ?? "") === "1";
  const featuredIds = await wholesaleFeaturedProductIds();
  if (featuredOnly) {
    if (featuredIds.size === 0) {
      res.json({
        products: [],
        pagination: { limit, offset, total: 0, hasMore: false },
        countryFilter: country,
      });
      return;
    }
    conds.push(inArray(wholesaleProductsTable.id, [...featuredIds]));
  }

  const whereClause = and(...conds);
  // Public / staff preview always joins verified warehouses (including all-countries).
  const buyerJoinRequired = !mine;

  const countQuery = buyerJoinRequired
    ? db
        .select({ total: sql<number>`count(distinct ${wholesaleProductsTable.id})::int` })
        .from(wholesaleProductsTable)
        .innerJoin(
          wholesaleWarehousesTable,
          eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id),
        )
        .where(whereClause)
    : db.select({ total: sql<number>`count(*)::int` }).from(wholesaleProductsTable).where(whereClause);

  const [countRow] = await countQuery;
  const total = Number(countRow?.total ?? 0);

  const baseSelect = db
    .select({
      product: wholesaleProductsTable,
      sellerId: usersTable.id,
      sellerName: usersTable.name,
      sellerAvatar: usersTable.avatar,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleProductsTable)
    .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id));

  const rows = await (buyerJoinRequired
    ? baseSelect.innerJoin(
        wholesaleWarehousesTable,
        eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id),
      )
    : baseSelect.leftJoin(
        wholesaleWarehousesTable,
        eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id),
      )
  )
    .where(whereClause)
    .orderBy(desc(wholesaleProductsTable.createdAt), desc(wholesaleProductsTable.id))
    .limit(limit)
    .offset(offset);

  const productIds = rows.map((r) => r.product.id);
  const tiers = productIds.length
    ? await db.select().from(wholesalePriceTiersTable).where(inArray(wholesalePriceTiersTable.productId, productIds))
    : [];

  const tiersByProduct = new Map<number, typeof tiers>();
  for (const tier of tiers) {
    const list = tiersByProduct.get(tier.productId) ?? [];
    list.push(tier);
    tiersByProduct.set(tier.productId, list);
  }

  const showStockBySeller = await loadShowStockBySellerIds(rows.map((r) => r.product.sellerId));

  // Public catalog: hide incomplete packaging + QA/test listings for everyone
  // (including Super Admin Accueil). Staff audit uses mine=1 or ?admin=1.
  const adminCatalog =
    isWholesaleSuperAdmin(req.user) && String(req.query.admin ?? "") === "1";
  const visibleRows = mine
    ? rows
    : rows.filter((r) => {
        const rowOwner = userId != null && Number(r.product.sellerId) === Number(userId);
        // Owners always see their own incomplete / under-review rows in public catalog.
        if (!adminCatalog && !rowOwner && !isWholesaleConfigComplete(r.product)) return false;
        if (
          !adminCatalog &&
          !rowOwner &&
          isWholesaleQaListing({
            title: r.product.title,
            description: r.product.description,
            sellerName: r.sellerName,
            sku: r.product.sku,
          })
        ) {
          return false;
        }
        return true;
      });

  res.json({
    products: visibleRows.map((r) => {
      const isOwner = r.product.sellerId === userId;
      const hideStock =
        !mine && !isOwner && !isWholesaleSuperAdmin(req.user) && showStockBySeller.get(r.product.sellerId) === false;
      return {
        ...shapeProduct(
          r.product,
          r.sellerId ? { id: r.sellerId, name: r.sellerName ?? "", avatar: r.sellerAvatar } : null,
          tiersByProduct.get(r.product.id) ?? [],
          r.warehouse,
          { hideStock },
        ),
        viewerIsOwner: mine || isOwner,
        featured: featuredIds.has(r.product.id),
      };
    }),
    pagination: {
      limit,
      offset,
      total: mine ? total : Math.max(0, total - (rows.length - visibleRows.length)),
      hasMore: offset + rows.length < total,
    },
    countryFilter: country,
  });
});

async function favoriteIdsForViewer(viewer: number | undefined, ids: number[]) {
  if (!viewer || !ids.length) return new Set<number>();
  const favorites = await db.select({ id: wholesaleFavoritesTable.productId })
    .from(wholesaleFavoritesTable)
    .where(and(eq(wholesaleFavoritesTable.userId, viewer), inArray(wholesaleFavoritesTable.productId, ids)));
  return new Set(favorites.map(row => row.id));
}

router.get("/wholesale/products/:id", requireWholesaleAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid product id" });
    return;
  }

  const [row] = await db
    .select({
      product: wholesaleProductsTable,
      sellerId: usersTable.id,
      sellerName: usersTable.name,
      sellerAvatar: usersTable.avatar,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleProductsTable)
    .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id))
    .leftJoin(wholesaleWarehousesTable, eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id))
    .where(eq(wholesaleProductsTable.id, id))
    .limit(1);

  if (!row) {
    res.status(404).json({ error: "Product not found" });
    return;
  }

  const isOwner = await viewerOwnsWholesaleProduct({
    userId: req.userId,
    productSellerId: row.product.sellerId,
    warehouseSellerId: row.warehouse?.sellerId ?? null,
  });
  const isAdmin = isWholesaleSuperAdmin(req.user) || (getRole(req.user) === "admin" && !isAdminAccessSuspended(req.user));
  const adminDetail = isAdmin && String(req.query.admin ?? "") === "1";
  if (!isOwner && canWholesaleStaffBrowseCountry(req.user) && !matchesCatalogCountry(catalogCountries(req.user!), row.product.country)) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  if (!isOwner && !adminDetail) {
    const reviewOk = String((row.product as any).reviewStatus || "approved").toLowerCase() === "approved";
    if (!reviewOk) {
      res.status(404).json({ error: "Product not found" });
      return;
    }
    if (
      isWholesaleQaListing({
        title: row.product.title,
        description: row.product.description,
        sellerName: row.sellerName,
        sku: row.product.sku,
      })
    ) {
      res.status(404).json({ error: "Product not found" });
      return;
    }
    if (!isWholesaleConfigComplete(row.product) || row.product.status !== "active") {
      res.status(404).json({
        error:
          "This listing is missing wholesale packaging configuration. The seller must complete it before chat quotes.",
        code: "WHOLESALE_PACKAGING_INCOMPLETE",
      });
      return;
    }
    const resolvedCountry = resolveBuyerCountry({
      queryCountry: String(req.query.country ?? ""),
      profileCountry: req.user?.country ?? null,
      admin: canWholesaleStaffBrowseCountry(req.user),
    });
    const buyerCountry = resolvedCountry.country;
    if (!resolvedCountry.allCountries && !buyerCountry) {
      res.status(400).json({
        error: resolvedCountry.error || "Your account country is required",
        countryFilter: null,
      });
      return;
    }
    if (
      !resolvedCountry.allCountries
      && !isWarehouseBuyerVisible({
        warehouse: row.warehouse,
        product: row.product,
        buyerCountry: buyerCountry!,
      })
    ) {
      res.status(404).json({
        error: "Product not available in your account country (requires an active verified warehouse)",
        countryFilter: buyerCountry,
      });
      return;
    }
    if (
      resolvedCountry.allCountries
      && (!row.warehouse?.isActive || row.warehouse.verificationStatus !== "verified")
      && !isOwner
    ) {
      res.status(404).json({
        error: "Product not available (requires an active verified warehouse)",
        countryFilter: null,
      });
      return;
    }
  }

  const tiers = await db
    .select()
    .from(wholesalePriceTiersTable)
    .where(eq(wholesalePriceTiersTable.productId, id));

  const showStockBySeller = await loadShowStockBySellerIds([row.product.sellerId]);
  const staffBrowseStock = adminDetail || isWholesaleSuperAdmin(req.user);
  const hideStock =
    !isOwner && !staffBrowseStock && showStockBySeller.get(row.product.sellerId) === false;

  const favorites = await favoriteIdsForViewer(req.userId, [id]);
  res.json({
    product: {
      favorited: favorites.has(id),
      viewerIsOwner: isOwner,
      ...shapeProduct(
        row.product,
        row.sellerId ? { id: row.sellerId, name: row.sellerName ?? "", avatar: row.sellerAvatar } : null,
        tiers,
        row.warehouse,
        { hideStock },
      ),
    },
  });
});

router.post("/wholesale/products", requireWholesaleAuthAccess, requireSellerModule, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const body = req.body ?? {};
  if (!validListingCounts(body)) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  const title = String(body.title ?? "").trim().slice(0, 160);
  const description = String(body.description ?? "").trim().slice(0, 4000);
  const unitPrice = Number(body.unitPrice);
  const stockQuantity = Math.max(0, Math.floor(Number(body.stockQuantity) || 0));
  const images = Array.isArray(body.images)
    ? body.images.map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 8)
    : [];
  const subcategoryRaw = body.subcategory ? String(body.subcategory).trim().slice(0, 80) : "";
  const categoryResolved = canonicalizeWholesaleCategory(body.category);
  const category = categoryResolved
    ? subcategoryRaw
      ? `${categoryResolved} > ${subcategoryRaw}`.slice(0, 80)
      : categoryResolved
    : null;
  const currency = String(body.currency ?? "USD").trim().slice(0, 8) || "USD";
  const status = String(body.status ?? "active");
  const warehouseId = body.warehouseId != null ? Number(body.warehouseId) : null;

  if (title.length < 3 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
    res.status(400).json({ error: "Title and a valid wholesale package price are required" });
    return;
  }
  if (!category || !findWholesaleCategory(body.category)) {
    res.status(400).json({
      error: "Choose a Flexa Wholesale B2B category (Food & Beverages, Clothing & Footwear, etc.)",
      code: "INVALID_CATEGORY",
    });
    return;
  }
  const wholesaleCat = findWholesaleCategory(body.category)!;
  const categorySlug = wholesaleCat.slug;
  const attrsRaw =
    body.categoryAttributes && typeof body.categoryAttributes === "object" && !Array.isArray(body.categoryAttributes)
      ? (body.categoryAttributes as Record<string, unknown>)
      : {};
  let categoryAttributes: Record<string, unknown> = {};
  let formSchemaVersion = "1.0";
  if (Object.keys(attrsRaw).length > 0 || body.requireCategoryForm === true || status === "active") {
    const validated = validateMarketplaceCategoryForm({
      module: "wholesale",
      categorySlug,
      purpose: "publish",
      attributes: {
        title,
        description,
        sku: body.sku != null ? String(body.sku) : undefined,
        stockQuantity,
        minOrderQty: body.minOrderQty,
        wholesaleUnitType: body.wholesaleUnitType,
        itemsPerPackage: body.itemsPerPackage,
        currency,
        priceMinor: body.priceMinor != null
          ? Math.floor(Number(body.priceMinor))
          : Math.round(unitPrice * 100),
        ...attrsRaw,
      },
      allowedCurrencies: ["USD", "HTG", "DOP", "CAD", "EUR"],
    });
    if (!validated.ok && status !== "draft" && (body.requireCategoryForm === true || Object.keys(attrsRaw).length > 0)) {
      res.status(400).json({
        error: "Invalid wholesale category form",
        code: "CATEGORY_FORM_INVALID",
        details: validated.errors,
      });
      return;
    }
    if (!validated.ok && status === "draft") categoryAttributes = attrsRaw;
    if (validated.ok) {
      categoryAttributes = validated.attributes;
      formSchemaVersion = validated.schemaVersion;
    }
  }
  if (isWholesaleQaListing({ title, description, sku: body.sku != null ? String(body.sku) : null })) {
    res.status(400).json({ error: "QA/test listing titles are not allowed for publish" });
    return;
  }
  if (!["USD", "HTG", "EUR", "DOP", "CAD"].includes(currency.toUpperCase())) {
    res.status(400).json({ error: "Invalid currency" });
    return;
  }
  if (images.length < 1 && status === "active") {
    res.status(400).json({ error: "At least one product image is required to publish" });
    return;
  }
  if (!["active", "draft", "archived"].includes(status)) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  const packagingCheck = validateWholesalePublishFields({
    wholesaleUnitType: body.wholesaleUnitType,
    itemsPerPackage: body.itemsPerPackage,
    minOrderQty: body.minOrderQty,
    quantityIncrement: body.quantityIncrement,
    unitPrice,
  });
  // Drafts may be incomplete; active publish must be full B2B config.
  if (status === "active" && !packagingCheck.ok) {
    res.status(400).json({ error: packagingCheck.error });
    return;
  }
  const minOrderQty = packagingCheck.ok
    ? packagingCheck.minOrderQty
    : Math.max(1, Math.floor(Number(body.minOrderQty) || 1));
  const itemsPerPackage = packagingCheck.ok
    ? packagingCheck.itemsPerPackage
    : Math.max(1, Math.floor(Number(body.itemsPerPackage) || 1));
  const quantityIncrement = packagingCheck.ok
    ? packagingCheck.quantityIncrement
    : Math.max(1, Math.floor(Number(body.quantityIncrement) || 1));
  const wholesaleUnitType = packagingCheck.ok
    ? packagingCheck.packaging
    : // Never default drafts to retail "unit" — that blocks chat quotes later.
      String(body.wholesaleUnitType ?? "carton").slice(0, 40) || "carton";

  let warehouse: typeof wholesaleWarehousesTable.$inferSelect | null = null;
  if (status === "active") {
    if (!warehouseId || !Number.isFinite(warehouseId)) {
      res.status(400).json({
        error: "A verified warehouse in the selling country is required before publishing",
      });
      return;
    }
    const [wh] = await db
      .select()
      .from(wholesaleWarehousesTable)
      .where(eq(wholesaleWarehousesTable.id, warehouseId))
      .limit(1);
    if (!wh || wh.sellerId !== userId) {
      res.status(400).json({ error: "Warehouse not found or not owned by you" });
      return;
    }
    if (!isWarehouseVerifiedForPublish(wh.verificationStatus, wh.isActive)) {
      res.status(400).json({
        error: `Warehouse must be verified before publishing. Status: ${wh.verificationStatus}. Sellers living abroad can sell in a country only after that country's warehouse is verified.`,
        code: "WAREHOUSE_NOT_VERIFIED",
      });
      return;
    }
    if (!isCurrencyAllowedForCountry(wh.country, currency)) {
      res.status(400).json({
        error: `Currency ${currency.toUpperCase()} is not supported for warehouse country ${wh.country}`,
        code: "INVALID_CURRENCY",
        allowedCurrencies: currenciesForWarehouseCountry(wh.country),
      });
      return;
    }
    warehouse = wh;
  } else if (warehouseId && Number.isFinite(warehouseId)) {
    const [wh] = await db
      .select()
      .from(wholesaleWarehousesTable)
      .where(eq(wholesaleWarehousesTable.id, warehouseId))
      .limit(1);
    if (wh && wh.sellerId === userId) warehouse = wh;
  }

  const parsedTiers =
    body.tiers === undefined ? undefined : parseWholesaleTiers(body.tiers);
  if (parsedTiers === null) {
    res.status(400).json({ error: "INVALID_WHOLESALE_TIERS" });
    return;
  }

  const productReviewClock = status === "active" ? startModuleReviewClock() : null;
  const productValues = {
    sellerId: userId,
    warehouseId: warehouse?.id ?? null,
    title,
    description,
    unitPrice,
    currency: currency.toUpperCase(),
    images,
    videos: Array.isArray(body.videos)
      ? body.videos.map((x: unknown) => String(x).trim()).filter((url: string) => /^https:\/\//i.test(url)).slice(0, 4)
      : [],
    category,
    categorySlug,
    categoryAttributes,
    formSchemaVersion,
    country: canonicalizeMarketplaceCountry(warehouse?.country ?? String(body.country || "").slice(0, 80)),
    city: warehouse?.city ?? (body.city ? String(body.city).slice(0, 80) : null),
    warehouseName: warehouse?.name ?? (body.warehouseName ? String(body.warehouseName).slice(0, 120) : null),
    warehouseCity: warehouse?.city ?? (body.warehouseCity ? String(body.warehouseCity).slice(0, 80) : null),
    minOrderQty,
    wholesaleUnitType,
    itemsPerPackage,
    quantityIncrement,
    stockQuantity,
    sku: body.sku ? String(body.sku).slice(0, 60) : null,
    status,
    reviewStatus: productReviewClock ? productReviewClock.reviewStatus : "approved",
    reviewSubmittedAt: productReviewClock?.reviewSubmittedAt ?? null,
    autoApproveAt: productReviewClock?.autoApproveAt ?? null,
    rejectionReason: null,
    rejectedAt: null,
    rejectedBy: null,
    contactOnly: true,
    offersLocalDelivery: !!body.offersLocalDelivery,
    offersWarehousePickup: body.offersWarehousePickup !== false,
  } as typeof wholesaleProductsTable.$inferInsert;

  const { created, tiers } = await db.transaction(async (tx) => {
    const [createdRow] = await tx
      .insert(wholesaleProductsTable)
      .values(productValues)
      .returning();

    if (!createdRow) {
      throw new Error("WHOLESALE_PRODUCT_CREATION_FAILED");
    }

    if (warehouse) {
      await tx
        .insert(wholesaleInventoryTable)
        .values({
          warehouseId: warehouse.id,
          productId: createdRow.id,
          stockQuantity,
        })
        .onConflictDoUpdate({
          target: [wholesaleInventoryTable.warehouseId, wholesaleInventoryTable.productId],
          set: { stockQuantity, updatedAt: new Date() },
        });
    }

    const rows = (parsedTiers ?? []).map((tier) => ({
      ...tier,
      productId: createdRow.id,
    }));

    const createdTiers = rows.length
      ? await tx.insert(wholesalePriceTiersTable).values(rows).returning()
      : [];

    return { created: createdRow, tiers: createdTiers };
  });

  const [seller] = await db
    .select({ id: usersTable.id, name: usersTable.name, avatar: usersTable.avatar })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);

  res.status(201).json({ product: shapeProduct(created, seller ?? null, tiers, warehouse) });
});

router.patch("/wholesale/products/:id", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.userId!;
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid product id" });
    return;
  }

  const [existing] = await db.select().from(wholesaleProductsTable).where(eq(wholesaleProductsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  const managedSellerIds = await wholesaleManagedSellerIds(userId);
  const isWholesaleAdmin = isWholesaleSuperAdmin(req.user) || (getRole(req.user) === "admin" && !isAdminAccessSuspended(req.user));
  const inScope = (country: string | null) => isWholesaleAdmin && matchesCatalogCountry(catalogCountries(req.user!), country);
  const managesSeller = managedSellerIds.includes(existing.sellerId);
  if ((!managesSeller || isWholesaleAdmin) && !inScope(existing.country)) {
    res.status(403).json({ error: "Not allowed" });
    return;
  }

  const body = req.body ?? {};
  if (!validListingCounts(body)) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  const patch: Record<string, unknown> = {};
  if (isWholesaleAdmin && (body.reviewStatus === "rejected" || body.reviewDecision === "reject")) {
    if (!matchesCatalogCountry(catalogCountries(req.user!), existing.country)) { res.status(403).json({ error: "Forbidden" }); return; }
    const rej = rejectModuleReviewFields({
      reason: body.rejectionReason ? String(body.rejectionReason) : String(body.reason || ""),
      rejectedBy: userId,
    });
    patch.reviewStatus = rej.reviewStatus;
    patch.rejectionReason = rej.rejectionReason;
    patch.rejectedAt = rej.rejectedAt;
    patch.rejectedBy = rej.rejectedBy;
    patch.autoApproveAt = null;
  }

  if (body.title != null) {
    const title = String(body.title).trim().slice(0, 160);
    if (title.length < 3) {
      res.status(400).json({ error: "INVALID_WHOLESALE_TITLE" });
      return;
    }
    patch.title = title;
  }
  if ("sku" in body) patch.sku = String(body.sku ?? "").trim().slice(0, 60) || null;
  if (typeof body.offersLocalDelivery === "boolean") patch.offersLocalDelivery = body.offersLocalDelivery;
  if (typeof body.offersWarehousePickup === "boolean") patch.offersWarehousePickup = body.offersWarehousePickup;
  if (body.description != null) patch.description = String(body.description).trim().slice(0, 4000);
  if (body.unitPrice != null) {
    const unitPrice = Number(body.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      res.status(400).json({ error: "Invalid unit price" });
      return;
    }
    patch.unitPrice = unitPrice;
  }
  if (body.category != null) {
    if (!findWholesaleCategory(body.category)) {
      res.status(400).json({
        error: "Choose a Flexa Wholesale B2B category (Food & Beverages, Clothing & Footwear, etc.)",
      });
      return;
    }
    const main = canonicalizeWholesaleCategory(body.category)!;
    const sub = body.subcategory ? String(body.subcategory).trim().slice(0, 80) : "";
    patch.category = sub ? `${main} > ${sub}`.slice(0, 80) : main;
  }
  if (body.currency != null) patch.currency = String(body.currency).trim().slice(0, 8).toUpperCase();
  const changedPublicationFields = ["warehouseId", "minOrderQty", "quantityIncrement",
    "itemsPerPackage", "wholesaleUnitType", "images"].some(key => body[key] != null);
  if (body.status != null || (existing.status === "active" && changedPublicationFields)) {
    const status = String(body.status ?? existing.status);
    if (!["active", "draft", "hidden", "archived"].includes(status)) {
      res.status(400).json({ error: "Invalid status" });
      return;
    }
    if (status === "active") {
      const whId = body.warehouseId != null ? Number(body.warehouseId) : existing.warehouseId;
      if (!whId) {
        res.status(400).json({ error: "Verified warehouse required to publish" });
        return;
      }
      const [wh] = await db.select().from(wholesaleWarehousesTable).where(eq(wholesaleWarehousesTable.id, whId)).limit(1);
      if (!wh || wh.sellerId !== existing.sellerId || !wh.isActive || wh.verificationStatus !== "verified") {
        res.status(400).json({ error: "Warehouse must be verified in the selling country before publishing" });
        return;
      }
      patch.warehouseId = wh.id;
      patch.country = wh.country;
      patch.city = wh.city;
      patch.warehouseName = wh.name;
      patch.warehouseCity = wh.city;
      const imgs = Array.isArray(body.images) ? body.images.filter((image: unknown) => typeof image === "string" && image.trim()) : existing.images;
      if (!imgs?.length) {
        res.status(400).json({ error: "At least one product image is required to publish" });
        return;
      }
      const packagingCheck = validateWholesalePublishFields({
        wholesaleUnitType: body.wholesaleUnitType ?? existing.wholesaleUnitType,
        itemsPerPackage: body.itemsPerPackage ?? (existing as any).itemsPerPackage,
        minOrderQty: body.minOrderQty ?? existing.minOrderQty,
        quantityIncrement: body.quantityIncrement ?? (existing as any).quantityIncrement,
        unitPrice: body.unitPrice ?? existing.unitPrice,
      });
      if (!packagingCheck.ok) {
        res.status(400).json({ error: packagingCheck.error });
        return;
      }
      patch.wholesaleUnitType = packagingCheck.packaging;
      patch.itemsPerPackage = packagingCheck.itemsPerPackage;
      patch.minOrderQty = packagingCheck.minOrderQty;
      patch.quantityIncrement = packagingCheck.quantityIncrement;
      if (existing.status !== "active") {
        const productReviewClock = startModuleReviewClock();
        patch.reviewStatus = productReviewClock.reviewStatus;
        patch.reviewSubmittedAt = productReviewClock.reviewSubmittedAt;
        patch.autoApproveAt = productReviewClock.autoApproveAt;
        patch.rejectionReason = null;
        patch.rejectedAt = null;
        patch.rejectedBy = null;
      }
    }
    patch.status = status;
  }
  if (body.stockQuantity != null) patch.stockQuantity = Math.max(0, Math.floor(Number(body.stockQuantity) || 0));
  if (body.minOrderQty != null && patch.minOrderQty == null) {
    patch.minOrderQty = Math.max(1, Math.floor(Number(body.minOrderQty) || 1));
  }
  if (body.itemsPerPackage != null && patch.itemsPerPackage == null) {
    patch.itemsPerPackage = Math.max(1, Math.floor(Number(body.itemsPerPackage) || 1));
  }
  if (body.quantityIncrement != null && patch.quantityIncrement == null) {
    patch.quantityIncrement = Math.max(1, Math.floor(Number(body.quantityIncrement) || 1));
  }
  if (body.wholesaleUnitType != null && patch.wholesaleUnitType == null) {
    patch.wholesaleUnitType = String(body.wholesaleUnitType).slice(0, 40);
  }
  if (body.category != null || body.categoryAttributes != null) {
    const next = findWholesaleCategory(String(patch.category ?? existing.category ?? "").split(">")[0].trim());
    if (!next) { res.status(400).json({error:"Unknown category"}); return; }
    const prev = existing.categorySlug || findWholesaleCategory((existing.category || "").split(">")[0].trim())?.slug;
    const attrs = body.categoryAttributes ?? (prev === next.slug ? existing.categoryAttributes : {});
    if (!attrs || typeof attrs !== "object" || Array.isArray(attrs)) {
      res.status(400).json({error:"Invalid attributes"}); return;
    }
    patch.categorySlug = next.slug;
    patch.categoryAttributes = attrs;
    if ((patch.status ?? existing.status) === "active" && (prev !== next.slug || Object.keys(attrs).length)) {
      const data = {...existing, ...patch};
      const checked = validateMarketplaceCategoryForm({
        module:"wholesale", categorySlug:next.slug, purpose:"publish",
        attributes:{...attrs, title:data.title, description:data.description, sku:data.sku,
          stockQuantity:data.stockQuantity, minOrderQty:data.minOrderQty, wholesaleUnitType:data.wholesaleUnitType,
          itemsPerPackage:data.itemsPerPackage, currency:data.currency, priceMinor:Math.round(Number(data.unitPrice)*100)},
        allowedCurrencies:["USD","HTG","DOP","CAD","EUR"],
      });
      if (!checked.ok) {res.status(400).json({error:"Invalid wholesale category form",details:checked.errors});return;}
      patch.categoryAttributes = checked.attributes;
      patch.formSchemaVersion = checked.schemaVersion;
    }
  }
  if (Array.isArray(body.images)) {
    patch.images = body.images.map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 8);
  }
  if (Array.isArray(body.videos)) {
    patch.videos = body.videos.map((x: unknown) => String(x).trim()).filter((url: string) => /^https:\/\//i.test(url)).slice(0, 4);
  }

  if (body.warehouseId != null) {
    const whId = Number(body.warehouseId);
    const [wh] = await db.select().from(wholesaleWarehousesTable).where(eq(wholesaleWarehousesTable.id, whId)).limit(1);
    if (!wh || wh.sellerId !== existing.sellerId) {
      res.status(400).json({ error: "Invalid warehouse" });
      return;
    }
    patch.warehouseId = wh.id;
    patch.country = wh.country;
    patch.city = wh.city;
    patch.warehouseName = wh.name;
    patch.warehouseCity = wh.city;
  }

  const parsedTiers =
    body.tiers === undefined ? undefined : parseWholesaleTiers(body.tiers);
  if (parsedTiers === null) {
    res.status(400).json({ error: "INVALID_WHOLESALE_TIERS" });
    return;
  }

  if (isWholesaleAdmin && patch.country != null && !inScope(String(patch.country))) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (typeof body.featured === "boolean") {
    await setWholesaleProductFeatured(id, existing.sellerId, userId, body.featured);
  }

  const { updated, tiers } = await db.transaction(async (tx) => {
    const [product] = await tx
      .update(wholesaleProductsTable)
      .set({ ...patch, updatedAt: new Date() } as typeof wholesaleProductsTable.$inferInsert)
      .where(eq(wholesaleProductsTable.id, id))
      .returning();

    if (!product) {
      throw new Error("WHOLESALE_PRODUCT_NOT_FOUND");
    }

    if ((patch.stockQuantity != null || product.warehouseId !== existing.warehouseId) && product.warehouseId) {
      await tx
        .insert(wholesaleInventoryTable)
        .values({
          warehouseId: product.warehouseId,
          productId: product.id,
          stockQuantity: product.stockQuantity,
        })
        .onConflictDoUpdate({
          target: [wholesaleInventoryTable.warehouseId, wholesaleInventoryTable.productId],
          set: { stockQuantity: product.stockQuantity, updatedAt: new Date() },
        });
    }

    // Legacy web listings saved the base price as an open tier. Remove only that
    // redundant row so an edit cannot leave the old price overriding the new base.
    if (parsedTiers === undefined && (patch.unitPrice != null || patch.minOrderQty != null)) {
      await tx.delete(wholesalePriceTiersTable).where(and(
        eq(wholesalePriceTiersTable.productId, id),
        eq(wholesalePriceTiersTable.minQuantity, existing.minOrderQty),
        eq(wholesalePriceTiersTable.unitPrice, existing.unitPrice),
        sql`${wholesalePriceTiersTable.maxQuantity} IS NULL`,
      ));
    }
    if (parsedTiers !== undefined) {
      await tx
        .delete(wholesalePriceTiersTable)
        .where(eq(wholesalePriceTiersTable.productId, id));

      if (parsedTiers.length > 0) {
        await tx.insert(wholesalePriceTiersTable).values(
          parsedTiers.map((tier) => ({
            ...tier,
            productId: id,
          })),
        );
      }
    }

    const nextTiers = await tx
      .select()
      .from(wholesalePriceTiersTable)
      .where(eq(wholesalePriceTiersTable.productId, id));

    return { updated: product, tiers: nextTiers };
  });

  const [seller] = await db
    .select({ id: usersTable.id, name: usersTable.name, avatar: usersTable.avatar })
    .from(usersTable)
    .where(eq(usersTable.id, updated.sellerId))
    .limit(1);
  let warehouse: typeof wholesaleWarehousesTable.$inferSelect | null = null;
  if (updated.warehouseId) {
    const [wh] = await db.select().from(wholesaleWarehousesTable).where(eq(wholesaleWarehousesTable.id, updated.warehouseId)).limit(1);
    warehouse = wh ?? null;
  }

  const featuredIds = await wholesaleFeaturedProductIds();
  res.json({
    product: {
      ...shapeProduct(updated, seller ?? null, tiers, warehouse),
      viewerIsOwner: managesSeller,
      featured: featuredIds.has(updated.id),
    },
  });
});

/* ─── Inventory ──────────────────────────────────────────────────────────── */

router.get("/wholesale/inventory", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const warehouseId = req.query.warehouseId != null ? Number(req.query.warehouseId) : null;

  const managedSellerIds = await wholesaleManagedSellerIds(userId);
  const myWarehouses = await db
    .select()
    .from(wholesaleWarehousesTable)
    .where(inArray(wholesaleWarehousesTable.sellerId, managedSellerIds));
  const whIds = myWarehouses.map((w) => w.id);
  if (!whIds.length) {
    res.json({ inventory: [], warehouses: [] });
    return;
  }

  const filterIds = warehouseId && whIds.includes(warehouseId) ? [warehouseId] : whIds;
  const rows = await db
    .select({
      inventory: wholesaleInventoryTable,
      product: wholesaleProductsTable,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleInventoryTable)
    .innerJoin(wholesaleProductsTable, eq(wholesaleInventoryTable.productId, wholesaleProductsTable.id))
    .innerJoin(wholesaleWarehousesTable, eq(wholesaleInventoryTable.warehouseId, wholesaleWarehousesTable.id))
    .where(inArray(wholesaleInventoryTable.warehouseId, filterIds))
    .orderBy(desc(wholesaleInventoryTable.updatedAt))
    .limit(200);

  res.json({
    warehouses: myWarehouses.map((w) => shapeWarehouse(w)),
    inventory: rows.map((r) => ({
      id: r.inventory.id,
      warehouseId: r.inventory.warehouseId,
      warehouseName: r.warehouse.name,
      warehouseCountry: r.warehouse.country,
      productId: r.product.id,
      productTitle: r.product.title,
      sku: r.product.sku,
      stockQuantity: r.inventory.stockQuantity,
      productStatus: r.product.status,
      updatedAt: r.inventory.updatedAt.toISOString(),
    })),
  });
});

router.patch("/wholesale/inventory/:id", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.userId!;
  if (!validCount(req.body?.stockQuantity, 0)) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  const stockQuantity = Number(req.body.stockQuantity);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid inventory id" });
    return;
  }

  const [row] = await db
    .select({
      inventory: wholesaleInventoryTable,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleInventoryTable)
    .innerJoin(wholesaleWarehousesTable, eq(wholesaleInventoryTable.warehouseId, wholesaleWarehousesTable.id))
    .where(eq(wholesaleInventoryTable.id, id))
    .limit(1);

  const managedSellerIds = await wholesaleManagedSellerIds(userId);
  if (!row || !managedSellerIds.includes(row.warehouse.sellerId)) {
    res.status(404).json({ error: "Inventory row not found" });
    return;
  }

  // Use the same lock order as listing edits, and update only the current primary depot.
  const updated = await db.transaction(async (tx) => {
    await tx.update(wholesaleProductsTable)
      .set({ stockQuantity, updatedAt: new Date() })
      .where(and(
        eq(wholesaleProductsTable.id, row.inventory.productId),
        eq(wholesaleProductsTable.sellerId, row.warehouse.sellerId),
        eq(wholesaleProductsTable.warehouseId, row.warehouse.id),
      ));
    const [inventory] = await tx.update(wholesaleInventoryTable)
      .set({ stockQuantity, updatedAt: new Date() })
      .where(and(eq(wholesaleInventoryTable.id, id),
        eq(wholesaleInventoryTable.warehouseId, row.warehouse.id),
        eq(wholesaleInventoryTable.productId, row.inventory.productId)))
      .returning();
    if (!inventory) throw new Error("WHOLESALE_INVENTORY_NOT_FOUND");
    return inventory;
  });

  res.json({ inventory: updated });
});

/* ─── Favorites ──────────────────────────────────────────────────────────── */

router.get("/wholesale/favorites", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const { limit, offset } = parsePagination(req.query);
  const resolved = resolveBuyerCountry({
    queryCountry: String(req.query.country ?? ""),
    profileCountry: req.user?.country ?? null,
    mine: false,
    admin: canWholesaleStaffBrowseCountry(req.user),
  });
  if (resolved.error || (!resolved.country && !resolved.allCountries)) {
    res.status(400).json({ error: resolved.error || "Your account country is required" });
    return;
  }
  const country = resolved.country;

  const favConds = [
    eq(wholesaleFavoritesTable.userId, userId),
    eq(wholesaleProductsTable.status, "active"),
    eq((wholesaleProductsTable as any).reviewStatus, "approved"),
    ...(!resolved.allCountries && country
      ? buyerVisibleWarehouseConds(country)
      : buyerVerifiedWarehouseConds()),
  ];
  const whereClause = and(...favConds);

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(wholesaleFavoritesTable)
    .innerJoin(wholesaleProductsTable, eq(wholesaleFavoritesTable.productId, wholesaleProductsTable.id))
    .innerJoin(wholesaleWarehousesTable, eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id))
    .where(whereClause);
  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      favorite: wholesaleFavoritesTable,
      product: wholesaleProductsTable,
      sellerName: usersTable.name,
      sellerAvatar: usersTable.avatar,
      sellerId: usersTable.id,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleFavoritesTable)
    .innerJoin(wholesaleProductsTable, eq(wholesaleFavoritesTable.productId, wholesaleProductsTable.id))
    .innerJoin(wholesaleWarehousesTable, eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id))
    .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id))
    .where(whereClause)
    .orderBy(desc(wholesaleFavoritesTable.createdAt))
    .limit(limit)
    .offset(offset);

  const productIds = rows.map((r) => r.product.id);
  const tiers = productIds.length
    ? await db.select().from(wholesalePriceTiersTable).where(inArray(wholesalePriceTiersTable.productId, productIds))
    : [];
  const tiersByProduct = new Map<number, typeof tiers>();
  for (const tier of tiers) {
    const list = tiersByProduct.get(tier.productId) ?? [];
    list.push(tier);
    tiersByProduct.set(tier.productId, list);
  }

  const showStockBySeller = await loadShowStockBySellerIds(rows.map((r) => r.product.sellerId));
  const adminFavs = isWholesaleSuperAdmin(req.user) && String(req.query.admin ?? "") === "1";
  const visibleFavs = rows.filter((r) => {
    if (!adminFavs && !isWholesaleConfigComplete(r.product)) return false;
    if (
      !adminFavs &&
      isWholesaleQaListing({
        title: r.product.title,
        description: r.product.description,
        sellerName: r.sellerName,
        sku: r.product.sku,
      })
    ) {
      return false;
    }
    return true;
  });

  res.json({
    favorites: visibleFavs.map((r) => {
      const isOwner = r.product.sellerId === userId;
      const hideStock =
        !isOwner && !isWholesaleSuperAdmin(req.user) && showStockBySeller.get(r.product.sellerId) === false;
      return {
        id: r.favorite.id,
        createdAt: r.favorite.createdAt.toISOString(),
        product: shapeProduct(
          r.product,
          r.sellerId ? { id: r.sellerId, name: r.sellerName ?? "", avatar: r.sellerAvatar } : null,
          tiersByProduct.get(r.product.id) ?? [],
          r.warehouse,
          { hideStock },
        ),
      };
    }),
    pagination: {
      limit,
      offset,
      total: Math.max(0, total - (rows.length - visibleFavs.length)),
      hasMore: offset + rows.length < total,
    },
    countryFilter: country,
  });
});

router.post("/wholesale/favorites", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const productId = Number(req.body?.productId);
  if (!Number.isFinite(productId) || productId <= 0) {
    res.status(400).json({ error: "Invalid product id" });
    return;
  }
  const loaded = await loadProductWithWarehouse(productId);
  if (!loaded) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  const { product, warehouse } = loaded;
  const staffBrowse = canWholesaleStaffBrowseCountry(req.user);
  const resolvedCountry = resolveBuyerCountry({
    queryCountry: String(req.body?.country ?? req.query.country ?? ""),
    profileCountry: req.user?.country ?? null,
    admin: staffBrowse,
  });
  const buyerCountry =
    resolvedCountry.country || normalizeWholesaleCountry(req.user?.country ?? null);
  if (
    !isWholesaleSuperAdmin(req.user) &&
    (
      (!resolvedCountry.allCountries
        && (!buyerCountry
          || !isWarehouseBuyerVisible({ warehouse, product, buyerCountry })))
      || (resolvedCountry.allCountries
        && (!warehouse?.isActive || warehouse.verificationStatus !== "verified"))
    )
  ) {
    res.status(400).json({
      error: "Can only favorite products available in your account country with a verified warehouse",
      countryFilter: buyerCountry,
      productCountry: product.country,
    });
    return;
  }
  if (product.status !== "active") {
    res.status(400).json({ error: "Product is not active" });
    return;
  }
  const [existing] = await db
    .select()
    .from(wholesaleFavoritesTable)
    .where(and(eq(wholesaleFavoritesTable.userId, userId), eq(wholesaleFavoritesTable.productId, productId)))
    .limit(1);
  if (existing) {
    res.json({ favorite: existing });
    return;
  }
  const [created] = await db
    .insert(wholesaleFavoritesTable)
    .values({ userId, productId })
    .returning();
  res.status(201).json({ favorite: created });
});

router.delete("/wholesale/favorites/:productId", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const productId = Number(req.params.productId);
  if (!Number.isFinite(productId)) {
    res.status(400).json({ error: "Invalid product id" });
    return;
  }
  await db
    .delete(wholesaleFavoritesTable)
    .where(and(eq(wholesaleFavoritesTable.userId, userId), eq(wholesaleFavoritesTable.productId, productId)));
  res.json({ ok: true });
});

/* ─── Product social (likes + comments; independent of favorites) ─────────── */

const wholesaleSocialWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many reactions. Please wait a moment." },
});

async function assertWholesaleProductSocialAccess(
  req: Parameters<typeof requireWholesaleAccess>[0],
  productId: number,
): Promise<{ ok: true; product: typeof wholesaleProductsTable.$inferSelect; warehouse: typeof wholesaleWarehousesTable.$inferSelect | null } | { ok: false; status: number; error: string; code?: string; countryFilter?: string | null }> {
  const loaded = await loadProductWithWarehouse(productId);
  if (!loaded) return { ok: false, status: 404, error: "Product not found" };
  const { product, warehouse } = loaded;
  const isOwner = product.sellerId === req.userId;
  const isAdmin = !!req.user?.isSuperAdmin || !!req.user?.isAdmin;
  if (isAdmin && !matchesCatalogCountry(catalogCountries(req.user!), product.country)) {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  if (!isOwner && !isAdmin) {
    const reviewOk = String((product as any).reviewStatus || "approved").toLowerCase() === "approved";
    if (!reviewOk) return { ok: false, status: 404, error: "Product not found" };
    if (
      isWholesaleQaListing({
        title: product.title,
        description: product.description,
        sellerName: null,
        sku: product.sku,
      })
    ) {
      return { ok: false, status: 404, error: "Product not found" };
    }
    if (!isWholesaleConfigComplete(product) || product.status !== "active") {
      return {
        ok: false,
        status: 404,
        error: "This listing is missing wholesale packaging configuration.",
        code: "WHOLESALE_PACKAGING_INCOMPLETE",
      };
    }
    const resolvedCountry = resolveBuyerCountry({
      queryCountry: String(req.query.country ?? ""),
      profileCountry: req.user?.country ?? null,
      admin: canWholesaleStaffBrowseCountry(req.user),
    });
    const buyerCountry =
      resolvedCountry.country || normalizeWholesaleCountry(req.user?.country ?? null);
    if (!resolvedCountry.allCountries && !buyerCountry) {
      return {
        ok: false,
        status: 400,
        error: resolvedCountry.error || "Your account country is required",
        countryFilter: null,
      };
    }
    if (
      !resolvedCountry.allCountries
      && !isWarehouseBuyerVisible({ warehouse, product, buyerCountry: buyerCountry! })
    ) {
      return {
        ok: false,
        status: 404,
        error: "Product not available in your account country (requires an active verified warehouse)",
        countryFilter: buyerCountry,
      };
    }
    if (
      resolvedCountry.allCountries
      && (!warehouse?.isActive || warehouse.verificationStatus !== "verified")
    ) {
      return {
        ok: false,
        status: 404,
        error: "Product not available (requires an active verified warehouse)",
        countryFilter: null,
      };
    }
  }
  return { ok: true, product, warehouse };
}

async function loadWholesaleSocialPayload(
  productId: number,
  viewerId: number | null | undefined,
  offset = 0,
  limit = WHOLESALE_COMMENT_PAGE_SIZE,
) {
  const [likesRow] = await db
    .select({ likes: sql<number>`count(*)::int` })
    .from(wholesaleProductLikesTable)
    .where(eq(wholesaleProductLikesTable.productId, productId));
  const likes = Number(likesRow?.likes ?? 0);

  let liked = false;
  if (viewerId && viewerId > 0) {
    const [mine] = await db
      .select({ productId: wholesaleProductLikesTable.productId })
      .from(wholesaleProductLikesTable)
      .where(
        and(
          eq(wholesaleProductLikesTable.productId, productId),
          eq(wholesaleProductLikesTable.userId, viewerId),
        ),
      )
      .limit(1);
    liked = !!mine;
  }

  const blockFilter =
    viewerId && viewerId > 0
      ? sql`NOT EXISTS (
          SELECT 1 FROM user_blocks ub
          WHERE (ub.blocker_id = ${viewerId} AND ub.blocked_id = ${wholesaleProductCommentsTable.userId})
             OR (ub.blocker_id = ${wholesaleProductCommentsTable.userId} AND ub.blocked_id = ${viewerId})
        )`
      : sql`true`;

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(wholesaleProductCommentsTable)
    .where(and(eq(wholesaleProductCommentsTable.productId, productId), blockFilter));
  const count = Number(countRow?.count ?? 0);

  const rows = await db
    .select({
      id: wholesaleProductCommentsTable.id,
      body: wholesaleProductCommentsTable.body,
      createdAt: wholesaleProductCommentsTable.createdAt,
      updatedAt: wholesaleProductCommentsTable.updatedAt,
      userId: wholesaleProductCommentsTable.userId,
      userName: usersTable.name,
      userAvatar: usersTable.avatar,
    })
    .from(wholesaleProductCommentsTable)
    .leftJoin(usersTable, eq(wholesaleProductCommentsTable.userId, usersTable.id))
    .where(and(eq(wholesaleProductCommentsTable.productId, productId), blockFilter))
    .orderBy(desc(wholesaleProductCommentsTable.createdAt), desc(wholesaleProductCommentsTable.id))
    .limit(limit)
    .offset(offset);

  const isStaff = false;
  const comments = rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    user: {
      id: r.userId,
      name: publicDisplayName(r.userName, "User"),
      avatar: r.userAvatar ?? null,
    },
    canDelete: viewerId === r.userId || isStaff,
  }));

  const nextOffset = offset + rows.length;
  return {
    likes,
    liked,
    count,
    comments,
    next: nextOffset < count ? nextOffset : null,
  };
}

router.get("/wholesale/products/:id/social", requireWholesaleAccess, async (req, res): Promise<void> => {
  const productId = Number(req.params.id);
  if (!Number.isFinite(productId) || productId <= 0) {
    res.status(400).json({ error: "Invalid product id" });
    return;
  }
  const access = await assertWholesaleProductSocialAccess(req, productId);
  if (!access.ok) {
    res.status(access.status).json({
      error: access.error,
      ...(access.code ? { code: access.code } : {}),
      ...(access.countryFilter !== undefined ? { countryFilter: access.countryFilter } : {}),
    });
    return;
  }

  const { limit, offset } = parsePagination({
    ...req.query,
    limit: req.query.limit ?? WHOLESALE_COMMENT_PAGE_SIZE,
  });
  const pageLimit = Math.min(WHOLESALE_COMMENT_PAGE_SIZE, Math.max(1, limit));
  const pageOffset = Math.max(0, offset);

  try {
    const payload = await loadWholesaleSocialPayload(productId, req.userId ?? null, pageOffset, pageLimit);
    // Recompute canDelete with admin privilege
    const isAdmin = !!req.user?.isSuperAdmin || !!req.user?.isAdmin;
    if (isAdmin) {
      payload.comments = payload.comments.map((c) => ({ ...c, canDelete: true }));
    } else if (req.userId) {
      payload.comments = payload.comments.map((c) => ({
        ...c,
        canDelete: c.user.id === req.userId,
      }));
    }
    res.json(payload);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Could not load social data" });
  }
});

router.post(
  "/wholesale/products/:id/social",
  requireWholesaleAuthAccess,
  requireNotRestricted,
  wholesaleSocialWriteLimiter,
  async (req, res): Promise<void> => {
    const productId = Number(req.params.id);
    if (!Number.isFinite(productId) || productId <= 0) {
      res.status(400).json({ error: "Invalid product id" });
      return;
    }
    const action = parseWholesaleSocialAction(req.body?.action);
    if (!action) {
      res.status(400).json({ error: "Invalid action" });
      return;
    }

    const access = await assertWholesaleProductSocialAccess(req, productId);
    if (!access.ok) {
      res.status(access.status).json({
        error: access.error,
        ...(access.code ? { code: access.code } : {}),
      });
      return;
    }

    const userId = req.userId!;
    const isAdmin = !!req.user?.isSuperAdmin || !!req.user?.isAdmin;

    try {
      if (action === "like") {
        await db
          .insert(wholesaleProductLikesTable)
          .values({ productId, userId })
          .onConflictDoNothing();
      } else if (action === "unlike") {
        await db
          .delete(wholesaleProductLikesTable)
          .where(
            and(
              eq(wholesaleProductLikesTable.productId, productId),
              eq(wholesaleProductLikesTable.userId, userId),
            ),
          );
      } else if (action === "comment") {
        const body = normalizeWholesaleCommentBody(req.body?.body);
        if (!body) {
          res.status(400).json({
            error: `Comment required (max ${WHOLESALE_COMMENT_MAX_LEN} characters)`,
          });
          return;
        }
        if (isWholesaleCommentSpam(body)) {
          res.status(400).json({ error: "Comment rejected" });
          return;
        }
        await db.insert(wholesaleProductCommentsTable).values({
          productId,
          userId,
          body,
        });
      } else if (action === "delete" || action === "report") {
        const commentId = Number(req.body?.commentId);
        if (!Number.isFinite(commentId) || commentId <= 0) {
          res.status(400).json({ error: "Invalid comment id" });
          return;
        }
        const [row] = await db
          .select()
          .from(wholesaleProductCommentsTable)
          .where(
            and(
              eq(wholesaleProductCommentsTable.id, commentId),
              eq(wholesaleProductCommentsTable.productId, productId),
            ),
          )
          .limit(1);
        if (!row) {
          res.status(404).json({ error: "Comment not found" });
          return;
        }
        if (action === "report") {
          if (row.userId === userId) {
            res.status(400).json({ error: "Cannot report your own comment" });
            return;
          }
          const reason = `comment:${row.id}`;
          const [existing] = await db.select({ id: wholesaleReportsTable.id })
            .from(wholesaleReportsTable)
            .where(and(eq(wholesaleReportsTable.reporterId, userId),
              eq(wholesaleReportsTable.productId, productId),
              eq(wholesaleReportsTable.reason, reason))).limit(1);
          if (!existing) {
            await db.insert(wholesaleReportsTable).values({
              reporterId: userId, productId, reason,
              details: `Comment #${row.id} by user #${row.userId}: ${row.body}`,
            });
          }
        } else if (row.userId !== userId && !isAdmin) {
          res.status(403).json({ error: "Not allowed to delete this comment" });
          return;
        }
        if (action === "delete") await db
          .delete(wholesaleProductCommentsTable)
          .where(eq(wholesaleProductCommentsTable.id, commentId));
      }

      const payload = await loadWholesaleSocialPayload(productId, userId, 0, WHOLESALE_COMMENT_PAGE_SIZE);
      payload.comments = payload.comments.map((c) => ({
        ...c,
        canDelete: isAdmin || c.user.id === userId,
      }));
      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Could not update social data" });
    }
  },
);

/* ─── Inquiries / quotes ─────────────────────────────────────────────────── */

router.get("/wholesale/inquiries", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const role = String(req.query.role ?? "buyer");
  const isSeller = role === "seller";
  const access = wholesaleChatScope(req.user!);

  const conds = [
    isSeller
      ? eq(wholesaleInquiriesTable.sellerId, userId)
      : eq(wholesaleInquiriesTable.buyerId, userId),
  ];
  // Admins can reopen their own chats across their assigned catalog countries.
  if (!isSeller && access.role !== "buyer") {
    const scope = catalogFilter("wholesale_products", access.countries);
    if (scope) conds.push(sql`(${wholesaleInquiriesTable.productId} IS NULL OR ${scope})`);
  } else if (!isSeller && access.role === "buyer") {
    const buyerCountry = access.country;
    if (!buyerCountry) {
      res.status(400).json({ error: "Your account country is required" });
      return;
    }
    conds.push(
      sql`(${wholesaleInquiriesTable.productId} IS NULL OR ${countryColumnMatches(wholesaleProductsTable.country, buyerCountry)})`,
    );
  }

  const rows = await db
    .select({
      inquiry: wholesaleInquiriesTable,
      productTitle: wholesaleProductsTable.title,
      productImages: wholesaleProductsTable.images,
      productCountry: wholesaleProductsTable.country,
    })
    .from(wholesaleInquiriesTable)
    .leftJoin(wholesaleProductsTable, eq(wholesaleInquiriesTable.productId, wholesaleProductsTable.id))
    .where(and(...conds))
    .orderBy(desc(wholesaleInquiriesTable.createdAt))
    .limit(100);

  res.json({
    inquiries: rows.map((r) => ({
      id: r.inquiry.id,
      buyerId: r.inquiry.buyerId,
      sellerId: r.inquiry.sellerId,
      productId: r.inquiry.productId,
      productTitle: r.productTitle,
      productImageUrl: r.productImages?.find((url) => url?.trim()) ?? null,
      productCountry: r.productCountry,
      qty: r.inquiry.qty,
      message: r.inquiry.message,
      status: r.inquiry.status,
      conversationId: r.inquiry.conversationId,
      createdAt: r.inquiry.createdAt.toISOString(),
    })),
  });
});

router.post("/wholesale/inquiries", requireWholesaleAuthAccess, wholesaleWriteLimiter, async (req, res): Promise<void> => {
  const buyerId = req.userId!;
  const sellerId = Number(req.body?.sellerId);
  const productId = req.body?.productId != null ? Number(req.body.productId) : null;
  const qtyProvided = req.body?.qty !== undefined;
  if (qtyProvided && !validCount(req.body.qty)) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  const qty = qtyProvided ? Number(req.body.qty) : 0;
  const message = String(req.body?.message ?? "").trim().slice(0, 2000);

  if (!Number.isFinite(sellerId) || sellerId <= 0) {
    res.status(400).json({ error: "Invalid seller" });
    return;
  }
  if (buyerId === sellerId) {
    res.status(400).json({ error: "Cannot inquire with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  if (!productId || !Number.isFinite(productId)) {
    res.status(400).json({ error: "Product id is required for wholesale inquiries" });
    return;
  }

  const loaded = await loadProductWithWarehouse(productId);
  if (!loaded) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  if (loaded.product.sellerId !== sellerId) {
    res.status(400).json({ error: "Seller does not own this product" });
    return;
  }
  if (await viewerOwnsWholesaleProduct({
    userId: buyerId, productSellerId: loaded.product.sellerId, warehouseSellerId: loaded.warehouse?.sellerId,
  })) {
    res.status(400).json({ error: "Cannot inquire with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  const denial = wholesaleChatDenial(req.user!, loaded);
  if (denial) {
    res.status(denial.status).json({ error: denial.error });
    return;
  }
  const inquiryMoq = Math.max(2, Math.floor(Number(loaded.product.minOrderQty) || 2));
  const inquiryInc = Math.max(1, Math.floor(Number((loaded.product as any).quantityIncrement) || 1));
  const inquiryStock = Math.max(0, Math.floor(Number(loaded.product.stockQuantity) || 0));
  const inquiryQty = qtyProvided ? qty : inquiryMoq;
  // Mirror chat path: when showStock=false, never validate against real stock
  // (that would let buyers oracle hidden inventory via 400 vs success).
  const inquiryShowStock = await loadShowStockBySellerIds([loaded.product.sellerId]);
  const inquiryIncludeStock = inquiryShowStock.get(loaded.product.sellerId) !== false;
  if (inquiryIncludeStock && !validateWholesaleQuantity(inquiryQty, inquiryMoq, inquiryInc, inquiryStock)) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  if (
    qtyProvided &&
    !inquiryIncludeStock &&
    !(
      Number.isSafeInteger(inquiryQty) &&
      inquiryQty >= inquiryMoq &&
      (inquiryQty - inquiryMoq) % inquiryInc === 0
    )
  ) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }

  const [created] = await db
    .insert(wholesaleInquiriesTable)
    .values({
      buyerId,
      sellerId,
      productId,
      qty: inquiryQty,
      message,
      status: "open",
    })
    .returning();

  res.status(201).json({ inquiry: created });
});

router.get("/wholesale/inquiries/:id", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid inquiry id" });
    return;
  }

  const [row] = await db
    .select({
      inquiry: wholesaleInquiriesTable,
      product: wholesaleProductsTable,
    })
    .from(wholesaleInquiriesTable)
    .leftJoin(wholesaleProductsTable, eq(wholesaleInquiriesTable.productId, wholesaleProductsTable.id))
    .where(eq(wholesaleInquiriesTable.id, id))
    .limit(1);

  if (!row) {
    res.status(404).json({ error: "Inquiry not found" });
    return;
  }

  const isParty =
    row.inquiry.buyerId === userId ||
    row.inquiry.sellerId === userId ||
    ((isWholesaleSuperAdmin(req.user) || !!req.user?.isAdmin) &&
      matchesCatalogCountry(catalogCountries(req.user!), row.product?.country ?? null));
  if (!isParty) {
    res.status(404).json({ error: "Inquiry not found" });
    return;
  }

  res.json({
    inquiry: {
      id: row.inquiry.id,
      buyerId: row.inquiry.buyerId,
      sellerId: row.inquiry.sellerId,
      productId: row.inquiry.productId,
      qty: row.inquiry.qty,
      message: row.inquiry.message,
      status: row.inquiry.status,
      // quotedUnitPrice column not yet in schema — clients treat null as "not quoted".
      quotedUnitPrice: null,
      conversationId: row.inquiry.conversationId,
      createdAt: row.inquiry.createdAt.toISOString(),
      product: row.product
        ? {
            id: row.product.id,
            title: row.product.title,
            country: row.product.country,
            unitPrice: row.product.unitPrice,
            currency: row.product.currency,
            images: row.product.images,
          }
        : null,
    },
  });
});

router.patch("/wholesale/inquiries/:id", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid inquiry id" });
    return;
  }

  const [existing] = await db
    .select()
    .from(wholesaleInquiriesTable)
    .where(eq(wholesaleInquiriesTable.id, id))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Inquiry not found" });
    return;
  }

  const isSeller = existing.sellerId === userId || isWholesaleSuperAdmin(req.user);
  const isBuyer = existing.buyerId === userId;
  if (!isSeller && !isBuyer && (!req.user?.isAdmin ||
      (catalogCountries(req.user) !== null && (!existing.productId ||
        !await mayManageCatalog(req.user, "wholesale", "wholesale_products", existing.productId))))) {
    res.status(403).json({ error: "Not allowed" });
    return;
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (req.body?.status != null) {
    const status = String(req.body.status).trim();
    if (!["open", "quoted", "closed", "accepted", "rejected"].includes(status)) {
      res.status(400).json({ error: "Invalid status" });
      return;
    }
    // Sellers quote/close; buyers may close/accept.
    if (status === "quoted" && !isSeller) {
      res.status(403).json({ error: "Only seller can set quoted status" });
      return;
    }
    patch.status = status;
  }
  // quotedUnitPrice persistence requires a schema column; accept request without writing yet.
  if (req.body?.quotedUnitPrice != null && !isSeller) {
    res.status(403).json({ error: "Only seller can set quote price" });
    return;
  }
  if (req.body?.quotedUnitPrice != null && !patch.status) {
    patch.status = "quoted";
  }

  const [updated] = await db
    .update(wholesaleInquiriesTable)
    .set(patch as any)
    .where(eq(wholesaleInquiriesTable.id, id))
    .returning();

  res.json({ inquiry: { ...updated, quotedUnitPrice: null } });
});

/* ─── Seller dashboard stats ─────────────────────────────────────────────── */

router.get("/wholesale/seller/stats", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;

  const [listingCounts] = await db
    .select({
      active: sql<number>`count(*) filter (where ${wholesaleProductsTable.status} = 'active')`,
      draft: sql<number>`count(*) filter (where ${wholesaleProductsTable.status} = 'draft')`,
      archived: sql<number>`count(*) filter (where ${wholesaleProductsTable.status} = 'archived')`,
    })
    .from(wholesaleProductsTable)
    .where(eq(wholesaleProductsTable.sellerId, userId));

  const [whCounts] = await db
    .select({
      total: sql<number>`count(*)`,
      verified: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'verified')`,
      pending: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} in ('pending', 'auto_review', 'manual_review', 'under_review', 'needs_information'))`,
      rejected: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'rejected')`,
      active: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.isActive} = true)`,
    })
    .from(wholesaleWarehousesTable)
    .where(eq(wholesaleWarehousesTable.sellerId, userId));

  const [inqCounts] = await db
    .select({ open: sql<number>`count(*) filter (where ${wholesaleInquiriesTable.status} = 'open')` })
    .from(wholesaleInquiriesTable)
    .where(eq(wholesaleInquiriesTable.sellerId, userId));

  const countries = await db
    .selectDistinct({ country: wholesaleWarehousesTable.country })
    .from(wholesaleWarehousesTable)
    .where(
      and(
        eq(wholesaleWarehousesTable.sellerId, userId),
        eq(wholesaleWarehousesTable.verificationStatus, "verified"),
        eq(wholesaleWarehousesTable.isActive, true),
      ),
    );

  res.json({
    listings: {
      active: Number(listingCounts?.active ?? 0),
      draft: Number(listingCounts?.draft ?? 0),
      archived: Number(listingCounts?.archived ?? 0),
    },
    warehouses: {
      total: Number(whCounts?.total ?? 0),
      verified: Number(whCounts?.verified ?? 0),
      pending: Number((whCounts as { pending?: number } | undefined)?.pending ?? 0),
      rejected: Number((whCounts as { rejected?: number } | undefined)?.rejected ?? 0),
      active: Number((whCounts as { active?: number } | undefined)?.active ?? 0),
    },
    openInquiries: Number(inqCounts?.open ?? 0),
    sellableCountries: countries.map((c) => c.country).filter(Boolean),
  });
});

/**
 * Chat-only wholesale inquiry. Creates/reuses conversationType=wholesale
 * and seeds a durable product card (visible to buyer + seller). Dedupes by
 * clientMessageId so reopening Chat does not spam duplicate cards.
 */
router.post("/wholesale/conversations", requireWholesaleAuthAccess, wholesaleWriteLimiter, async (req, res): Promise<void> => {
  const buyerId = req.userId!;
  const sellerId = Number(req.body?.sellerId);
  const productId = Number(req.body?.productId);
  const productTitle = String(req.body?.productTitle ?? "Wholesale product").trim().slice(0, 160);
  const qtyProvided = req.body?.qty !== undefined;
  if (qtyProvided && !validCount(req.body.qty)) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  const qty = qtyProvided ? Number(req.body.qty) : 0;

  if (!Number.isFinite(sellerId) || sellerId <= 0) {
    res.status(400).json({ error: "Invalid seller" });
    return;
  }
  // Never allow buyer-to-seller self-conversations for any role (including Admin / Super Admin).
  if (Number(buyerId) === Number(sellerId)) {
    res.status(400).json({ error: "Cannot chat with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  if (!Number.isFinite(productId) || productId <= 0) {
    res.status(400).json({ error: "Product id is required" });
    return;
  }

  const loaded = await loadProductWithWarehouse(productId);
  if (!loaded) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  if (Number(loaded.product.sellerId) !== Number(sellerId)) {
    res.status(400).json({ error: "Seller does not own this product" });
    return;
  }
  if (
    await viewerOwnsWholesaleProduct({
      userId: buyerId,
      productSellerId: loaded.product.sellerId,
      warehouseSellerId: loaded.warehouse?.sellerId ?? null,
    })
  ) {
    res.status(400).json({ error: "Cannot chat with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  const denial = wholesaleChatDenial(req.user!, loaded);
  if (denial) {
    res.status(denial.status).json({ error: denial.error });
    return;
  }

  const product = loaded.product;
  if (!isWholesaleConfigComplete(product)) {
    res.status(400).json({
      error: "This listing is missing wholesale packaging configuration. The seller must complete it before chat quotes.",
    });
    return;
  }
  const showStockBySeller = await loadShowStockBySellerIds([product.sellerId]);
  const includeStock = showStockBySeller.get(product.sellerId) !== false;
  const [sellerRow] = await db
    .select({ name: usersTable.name })
    .from(usersTable)
    .where(eq(usersTable.id, product.sellerId))
    .limit(1);
  // Resolve tier price for selected package qty.
  const tiers = await db
    .select()
    .from(wholesalePriceTiersTable)
    .where(eq(wholesalePriceTiersTable.productId, product.id));
  const minOrderQty = Math.max(2, Math.floor(Number(product.minOrderQty) || 2));
  const quantityIncrement = Math.max(1, Math.floor(Number((product as any).quantityIncrement) || 1));
  const availableStock = Math.max(0, Math.floor(Number(product.stockQuantity) || 0));
  const requestedQty = qtyProvided ? qty : minOrderQty;
  if (
    includeStock &&
    !validateWholesaleQuantity(requestedQty, minOrderQty, quantityIncrement, availableStock)
  ) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  if (
    qtyProvided &&
    !includeStock &&
    !(
      Number.isSafeInteger(requestedQty) &&
      requestedQty >= minOrderQty &&
      (requestedQty - minOrderQty) % quantityIncrement === 0
    )
  ) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }
  const clampedQty = qtyProvided
    ? requestedQty
    : clampWholesaleQty(minOrderQty, {
        minOrderQty,
        quantityIncrement,
        stockQuantity: includeStock ? availableStock : null,
      });
  const sortedTiers = [...tiers].sort((a, b) => b.minQuantity - a.minQuantity);
  let unitPrice = Number(product.unitPrice);
  for (const tier of sortedTiers) {
    const inMin = clampedQty >= tier.minQuantity;
    const inMax = tier.maxQuantity == null || clampedQty <= tier.maxQuantity;
    if (inMin && inMax) {
      unitPrice = Number(tier.unitPrice);
      break;
    }
  }
  const card = buildWholesaleCardPayload({
    productId: product.id,
    title: product.title || productTitle,
    image: Array.isArray(product.images) ? product.images[0] ?? null : null,
    unitPrice,
    currency: product.currency,
    minOrderQty: product.minOrderQty,
    wholesaleUnitType: product.wholesaleUnitType,
    itemsPerPackage: Math.max(1, Number((product as any).itemsPerPackage) || 1),
    quantityIncrement: Math.max(1, Number((product as any).quantityIncrement) || 1),
    supplierName: sellerRow?.name ?? null,
    warehouseCity: loaded.warehouse?.city ?? product.warehouseCity ?? product.city ?? null,
    warehouseCountry: loaded.warehouse?.country ?? product.country ?? null,
    warehouseName: loaded.warehouse?.name ?? product.warehouseName ?? null,
    stockQuantity: includeStock ? product.stockQuantity : null,
    qty: clampedQty,
  });
  const cardContent = serializeWholesaleCard(card);
  const preview = wholesaleCardPreview(card);
  const cardKey = wholesaleCardClientMessageId(productId);
  const legacyMarker = `[wholesale:${productId}]`;

  const [open] = await db
    .select()
    .from(conversationsTable)
    .where(
      and(
        eq(conversationsTable.buyerId, buyerId),
        eq(conversationsTable.sellerId, sellerId),
        eq(conversationsTable.conversationType, "wholesale"),
      ),
    )
    .orderBy(desc(conversationsTable.lastMessageAt))
    .limit(1);

  let conversationId = open?.id ?? 0;
  let createdConversation = false;

  if (!conversationId) {
    const [conv] = await db
      .insert(conversationsTable)
      .values({
        listingId: null,
        buyerId,
        sellerId,
        conversationType: "wholesale",
        lastMessage: preview,
        lastMessageAt: new Date(),
      })
      .returning();
    conversationId = conv.id;
    createdConversation = true;
  }

  // A changed quantity or price is a new request. Only deduplicate the latest
  // matching card, so buyers can also change back to an earlier quantity.
  const [existingCard] = await db
    .select({ id: messagesTable.id, content: messagesTable.content, deleted: messagesTable.isDeleted })
    .from(messagesTable)
    .where(
      and(
        eq(messagesTable.conversationId, conversationId),
        eq(messagesTable.senderId, buyerId),
        sql`(
          ${messagesTable.clientMessageId} = ${cardKey}
          OR ${messagesTable.content} ILIKE ${`%${legacyMarker}%`}
          OR (
            ${messagesTable.messageType} = ${WHOLESALE_CARD_MESSAGE_TYPE}
            AND ${messagesTable.content} LIKE ${`%"productId":${productId},%`}
          )
        )`,
      ),
    )
    .orderBy(desc(messagesTable.id))
    .limit(1);

  if (existingCard && !existingCard.deleted && (!qtyProvided || existingCard.content === cardContent)) {
    res.json({
      id: conversationId,
      conversationType: "wholesale",
      productId,
      cardInserted: false,
    });
    return;
  }

  const clientMessageId = existingCard
    ? `${cardKey}-after-${existingCard.id}-qty-${clampedQty}`
    : cardKey;
  const [msg] = await db
    .insert(messagesTable)
    .values({
      conversationId,
      senderId: buyerId,
      content: cardContent,
      messageType: WHOLESALE_CARD_MESSAGE_TYPE,
      imageUrl: card.image,
      mediaUrl: card.image,
      clientMessageId,
    })
    .onConflictDoNothing()
    .returning();

  // Unique index race: another request inserted the same clientMessageId.
  if (!msg) {
    res.json({
      id: conversationId,
      conversationType: "wholesale",
      productId,
      cardInserted: false,
    });
    return;
  }

  await db
    .update(conversationsTable)
    .set({ lastMessage: preview, lastMessageAt: msg.createdAt })
    .where(eq(conversationsTable.id, conversationId));

  await db.insert(wholesaleInquiriesTable).values({
    buyerId,
    sellerId,
    productId,
    qty: clampedQty,
    message: preview,
    status: "open",
    conversationId,
  });

  const [sender] = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      avatar: usersTable.avatar,
      isAdmin: usersTable.isAdmin,
      isSuperAdmin: usersTable.isSuperAdmin,
    })
    .from(usersTable)
    .where(eq(usersTable.id, buyerId))
    .limit(1);

  const msgPayload = {
    id: msg.id,
    conversationId,
    senderId: buyerId,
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
  };
  try {
    emitNewMessage(conversationId, msgPayload);
    emitConvUpdate(conversationId, {
      lastMessage: preview,
      lastMessageAt: msg.createdAt.toISOString(),
    });
  } catch {
    /* socket optional */
  }

  res.status(createdConversation ? 201 : 200).json({
    id: conversationId,
    conversationType: "wholesale",
    productId,
    cardInserted: true,
  });
});

function shapeStoreProfileFromSettings(
  sellerId: number,
  sellerName: string,
  settings: typeof wholesaleSellerSettingsTable.$inferSelect | null | undefined,
  opts?: { verificationStatus?: "verified" | "unverified" },
) {
  if (!settings) return null;
  const now = new Date().toISOString();
  return {
    id: sellerId,
    userId: sellerId,
    businessName: settings.company || sellerName || "",
    bio: "",
    phone: null as string | null,
    website: null as string | null,
    plan: "free",
    onboardingComplete: !!(settings.company && settings.company.trim()),
    verificationStatus: opts?.verificationStatus ?? "unverified",
    hours: normalizeWholesaleHours((settings as any).hours),
    settings: {
      chatAuto: settings.chatAuto !== false,
      showStock: settings.showStock !== false,
      logoUrl: settings.logoUrl ?? null,
      coverUrl: settings.coverUrl ?? null,
    },
    createdAt: now,
    updatedAt: now,
  };
}

/* ─── Storefront (seller store) ──────────────────────────────────────────── */

router.get("/wholesale/stores/:sellerId", requireWholesaleAccess, async (req, res): Promise<void> => {
  const sellerId = Number(req.params.sellerId);
  if (!Number.isFinite(sellerId) || sellerId <= 0) {
    res.status(400).json({ error: "Invalid seller id" });
    return;
  }

  const [seller] = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      avatar: usersTable.avatar,
      country: usersTable.country,
    })
    .from(usersTable)
    .where(eq(usersTable.id, sellerId))
    .limit(1);
  if (!seller) {
    res.status(404).json({ error: "Seller not found" });
    return;
  }

  const [settingsRow] = await db
    .select()
    .from(wholesaleSellerSettingsTable)
    .where(eq(wholesaleSellerSettingsTable.sellerId, sellerId))
    .limit(1);
  const [verifiedDepot] = await db
    .select({ id: wholesaleWarehousesTable.id })
    .from(wholesaleWarehousesTable)
    .where(and(
      eq(wholesaleWarehousesTable.sellerId, sellerId),
      eq(wholesaleWarehousesTable.isActive, true),
      eq(wholesaleWarehousesTable.verificationStatus, "verified"),
    ))
    .limit(1);
  const profileRow = shapeStoreProfileFromSettings(sellerId, seller.name ?? "", settingsRow, {
    verificationStatus: verifiedDepot ? "verified" : "unverified",
  });

  const staffBrowse = canWholesaleStaffBrowseCountry(req.user);
  const isStoreOwner = Number(req.userId) === Number(sellerId);
  const resolvedCountry = resolveBuyerCountry({
    queryCountry: String(req.query.country ?? ""),
    profileCountry: req.user?.country ?? null,
    admin: staffBrowse,
  });
  const buyerCountry = resolvedCountry.country;
  const { limit, offset } = parsePagination(req.query);

  const productConds = [
    eq(wholesaleProductsTable.sellerId, sellerId),
    eq(wholesaleProductsTable.status, "active"),
  ];
  // Owner: all active listings. Staff with a selected country: same verified
  // buyer rules for that country. Staff all-countries / elevated audit stays open.
  const staffCountryPreview = staffBrowse && !resolvedCountry.allCountries;
  const buyerJoinRequired = (!staffBrowse && !isStoreOwner) || staffCountryPreview;
  if (!isStoreOwner) {
    productConds.push(eq((wholesaleProductsTable as any).reviewStatus, "approved"));
  }
  if (buyerJoinRequired) {
    if (!buyerCountry) {
      res.status(400).json({ error: "Your account country is required" });
      return;
    }
    productConds.push(...buyerVisibleWarehouseConds(buyerCountry));
  }

  const staffScope = staffBrowse && !isStoreOwner && catalogFilter("wholesale_products", catalogCountries(req.user!));
  if (staffScope) productConds.push(staffScope);
  const productWhere = and(...productConds);
  const [countRow] = buyerJoinRequired
    ? await db
        .select({ total: sql<number>`count(distinct ${wholesaleProductsTable.id})::int` })
        .from(wholesaleProductsTable)
        .innerJoin(
          wholesaleWarehousesTable,
          eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id),
        )
        .where(productWhere)
    : await db
        .select({ total: sql<number>`count(*)::int` })
        .from(wholesaleProductsTable)
        .where(productWhere);
  const total = Number(countRow?.total ?? 0);

  const baseProductSelect = db
    .select({
      product: wholesaleProductsTable,
      sellerUserId: usersTable.id,
      sellerName: usersTable.name,
      sellerAvatar: usersTable.avatar,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleProductsTable)
    .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id));

  const productRows = await (buyerJoinRequired
    ? baseProductSelect.innerJoin(
        wholesaleWarehousesTable,
        eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id),
      )
    : baseProductSelect.leftJoin(
        wholesaleWarehousesTable,
        eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id),
      )
  )
    .where(productWhere)
    .orderBy(desc(wholesaleProductsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const productIds = productRows.map((r) => r.product.id);
  const tiers = productIds.length
    ? await db.select().from(wholesalePriceTiersTable).where(inArray(wholesalePriceTiersTable.productId, productIds))
    : [];
  const tiersByProduct = new Map<number, typeof tiers>();
  for (const tier of tiers) {
    const list = tiersByProduct.get(tier.productId) ?? [];
    list.push(tier);
    tiersByProduct.set(tier.productId, list);
  }

  const showStockBySeller = await loadShowStockBySellerIds([sellerId]);
  const hideStockDefault =
    !isStoreOwner && !isWholesaleSuperAdmin(req.user) && showStockBySeller.get(sellerId) === false;

  const warehouseConds = [
    eq(wholesaleWarehousesTable.sellerId, sellerId),
    eq(wholesaleWarehousesTable.isActive, true),
  ];
  const warehouseScope = staffScope && catalogFilter("wholesale_warehouses", catalogCountries(req.user!));
  if (warehouseScope) warehouseConds.push(warehouseScope);
  if (isStoreOwner || (staffBrowse && resolvedCountry.allCountries)) {
    // Owner or staff all-countries may see pending depots on the store.
  } else {
    warehouseConds.push(eq(wholesaleWarehousesTable.verificationStatus, "verified"));
    if (buyerCountry) {
      warehouseConds.push(countryColumnMatches(wholesaleWarehousesTable.country, buyerCountry));
    }
  }

  const warehouseRows = await db
    .select()
    .from(wholesaleWarehousesTable)
    .where(and(...warehouseConds))
    .orderBy(
      sql`case when ${wholesaleWarehousesTable.verificationStatus} = 'verified' then 0 else 1 end`,
      desc(wholesaleWarehousesTable.createdAt),
    );

  const sellerCard = {
    id: seller.id,
    name: seller.name ?? "",
    avatar: seller.avatar,
    country: seller.country,
  };

  // Share published ratings only. Buyer identity, order data and private replies stay out of the store.
  const ratings = offset === 0 ? await db
    .select({ stars: wholesaleReviewsTable.overallRating, count: sql<number>`count(*)::int` })
    .from(wholesaleReviewsTable)
    .where(and(eq(wholesaleReviewsTable.sellerId, sellerId),
      eq(wholesaleReviewsTable.status, "published"),
      sql`${wholesaleReviewsTable.overallRating} between 1 and 5`))
    .groupBy(wholesaleReviewsTable.overallRating)
    .orderBy(desc(wholesaleReviewsTable.overallRating)) : undefined;

  const favorites = await favoriteIdsForViewer(req.userId, productIds);
  res.json({
    ratings,
    seller: sellerCard,
    profile: profileRow,
    warehouses: warehouseRows.map((w) => shapeWarehouse(w, sellerCard.name)),
    products: productRows.map((r) => ({
      favorited: favorites.has(r.product.id),
      ...shapeProduct(
        r.product,
        r.sellerUserId
          ? { id: r.sellerUserId, name: r.sellerName ?? "", avatar: r.sellerAvatar }
          : sellerCard,
        tiersByProduct.get(r.product.id) ?? [],
        r.warehouse,
        { hideStock: hideStockDefault },
      ),
    })),
    pagination: { limit, offset, total, hasMore: offset + productRows.length < total },
  });
});

/* ─── Admin overview ─────────────────────────────────────────────────────── */

router.get("/wholesale/admin/overview", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  if (!hasRole(req.user, "admin") || isAdminAccessSuspended(req.user)) {
    res.status(403).json({ error: "Admin only" });
    return;
  }

  const [products] = await db
    .select({
      active: sql<number>`count(*) filter (where ${wholesaleProductsTable.status} = 'active')`,
      draft: sql<number>`count(*) filter (where ${wholesaleProductsTable.status} = 'draft')`,
      total: sql<number>`count(*)`,
    })
    .from(wholesaleProductsTable).where(catalogFilter("wholesale_products", selectedCatalogCountries(req.user!, req.query.country)));

  const [warehouses] = await db
    .select({
      pending: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'pending')`,
      verified: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'verified')`,
      total: sql<number>`count(*)`,
    })
    .from(wholesaleWarehousesTable).where(catalogFilter("wholesale_warehouses", selectedCatalogCountries(req.user!, req.query.country)));

  const sellers = await db
    .selectDistinct({ sellerId: wholesaleWarehousesTable.sellerId })
    .from(wholesaleWarehousesTable).where(catalogFilter("wholesale_warehouses", selectedCatalogCountries(req.user!, req.query.country)));

  res.json({
    products: {
      active: Number(products?.active ?? 0),
      draft: Number(products?.draft ?? 0),
      total: Number(products?.total ?? 0),
    },
    warehouses: {
      pending: Number(warehouses?.pending ?? 0),
      verified: Number(warehouses?.verified ?? 0),
      total: Number(warehouses?.total ?? 0),
    },
    sellers: sellers.length,
    publicLaunch: WHOLESALE_PUBLIC_LAUNCH,
  });
});

// Separate staff catalog read. Public /wholesale/products remains approved-only.
router.get("/wholesale/admin/products", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const role = getRole(req.user);
  if ((role !== "admin" && role !== "superadmin") || isAdminAccessSuspended(req.user)) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const countries = selectedCatalogCountries(req.user!, req.query.country);
  const status = String(req.query.status ?? "").trim();
  const q = String(req.query.q ?? "").trim().slice(0, 100);
  const { limit, offset } = parsePagination(req.query);
  const where = and(
    catalogFilter("wholesale_products", countries),
    status ? eq(wholesaleProductsTable.status, status) : undefined,
    q ? or(ilike(wholesaleProductsTable.title, '%' + q + '%'), ilike(usersTable.name, '%' + q + '%')) : undefined,
  );
  const [count] = await db.select({ total: sql<number>`count(*)::int` })
    .from(wholesaleProductsTable).leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id)).where(where);
  const rows = await db.select({ product: wholesaleProductsTable, sellerName: usersTable.name, sellerAvatar: usersTable.avatar })
    .from(wholesaleProductsTable).leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id))
    .where(where).orderBy(desc(wholesaleProductsTable.createdAt), desc(wholesaleProductsTable.id))
    .limit(limit).offset(offset);
  const total = Number(count?.total ?? 0);
  res.json({ products: rows.map(r => ({
    ...shapeProduct(r.product, { id: r.product.sellerId, name: r.sellerName ?? "", avatar: r.sellerAvatar }, [], null, { hideStock: false }),
    viewerIsOwner: false,
  })), pagination: { limit, offset, total, hasMore: offset + rows.length < total } });
});

/* ─── Derived seller/admin reads (real Postgres aggregates — no mock data) ─ */

router.get("/wholesale/seller/analytics", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const [listingCounts] = await db
    .select({
      active: sql<number>`count(*) filter (where ${wholesaleProductsTable.status} = 'active')`,
      draft: sql<number>`count(*) filter (where ${wholesaleProductsTable.status} = 'draft')`,
      totalStock: sql<number>`coalesce(sum(${wholesaleProductsTable.stockQuantity}) filter (where ${wholesaleProductsTable.status} = 'active'), 0)`,
    })
    .from(wholesaleProductsTable)
    .where(eq(wholesaleProductsTable.sellerId, userId));
  const [whCounts] = await db
    .select({
      total: sql<number>`count(*)`,
      verified: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'verified')`,
      pending: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'pending')`,
    })
    .from(wholesaleWarehousesTable)
    .where(and(eq(wholesaleWarehousesTable.sellerId, userId), eq(wholesaleWarehousesTable.isActive, true)));
  const [inqCounts] = await db
    .select({
      open: sql<number>`count(*) filter (where ${wholesaleInquiriesTable.status} = 'open')`,
      quoted: sql<number>`count(*) filter (where ${wholesaleInquiriesTable.status} = 'quoted')`,
      closed: sql<number>`count(*) filter (where ${wholesaleInquiriesTable.status} = 'closed')`,
      total: sql<number>`count(*)`,
    })
    .from(wholesaleInquiriesTable)
    .where(eq(wholesaleInquiriesTable.sellerId, userId));
  const verified = Number(whCounts?.verified ?? 0);
  const featuredIds = await wholesaleFeaturedProductIds();
  const sellerFeatured = featuredIds.size
    ? await db
        .select({ id: wholesaleProductsTable.id })
        .from(wholesaleProductsTable)
        .where(and(
          eq(wholesaleProductsTable.sellerId, userId),
          inArray(wholesaleProductsTable.id, [...featuredIds]),
        ))
    : [];
  res.json({
    products: {
      active: Number(listingCounts?.active ?? 0),
      draft: Number(listingCounts?.draft ?? 0),
      featured: sellerFeatured.length,
      totalStock: Number(listingCounts?.totalStock ?? 0),
    },
    inquiries: {
      open: Number(inqCounts?.open ?? 0),
      quoted: Number(inqCounts?.quoted ?? 0),
      closed: Number(inqCounts?.closed ?? 0),
      total: Number(inqCounts?.total ?? 0),
    },
    warehouses: {
      total: Number(whCounts?.total ?? 0),
      verified,
      pending: Number(whCounts?.pending ?? 0),
    },
    plan: "free",
    verificationStatus: verified > 0 ? "verified" : "unverified",
  });
});

router.get("/wholesale/seller/customers", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const rows = await db
    .select({
      buyerId: wholesaleInquiriesTable.buyerId,
      buyerName: usersTable.name,
      inquiries: sql<number>`count(*)::int`,
    })
    .from(wholesaleInquiriesTable)
    .leftJoin(usersTable, eq(wholesaleInquiriesTable.buyerId, usersTable.id))
    .where(eq(wholesaleInquiriesTable.sellerId, userId))
    .groupBy(wholesaleInquiriesTable.buyerId, usersTable.name)
    .orderBy(desc(sql`count(*)`))
    .limit(100);
  res.json({
    customers: rows.map((r) => ({
      buyerId: r.buyerId,
      buyerName: r.buyerName ?? null,
      inquiries: Number(r.inquiries ?? 0),
    })),
  });
});

router.get("/wholesale/seller/earnings", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const orders = wholesaleOrdersTable;
  // Paid order value before fees, not a bank settlement or a Stripe balance.
  const paid = and(
    eq(orders.sellerId, userId),
    sql`${wholesaleOrdersTable.paidAt} IS NOT NULL`,
    sql`${orders.status} NOT IN ('cancelled', 'refunded')`,
  );
  // Keep both reads on the same snapshot. Only the detail list is bounded.
  const { totals, paidOrders } = await db.transaction(async tx => {
    const groups = await tx.select({
      currency: orders.currency,
      totalMinor: sql<string>`sum(${orders.totalMinor})`,
      orderCount: sql<string>`count(*)`,
    }).from(orders).where(paid).groupBy(orders.currency)
      .orderBy(desc(sql`max(${orders.paidAt})`), orders.currency);
    const paidOrders = await tx.select().from(orders).where(paid)
      .orderBy(desc(orders.paidAt), desc(orders.id)).limit(200);
    const totals = groups.map(group => ({
      currency: group.currency,
      total: Number(group.totalMinor) / 100,
      totalMinor: Number(group.totalMinor),
      orderCount: Number(group.orderCount),
    }));
    return { totals, paidOrders };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });

  const settlement = await getWholesaleSellerSettlementStatus(userId);
  res.json({
    estimatedTotal: totals[0]?.total ?? 0,
    currency: totals[0]?.currency ?? "USD",
    totals,
    closedDeals: totals.reduce((sum, group) => sum + group.orderCount, 0),
    deals: paidOrders.map((o) => ({
      id: o.id,
      publicRef: o.publicRef,
      status: o.status,
      total: o.totalMinor / 100,
      totalMinor: o.totalMinor,
      currency: o.currency,
      fulfillmentMode: o.fulfillmentMode,
      paidAt: o.paidAt ? o.paidAt.toISOString() : null,
      createdAt: o.createdAt.toISOString(),
    })),
    payoutsClaimed: settlement.payoutsClaimed,
    connectReady: settlement.connectReady,
    note: settlement.note,
  });
});

function adminListPage(value: unknown) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 && page <= 1_000_000 ? page : 1;
}

router.get("/wholesale/admin/categories", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  if (!req.user?.isSuperAdmin && !req.user?.isAdmin) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const page = adminListPage(req.query.page);
  const pageSize = 50;
  const rows = await db
    .select({
      category: wholesaleProductsTable.category,
      count: sql<number>`count(*)::int`,
    })
    .from(wholesaleProductsTable)
    .where(and(catalogFilter("wholesale_products", catalogCountries(req.user!)), eq(wholesaleProductsTable.status, "active")))
    .groupBy(wholesaleProductsTable.category)
    .orderBy(desc(sql`count(*)`), wholesaleProductsTable.category)
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  res.json({
    page, pageSize, hasMore: rows.length > pageSize,
    categories: rows.slice(0, pageSize).map((r) => ({
      category: r.category || "Uncategorized",
      count: Number(r.count ?? 0),
      active: Number(r.count ?? 0),
    })),
  });
});

router.get("/wholesale/admin/countries", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  if (!req.user?.isSuperAdmin && !req.user?.isAdmin) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const rows = await db
    .select({
      country: wholesaleWarehousesTable.country,
      warehouses: sql<number>`count(*)::int`,
      verified: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'verified')::int`,
    })
    .from(wholesaleWarehousesTable)
    .where(and(catalogFilter("wholesale_warehouses", catalogCountries(req.user!)), eq(wholesaleWarehousesTable.isActive, true)))
    .groupBy(wholesaleWarehousesTable.country)
    .orderBy(desc(sql`count(*)`));
  const productRows = await db
    .select({
      country: wholesaleProductsTable.country,
      products: sql<number>`count(*)::int`,
    })
    .from(wholesaleProductsTable)
    .where(and(catalogFilter("wholesale_products", catalogCountries(req.user!)),
      eq(wholesaleProductsTable.status, "active"),
      eq((wholesaleProductsTable as any).reviewStatus, "approved"),
    ))
    .groupBy(wholesaleProductsTable.country);
  const totals = new Map<string, { country: string | null; products: number; warehouses: number; verified: number }>();
  for (const row of rows) {
    const country = canonicalizeMarketplaceCountry(row.country);
    const key = country?.toLowerCase() ?? "";
    const group = totals.get(key) ?? { country, products: 0, warehouses: 0, verified: 0 };
    group.warehouses += Number(row.warehouses);
    group.verified += Number(row.verified);
    totals.set(key, group);
  }
  for (const row of productRows) {
    const group = totals.get(canonicalizeMarketplaceCountry(row.country)?.toLowerCase() ?? "");
    if (group) group.products += Number(row.products);
  }
  res.json({ countries: [...totals.values()].sort((a,b) => b.warehouses - a.warehouses) });
});

router.get("/wholesale/admin/sellers", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  if (!hasRole(req.user, "admin") || isAdminAccessSuspended(req.user)) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const page = adminListPage(req.query.page);
  const pageSize = 100;
  const rows = await db
    .select({
      sellerId: wholesaleWarehousesTable.sellerId,
      sellerName: usersTable.name,
      sellerAvatar: usersTable.avatar,
      warehouses: sql<number>`count(*)::int`,
      verified: sql<number>`count(*) filter (where ${wholesaleWarehousesTable.verificationStatus} = 'verified')::int`,
    })
    .from(wholesaleWarehousesTable)
    .leftJoin(usersTable, eq(wholesaleWarehousesTable.sellerId, usersTable.id))
    .where(catalogFilter("wholesale_warehouses", selectedCatalogCountries(req.user!, req.query.country)))
    .groupBy(wholesaleWarehousesTable.sellerId, usersTable.name, usersTable.avatar)
    .orderBy(desc(sql`count(*)`), wholesaleWarehousesTable.sellerId)
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  res.json({
    page, pageSize, hasMore: rows.length > pageSize,
    sellers: rows.slice(0, pageSize).map((r) => ({
      sellerId: r.sellerId,
      sellerName: r.sellerName ?? null,
      sellerAvatar: r.sellerAvatar ?? null,
      warehouses: Number(r.warehouses ?? 0),
      verified: Number(r.verified ?? 0),
      plan: "free",
      verificationStatus: Number(r.verified ?? 0) > 0 ? "verified" : "unverified",
      onboardingComplete: Number(r.warehouses ?? 0) > 0,
    })),
  });
});

router.get("/wholesale/admin/chats", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  if (!hasRole(req.user, "admin") || isAdminAccessSuspended(req.user)) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const page = adminListPage(req.query.page);
  const pageSize = 50;
  const rows = await db
    .select({
      id: conversationsTable.id,
      buyerId: conversationsTable.buyerId,
      sellerId: conversationsTable.sellerId,
      lastMessage: conversationsTable.lastMessage,
      lastMessageAt: conversationsTable.lastMessageAt,
      conversationType: conversationsTable.conversationType,
    })
    .from(conversationsTable)
    .where(and(eq(conversationsTable.conversationType, "wholesale"), wholesaleRecordFilter("chat", selectedCatalogCountries(req.user!, req.query.country))))
    .orderBy(desc(conversationsTable.lastMessageAt), desc(conversationsTable.id))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);
  res.json({
    page, pageSize, hasMore: rows.length > pageSize,
    conversations: rows.slice(0, pageSize).map((r) => ({
      id: r.id,
      buyerId: r.buyerId,
      sellerId: r.sellerId,
      lastMessage: r.lastMessage ?? null,
      lastMessageAt: r.lastMessageAt ? r.lastMessageAt.toISOString() : null,
      conversationType: r.conversationType ?? "wholesale",
    })),
  });
});

router.get("/wholesale/admin/flags", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  if (!hasRole(req.user, "admin") || isAdminAccessSuspended(req.user)) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const page = Math.max(1, Math.min(1000000, parseInt(String(req.query.page), 10) || 1));
  // Older clients do not pass a page and expect up to 200 results.
  const limit = req.query.page == null ? 200 : 25;
  const p = wholesaleProductsTable;
  const rows = await db
    .select({ id: p.id, title: p.title, images: p.images, warehouseId: p.warehouseId, status: p.status })
    .from(p)
    .where(and(
      catalogFilter("wholesale_products", selectedCatalogCountries(req.user!, req.query.country)),
      eq(p.status, "active"),
      or(sql`cardinality(${p.images}) = 0`, sql`${p.warehouseId} IS NULL`),
    ))
    .orderBy(desc(p.id))
    .offset((page - 1) * limit)
    .limit(limit + 1);
  res.json({ products: rows.slice(0, limit), page, hasMore: rows.length > limit });
});

router.get("/wholesale/admin/reports", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  if (!hasRole(req.user, "admin") || isAdminAccessSuspended(req.user)) {
    res.status(403).json({ error: "Admin only" });
    return;
  }

  const page = Math.max(1, Math.min(1000000, parseInt(String(req.query.page), 10) || 1));
  const pageSize = 100;
  const disputes = await db
    .select()
    .from(wholesaleDisputesTable).where(wholesaleRecordFilter("dispute", selectedCatalogCountries(req.user!, req.query.country)))
    .orderBy(desc(wholesaleDisputesTable.createdAt), desc(wholesaleDisputesTable.id))
    .limit(pageSize).offset((page - 1) * pageSize);

  const [disputeCounts] = await db
    .select({
      open: sql<number>`count(*) filter (where ${wholesaleDisputesTable.status} = 'open')::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(wholesaleDisputesTable).where(wholesaleRecordFilter("dispute", selectedCatalogCountries(req.user!, req.query.country)));

  const reports = await db
    .select()
    .from(wholesaleReportsTable).where(wholesaleRecordFilter("report", selectedCatalogCountries(req.user!, req.query.country)))
    .orderBy(desc(wholesaleReportsTable.createdAt), desc(wholesaleReportsTable.id))
    .limit(pageSize).offset((page - 1) * pageSize);

  const [reportCounts] = await db
    .select({
      open: sql<number>`count(*) filter (where ${wholesaleReportsTable.status} = 'open')::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(wholesaleReportsTable).where(wholesaleRecordFilter("report", selectedCatalogCountries(req.user!, req.query.country)));

  res.json({
    page,
    pageSize,
    overview: {
      openDisputes: Number(disputeCounts?.open ?? 0),
      totalDisputes: Number(disputeCounts?.total ?? 0),
      openReports: Number(reportCounts?.open ?? 0),
      totalReports: Number(reportCounts?.total ?? 0),
    },
    disputes: disputes.map((d) => ({
      id: d.id,
      orderId: d.orderId,
      raisedBy: d.raisedBy,
      reason: d.reason,
      status: d.status,
      resolutionNote: d.resolutionNote,
      createdAt: d.createdAt.toISOString(),
    })),
    reports: reports.map((r) => ({
      id: r.id,
      reporterId: r.reporterId,
      sellerId: r.sellerId,
      productId: r.productId,
      reviewId: r.reviewId,
      orderId: r.orderId,
      reason: r.reason,
      details: r.details,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
    note: !Number(reportCounts?.total) && !Number(disputeCounts?.total)
      ? "No open wholesale disputes or reports yet."
      : undefined,
  });
});

const WHOLESALE_TEAM_INVITE = "wholesale_team_invite";

const WHOLESALE_FEATURED = "wholesale_featured";

async function wholesaleFeaturedProductIds(): Promise<Set<number>> {
  const rows = await db
    .select({ referenceId: notificationsTable.referenceId })
    .from(notificationsTable)
    .where(eq(notificationsTable.type, WHOLESALE_FEATURED));
  return new Set(rows.map((row) => row.referenceId).filter((id): id is number => !!id && id > 0));
}

async function setWholesaleProductFeatured(productId: number, sellerId: number, actorId: number, featured: boolean) {
  if (featured) {
    const [existing] = await db
      .select({ id: notificationsTable.id })
      .from(notificationsTable)
      .where(and(
        eq(notificationsTable.type, WHOLESALE_FEATURED),
        eq(notificationsTable.referenceId, productId),
        eq(notificationsTable.userId, sellerId),
      ))
      .limit(1);
    if (!existing) {
      await db.insert(notificationsTable).values({
        userId: sellerId,
        actorId,
        type: WHOLESALE_FEATURED,
        referenceId: productId,
        message: "featured",
        isRead: true,
      });
    }
    return;
  }
  await db.delete(notificationsTable).where(and(
    eq(notificationsTable.type, WHOLESALE_FEATURED),
    eq(notificationsTable.referenceId, productId),
    eq(notificationsTable.userId, sellerId),
  ));
}

router.get("/wholesale/compare", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const rows = await db
    .select({
      product: wholesaleProductsTable,
      warehouse: wholesaleWarehousesTable,
      sellerName: usersTable.name,
    })
    .from(wholesaleCompareTable)
    .innerJoin(wholesaleProductsTable, eq(wholesaleCompareTable.productId, wholesaleProductsTable.id))
    .leftJoin(wholesaleWarehousesTable, eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id))
    .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id))
    .where(eq(wholesaleCompareTable.userId, req.userId!))
    .orderBy(desc(wholesaleCompareTable.createdAt))
    .limit(4);
  const products = rows
    .filter((row) => row.product.status === "active")
    .map((row) => shapeProduct(row.product, { id: row.product.sellerId, name: row.sellerName ?? "", avatar: null }, [], row.warehouse));
  res.json({ products, productIds: products.map((p) => p.id) });
});
router.post("/wholesale/compare", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const productId = Number(req.body?.productId);
  if (!Number.isFinite(productId) || productId <= 0) {
    res.status(400).json({ error: "Invalid product id" });
    return;
  }
  const [product] = await db
    .select({ id: wholesaleProductsTable.id })
    .from(wholesaleProductsTable)
    .where(eq(wholesaleProductsTable.id, productId))
    .limit(1);
  if (!product) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  const existing = await db
    .select({ id: wholesaleCompareTable.id })
    .from(wholesaleCompareTable)
    .where(eq(wholesaleCompareTable.userId, req.userId!));
  if (existing.length >= 4) {
    res.status(400).json({ error: "Compare list is limited to 4 products" });
    return;
  }
  await db
    .insert(wholesaleCompareTable)
    .values({ userId: req.userId!, productId })
    .onConflictDoNothing();
  res.json({ ok: true, productId });
});
router.delete("/wholesale/compare/:productId", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const productId = Number(req.params.productId);
  if (!Number.isFinite(productId) || productId <= 0) {
    res.status(400).json({ error: "Invalid product id" });
    return;
  }
  await db
    .delete(wholesaleCompareTable)
    .where(and(
      eq(wholesaleCompareTable.userId, req.userId!),
      eq(wholesaleCompareTable.productId, productId),
    ));
  res.json({ ok: true });
});

router.get("/wholesale/blocks", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const rows = await db
    .select({
      id: userBlocksTable.id,
      blockedId: userBlocksTable.blockedId,
      createdAt: userBlocksTable.createdAt,
      blockedName: usersTable.name,
      blockedAvatar: usersTable.avatar,
    })
    .from(userBlocksTable)
    .innerJoin(usersTable, eq(usersTable.id, userBlocksTable.blockedId))
    .where(eq(userBlocksTable.blockerId, req.userId!))
    .orderBy(desc(userBlocksTable.createdAt));
  res.json({
    blocks: rows.map((row) => ({
      id: row.id,
      blockedId: row.blockedId,
      reason: "",
      createdAt: row.createdAt.toISOString(),
      blockedName: row.blockedName ?? null,
      blockedAvatar: row.blockedAvatar ?? null,
    })),
  });
});
router.delete("/wholesale/blocks/:blockedId", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const blockedId = Number(req.params.blockedId);
  if (!Number.isFinite(blockedId) || blockedId <= 0) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }
  await db
    .delete(userBlocksTable)
    .where(and(eq(userBlocksTable.blockerId, req.userId!), eq(userBlocksTable.blockedId, blockedId)));
  res.json({ ok: true });
});

router.get("/wholesale/disputes", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const rows = await db
    .select({
      dispute: wholesaleDisputesTable,
      buyerId: wholesaleOrdersTable.buyerId,
      sellerId: wholesaleOrdersTable.sellerId,
    })
    .from(wholesaleDisputesTable)
    .innerJoin(wholesaleOrdersTable, eq(wholesaleOrdersTable.id, wholesaleDisputesTable.orderId))
    .where(or(
      eq(wholesaleDisputesTable.raisedBy, userId),
      eq(wholesaleOrdersTable.buyerId, userId),
      eq(wholesaleOrdersTable.sellerId, userId),
    ))
    .orderBy(desc(wholesaleDisputesTable.createdAt))
    .limit(100);
  res.json({
    disputes: rows.map((row) => ({
      id: row.dispute.id,
      openerId: row.dispute.raisedBy,
      againstId: row.dispute.raisedBy === row.buyerId ? row.sellerId : row.buyerId,
      productId: null,
      inquiryId: null,
      orderId: row.dispute.orderId,
      reason: row.dispute.reason,
      status: row.dispute.status,
      createdAt: row.dispute.createdAt.toISOString(),
    })),
  });
});

router.post("/wholesale/disputes", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const reason = String(req.body?.reason || "").trim().slice(0, 2000);
  if (!reason) {
    res.status(400).json({ error: "Reason required" });
    return;
  }
  const requestedOrderId = Number(req.body?.orderId);
  const againstId = Number(req.body?.againstId);
  let order = null as typeof wholesaleOrdersTable.$inferSelect | null;
  if (Number.isFinite(requestedOrderId) && requestedOrderId > 0) {
    const [found] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, requestedOrderId)).limit(1);
    order = found ?? null;
  } else if (Number.isFinite(againstId) && againstId > 0) {
    const [found] = await db
      .select()
      .from(wholesaleOrdersTable)
      .where(or(
        and(eq(wholesaleOrdersTable.buyerId, userId), eq(wholesaleOrdersTable.sellerId, againstId)),
        and(eq(wholesaleOrdersTable.sellerId, userId), eq(wholesaleOrdersTable.buyerId, againstId)),
      ))
      .orderBy(desc(wholesaleOrdersTable.createdAt))
      .limit(1);
    order = found ?? null;
  }
  if (!order) {
    res.status(400).json({ error: "A wholesale order is required to open a dispute" });
    return;
  }
  if (order.buyerId !== userId && order.sellerId !== userId) {
    res.status(403).json({ error: "Not allowed" });
    return;
  }
  const result = await transitionWholesaleOrder(order, userId, { status: "disputed" }, reason);
  if (!result) {
    res.status(409).json({ error: "This order cannot be disputed" });
    return;
  }
  res.status(201).json({ dispute: result.dispute });
});

router.get("/wholesale/notifications", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 30) || 30));
  const [inquiries, quotations, orders, stored] = await Promise.all([
    db
      .select()
      .from(wholesaleInquiriesTable)
      .where(or(eq(wholesaleInquiriesTable.buyerId, userId), eq(wholesaleInquiriesTable.sellerId, userId)))
      .orderBy(desc(wholesaleInquiriesTable.updatedAt))
      .limit(limit),
    db
      .select()
      .from(wholesaleQuotationsTable)
      .where(or(eq(wholesaleQuotationsTable.buyerId, userId), eq(wholesaleQuotationsTable.sellerId, userId)))
      .orderBy(desc(wholesaleQuotationsTable.updatedAt))
      .limit(limit),
    db
      .select()
      .from(wholesaleOrdersTable)
      .where(or(eq(wholesaleOrdersTable.buyerId, userId), eq(wholesaleOrdersTable.sellerId, userId)))
      .orderBy(desc(wholesaleOrdersTable.updatedAt))
      .limit(limit),
    db
      .select()
      .from(notificationsTable)
      .where(and(
      eq(notificationsTable.userId, userId),
      sql`${notificationsTable.type} LIKE 'wholesale%'`,
      sql`${notificationsTable.type} <> 'wholesale_featured'`,
    ))
      .orderBy(desc(notificationsTable.createdAt))
      .limit(limit),
  ]);

  const notifications = [
    ...stored.map((row) => ({
      id: row.id,
      title: row.type === WHOLESALE_TEAM_INVITE ? "Team invite" : "Wholesale update",
      body: row.message || row.type,
      kind: row.type,
      href:
        row.type === "wholesale_dispute"
          ? "/wholesale/disputes"
          : row.type === WHOLESALE_TEAM_INVITE
            ? `/wholesale/notifications?invite=${row.id}`
            : "/wholesale/notifications",
      inviteId: row.type === WHOLESALE_TEAM_INVITE ? row.id : undefined,
      readAt: row.isRead ? row.createdAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    })),
    ...inquiries.map((row) => ({
      id: 1_000_000 + row.id,
      title: row.sellerId === userId ? "New wholesale inquiry" : "Inquiry update",
      body: row.message || `Inquiry #${row.id} is ${row.status}`,
      kind: "inquiry",
      href: `/wholesale/inquiries/${row.id}`,
      readAt: null,
      createdAt: row.updatedAt.toISOString(),
    })),
    ...quotations.map((row) => ({
      id: 2_000_000 + row.id,
      title: `Quotation ${row.publicRef}`,
      body: `Status: ${row.status}`,
      kind: "quotation",
      href: `/wholesale/quotes/${row.id}`,
      readAt: null,
      createdAt: row.updatedAt.toISOString(),
    })),
    ...orders.map((row) => ({
      id: 3_000_000 + row.id,
      title: `Order ${row.publicRef}`,
      body: `Status: ${row.status}`,
      kind: "order",
      href: `/wholesale/orders/${row.id}`,
      readAt: null,
      createdAt: row.updatedAt.toISOString(),
    })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);

  res.json({
    notifications,
    pagination: { limit, offset: 0, total: notifications.length, hasMore: false },
  });
});

router.post("/wholesale/notifications/read", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map((id: unknown) => Number(id)).filter((id: number) => Number.isFinite(id) && id > 0 && id < 1_000_000)
    : [];
  const conds = [
    eq(notificationsTable.userId, req.userId!),
    sql`${notificationsTable.type} LIKE 'wholesale%'`,
    sql`${notificationsTable.type} <> ${WHOLESALE_TEAM_INVITE}`,
  ];
  if (ids.length) conds.push(inArray(notificationsTable.id, ids));
  await db.update(notificationsTable).set({ isRead: true }).where(and(...conds));
  res.json({ ok: true });
});

router.get("/wholesale/seller/team", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const rows = await db
    .select({
      id: wholesaleTeamMembersTable.id,
      role: wholesaleTeamMembersTable.role,
      status: wholesaleTeamMembersTable.status,
      memberUserId: wholesaleTeamMembersTable.memberUserId,
      createdAt: wholesaleTeamMembersTable.createdAt,
      email: usersTable.email,
    })
    .from(wholesaleTeamMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, wholesaleTeamMembersTable.memberUserId))
    .where(eq(wholesaleTeamMembersTable.sellerId, req.userId!))
    .orderBy(desc(wholesaleTeamMembersTable.createdAt));
  res.json({
    members: rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role || "staff",
      status: row.status === "active" ? "active" : "pending",
      memberUserId: row.memberUserId,
      createdAt: row.createdAt.toISOString(),
    })),
  });
});

router.get("/wholesale/seller/team/invites", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const rows = await db
    .select({
      id: wholesaleTeamMembersTable.id,
      sellerId: wholesaleTeamMembersTable.sellerId,
      role: wholesaleTeamMembersTable.role,
      status: wholesaleTeamMembersTable.status,
      inviteNotificationId: wholesaleTeamMembersTable.inviteNotificationId,
      createdAt: wholesaleTeamMembersTable.createdAt,
      sellerName: usersTable.name,
    })
    .from(wholesaleTeamMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, wholesaleTeamMembersTable.sellerId))
    .where(and(
      eq(wholesaleTeamMembersTable.memberUserId, req.userId!),
      eq(wholesaleTeamMembersTable.status, "pending"),
    ))
    .orderBy(desc(wholesaleTeamMembersTable.createdAt));
  res.json({
    invites: rows.map((row) => ({
      id: row.id,
      sellerId: row.sellerId,
      sellerName: row.sellerName,
      role: row.role,
      status: row.status,
      inviteId: row.inviteNotificationId,
      createdAt: row.createdAt.toISOString(),
    })),
  });
});

router.post("/wholesale/seller/team", requireWholesaleAuthAccess, wholesaleWriteLimiter, async (req, res): Promise<void> => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const role = String(req.body?.role || "staff").trim().slice(0, 40) || "staff";
  if (!email.includes("@")) {
    res.status(400).json({ error: "Enter a valid email" });
    return;
  }
  // Only verified depot sellers (or staff) may invite team members.
  const isStaff = canAccessWholesaleStaff(req.user);
  if (!isStaff) {
    const [verified] = await db
      .select({ id: wholesaleWarehousesTable.id })
      .from(wholesaleWarehousesTable)
      .where(and(
        eq(wholesaleWarehousesTable.sellerId, req.userId!),
        eq(wholesaleWarehousesTable.isActive, true),
        eq(wholesaleWarehousesTable.verificationStatus, "verified"),
      ))
      .limit(1);
    if (!verified) {
      res.status(403).json({ error: "Verify a depot before inviting team members" });
      return;
    }
  }
  const [member] = await db
    .select({ id: usersTable.id, email: usersTable.email })
    .from(usersTable)
    .where(sql`lower(${usersTable.email}) = ${email}`)
    .limit(1);
  if (!member) {
    res.status(404).json({ error: "No Flexa account uses that email" });
    return;
  }
  if (member.id === req.userId) {
    res.status(400).json({ error: "You cannot invite your own account" });
    return;
  }
  const [existing] = await db
    .select({ id: notificationsTable.id })
    .from(notificationsTable)
    .where(and(
      eq(notificationsTable.actorId, req.userId!),
      eq(notificationsTable.userId, member.id),
      eq(notificationsTable.type, WHOLESALE_TEAM_INVITE),
    ))
    .limit(1);
  let inviteId = existing?.id ?? null;
  if (!existing) {
    const [createdInvite] = await db.insert(notificationsTable).values({
      userId: member.id,
      actorId: req.userId!,
      type: WHOLESALE_TEAM_INVITE,
      message: `${member.email}|${role}`,
      isRead: false,
    }).returning({ id: notificationsTable.id });
    inviteId = createdInvite?.id ?? null;
  }
  await db
    .insert(wholesaleTeamMembersTable)
    .values({
      sellerId: req.userId!,
      memberUserId: member.id,
      role,
      status: "pending",
      inviteNotificationId: inviteId,
    })
    .onConflictDoNothing();
  res.status(201).json({ ok: true, status: "pending" });
});

/** Invitee accepts a pending wholesale team invite — grants managed catalog access. */
router.post("/wholesale/seller/team/accept", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const inviteId = Number(req.body?.inviteId);
  const membershipId = Number(req.body?.membershipId);
  const conds = [
    eq(wholesaleTeamMembersTable.memberUserId, req.userId!),
    eq(wholesaleTeamMembersTable.status, "pending"),
  ];
  if (Number.isFinite(membershipId) && membershipId > 0) {
    conds.push(eq(wholesaleTeamMembersTable.id, membershipId));
  } else if (Number.isFinite(inviteId) && inviteId > 0) {
    conds.push(eq(wholesaleTeamMembersTable.inviteNotificationId, inviteId));
  }
  const [membership] = await db
    .select()
    .from(wholesaleTeamMembersTable)
    .where(and(...conds))
    .orderBy(desc(wholesaleTeamMembersTable.createdAt))
    .limit(1);
  if (!membership) {
    res.status(404).json({ error: "No pending team invite" });
    return;
  }
  await db
    .update(wholesaleTeamMembersTable)
    .set({ status: "active", acceptedAt: new Date() })
    .where(eq(wholesaleTeamMembersTable.id, membership.id));
  if (membership.inviteNotificationId) {
    await db
      .update(notificationsTable)
      .set({ isRead: true })
      .where(eq(notificationsTable.id, membership.inviteNotificationId));
  }
  res.json({ ok: true, sellerId: membership.sellerId, status: "active" });
});

router.delete("/wholesale/seller/team/:id", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid member id" });
    return;
  }
  const [membership] = await db
    .select()
    .from(wholesaleTeamMembersTable)
    .where(and(
      eq(wholesaleTeamMembersTable.id, id),
      eq(wholesaleTeamMembersTable.sellerId, req.userId!),
    ))
    .limit(1);
  if (membership) {
    await db.delete(wholesaleTeamMembersTable).where(eq(wholesaleTeamMembersTable.id, membership.id));
    if (membership.inviteNotificationId) {
      await db.delete(notificationsTable).where(eq(notificationsTable.id, membership.inviteNotificationId));
    }
  }
  res.json({ ok: true });
});

router.get("/wholesale/seller/media", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const products = await db
    .select({
      id: wholesaleProductsTable.id,
      title: wholesaleProductsTable.title,
      images: wholesaleProductsTable.images,
      videos: wholesaleProductsTable.videos,
      status: wholesaleProductsTable.status,
    })
    .from(wholesaleProductsTable)
    .where(eq(wholesaleProductsTable.sellerId, userId))
    .orderBy(desc(wholesaleProductsTable.updatedAt))
    .limit(40);
  const photos = products.flatMap((p) =>
    (p.images ?? []).map((url) => ({ productId: p.id, title: p.title, url, status: p.status })),
  );
  const videos = products.flatMap((p) =>
    (p.videos ?? []).map((url) => ({ productId: p.id, title: p.title, url, status: p.status })),
  );
  res.json({ photos, videos, media: photos });
});

router.get("/wholesale/seller/documents", requireWholesaleAuthAccess, async (req, res): Promise<void> => {
  const [profile] = await db
    .select({
      id: sellerIdentityProfilesTable.id,
      identityStatus: sellerIdentityProfilesTable.identityStatus,
      businessStatus: sellerIdentityProfilesTable.businessStatus,
      idDocumentType: sellerIdentityProfilesTable.idDocumentType,
      updatedAt: sellerIdentityProfilesTable.updatedAt,
    })
    .from(sellerIdentityProfilesTable)
    .where(eq(sellerIdentityProfilesTable.userId, req.userId!))
    .limit(1);
  res.json({
    documents: profile
      ? [{
          id: profile.id,
          kind: "identity",
          status: profile.identityStatus,
          businessStatus: profile.businessStatus,
          idDocumentType: profile.idDocumentType,
          updatedAt: profile.updatedAt.toISOString(),
        }]
      : [],
    verificationHref: "/wholesale/verification",
  });
});
router.post("/wholesale/seller/documents", requireWholesaleAuthAccess, async (_req, res) => {
  res.status(409).json({
    error: "Upload identity documents on /wholesale/verification.",
    verificationHref: "/wholesale/verification",
  });
});
router.delete("/wholesale/seller/documents/:id", requireWholesaleAuthAccess, async (_req, res) => {
  res.status(409).json({
    error: "Manage identity documents on /wholesale/verification.",
    verificationHref: "/wholesale/verification",
  });
});

export default router;
