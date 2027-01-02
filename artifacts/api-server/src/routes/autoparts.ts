import { tryReleaseModulePayout, modulePayoutsEnabled } from "../lib/moduleSellerSettlement";
import { moduleCommissionMinor } from "../lib/moduleCommission";
import { freeSellerLaunch, sellerSubscriptionsEnabled } from "../lib/sellerPlans";
import { garageFields } from "../lib/autopartsGarage";
import { autoCatalogFilter, matchesCatalogCountry, catalogCountries, selectedCatalogCountries, catalogFilter } from "../lib/catalogScope";
/**
 * Flexa Auto Parts API — stores, listings, garage, part requests, admin review.
 * Never invents stores/products for public lists; categories only are seeded.
 */
import { safeNotify } from "../lib/safeNotify";
import { Router } from "express";
import { limitModuleWrites } from "../lib/moduleWriteRateLimit";
import { logAdminAction } from "../lib/auditLogger";
import { validateMarketplaceCategoryForm, isOfficialMarketplaceCategory } from "../lib/marketplaceFormSchemas";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import {
  db,
  autopartsCategoriesTable,
  autopartsStoresTable,
  autopartsStoreDocumentsTable,
  autopartsCatalogProductsTable,
  autopartsCatalogIdentifiersTable,
  autopartsListingsTable,
  autopartsFitmentTable,
  autopartsGarageVehiclesTable,
  autopartsPartRequestsTable,
  autopartsPartOffersTable,
  autopartsAdminAuditLogsTable,
  autopartsOrdersTable,
  autopartsFavoritesTable,
  autopartsReviewsTable,
  autopartsReportsTable,
  deliveriesTable,
  conversationsTable,
  messagesTable,
  usersTable,
} from "@workspace/db";
import {
  createAutopartsPaymentIntent,
  ensureAutopartsLivrezonDelivery,
  reconcileAutopartsOrderPayment,
  resolveAutopartsFulfillmentMode,
  reservedAutopartsUnits,
  cancelReplacedAutopartsIntent,
} from "../lib/autopartsStripe";
import { optionalAuth, requireAuth, requireNotRestricted, requireSuperAdmin, hasRole } from "../middlewares/auth";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import {
  canonicalizeMarketplaceCountry,
  marketplaceCountrySqlCondition,
} from "../lib/marketplaceCountryEligibility";
import { requireSellerModule } from "../middlewares/sellerModules";
import {
  AUTOPARTS_PUBLIC_LAUNCH,
  AUTOPARTS_PUBLIC_STORE_STATUSES,
  AUTOPARTS_STORE_STATUSES,
  canAccessAutoparts,
  canAccessAutopartsStaff,
  canTransitionAutopartsStore,
  canTransitionAutopartsListing,
} from "../lib/autopartsAccess";
import {
  AUTOPARTS_SUBSCRIPTION,
  sanitizeBusinessType,
  sanitizePartsConditions,
  sanitizeSpecialtySlugs,
  sanitizeVehicleBrands,
  sanitizeVehicleTypes,
} from "../lib/autopartsSellerProfile";
import {
  allowedAutopartsCurrencies,
  assertStoreOwner,
  canPublishListing,
  currencyForAutopartsCountry,
  ensureAutopartsCategories,
  fromMinorUnits,
  getOwnedStore,
  isValidCondition,
  isValidIdentifierType,
  normalizeIdentifier,
  sanitizeAutopartsMediaList,
  sanitizeAutopartsMediaUrl,
  sanitizeAutopartsPrivateKeys,
  slugify,
  stripPrivateStoreFields,
  toMinorUnits,
} from "../lib/autoparts";
import { resolveBuyerCountry } from "../lib/wholesaleCountry";
import {
  AUTOPARTS_CARD_MESSAGE_TYPE,
  AUTOPARTS_SOURCE_LABEL_EN,
  autopartsCardClientMessageId,
  autopartsCardPreview,
  buildAutopartsCardPayload,
  serializeAutopartsCard,
} from "../lib/autopartsChatCard";
import { emitConvUpdate, emitNewMessage } from "../lib/socketServer";
import { publicDisplayName } from "../lib/publicDisplayName";
import {
  decodeVin,
  fetchVehicleMakes,
  fetchVehicleModels,
  fetchVehicleTrims,
  getVehicleYears,
  normalizeVin,
} from "../lib/nhtsaVpic";
import {
  approveModuleReviewFields,
  isPubliclyVisibleModulePublication,
  moduleReviewApiFields,
  rejectModuleReviewFields,
  startModuleReviewClock,
} from "../lib/modulePublicationReview";

const router = Router();
router.use(limitModuleWrites);

function startAutopartsListingReviewClockFields() {
  const { status: _status, ...fields } = startModuleReviewClock();
  return fields;
}

function storeReviewApiFields(store: typeof autopartsStoresTable.$inferSelect) {
  return moduleReviewApiFields({
    reviewStatus: store.status,
    status: store.status,
    reviewSubmittedAt: store.reviewSubmittedAt,
    autoApproveAt: store.autoApproveAt,
    rejectionReason: store.rejectionReason,
    rejectedAt: store.rejectedAt,
    rejectedBy: store.rejectedBy,
  });
}

function shapeOwnerStore(store: typeof autopartsStoresTable.$inferSelect) {
  return {
    ...store,
    ...storeReviewApiFields(store),
  };
}

function isPublicAutopartsListing(
  listing: typeof autopartsListingsTable.$inferSelect,
  store?: typeof autopartsStoresTable.$inferSelect | null,
): boolean {
  if (listing.status !== "published") return false;
  if (!isPubliclyVisibleModulePublication({ reviewStatus: listing.reviewStatus })) return false;
  if (!store || String(store.status || "").toLowerCase() !== "approved") return false;
  return true;
}

/** Trusted buyer country — authenticated profile wins over query/body spoofing. */
function resolveAutopartsBrowseCountry(req: {
  user?: { country?: string | null; isSuperAdmin?: boolean; isAdmin?: boolean } | null;
  query?: any;
  body?: any;
}): { country: string; allCountries: boolean } {
  const forceAll = ["1", "true", "yes"].includes(
    String(req.query?.allCountries ?? req.body?.allCountries ?? "").trim().toLowerCase(),
  );
  const resolved = resolveBuyerCountry({
    queryCountry: forceAll
      ? null
      : ((req.body?.country ?? req.query?.country ?? null) as string | null),
    profileCountry: req.user?.country ?? null,
    admin: Boolean(req.user?.isSuperAdmin || req.user?.isAdmin),
  });
  return {
    country: normalizeCountry(resolved.country),
    allCountries: Boolean(resolved.allCountries) || (forceAll && Boolean(req.user?.isSuperAdmin || req.user?.isAdmin)),
  };
}

function trustedAutopartsCountry(req: {
  user?: { country?: string | null; isSuperAdmin?: boolean; isAdmin?: boolean } | null;
  query?: any;
  body?: any;
}): string {
  return resolveAutopartsBrowseCountry(req).country;
}

/* ─── Access middleware ──────────────────────────────────────────────────── */

async function requireAutopartsAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  if (AUTOPARTS_PUBLIC_LAUNCH) {
    next();
    return;
  }
  await requireAuth(req, res, async () => {
    if (canAccessAutoparts(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Flexa Auto Parts preview is Super Admin only" });
  });
}

async function requireAutopartsAuthAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (canAccessAutoparts(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Flexa Auto Parts preview is Super Admin only" });
  });
}

async function requireAdminOrModerator(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (hasRole(req.user, "moderator")) {
      next();
      return;
    }
    res.status(403).json({ error: "Admin or Moderator access required" });
  });
}

/* ─── Helpers ────────────────────────────────────────────────────────────── */

async function writeAudit(input: {
  actorId?: number | null;
  action: string;
  entityType?: string;
  entityId?: number;
  meta?: Record<string, unknown>;
}) {
  try {
    await db.insert(autopartsAdminAuditLogsTable).values({
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      meta: input.meta ?? {},
    });
  } catch (err) {
    console.warn("autoparts audit insert skipped", err);
  }
}

function shapePublicStore(store: typeof autopartsStoresTable.$inferSelect) {
  return {
    ...stripPrivateStoreFields(store as unknown as Record<string, unknown>),
    ...storeReviewApiFields(store),
  };
}

async function rememberListingIdentifiers(
  listing: typeof autopartsListingsTable.$inferSelect,
  userId: number,
  ids: { barcode?: unknown; oem?: unknown },
) {
  const barcode = ids.barcode ? normalizeIdentifier(String(ids.barcode)).slice(0, 80) : "";
  const oem = ids.oem ? normalizeIdentifier(String(ids.oem)).slice(0, 80) : "";
  if (!barcode && !oem) return listing;
  let next = listing;
  let catalogProductId = listing.catalogProductId;
  if (!catalogProductId) {
    const [catalog] = await db
      .insert(autopartsCatalogProductsTable)
      .values({
        canonicalName: listing.title.slice(0, 200),
        brand: listing.brand,
        categoryId: listing.categoryId,
        description: listing.description || "",
        verificationStatus: "pending",
        provenance: "merchant",
        createdBy: userId,
        specs: listing.oem ? { oem: listing.oem } : {},
      })
      .returning();
    catalogProductId = catalog.id;
    const [updated] = await db
      .update(autopartsListingsTable)
      .set({ catalogProductId, updatedAt: new Date() })
      .where(eq(autopartsListingsTable.id, listing.id))
      .returning();
    next = updated ?? { ...listing, catalogProductId };
  }
  const rows: Array<{ catalogProductId: number; idType: string; value: string }> = [];
  if (barcode) rows.push({ catalogProductId: catalogProductId!, idType: "barcode", value: barcode });
  if (oem) rows.push({ catalogProductId: catalogProductId!, idType: "oem", value: oem });
  for (const row of rows) {
    try {
      await db.insert(autopartsCatalogIdentifiersTable).values(row);
    } catch {
      /* duplicate identifier stays linked to the first catalog row */
    }
  }
  return next;
}

function shapeListing(row: typeof autopartsListingsTable.$inferSelect) {
  const photos = Array.isArray(row.photos) ? (row.photos as string[]) : [];
  return {
    ...row,
    price: fromMinorUnits(row.priceMinor, row.currency),
    imageUrl: photos[0] ?? null,
    imageUrls: photos,
    oemNumber: row.oem ?? null,
    stockQuantity: row.quantity,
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

function normalizeCountry(raw: string | null | undefined): string {
  return String(raw || "").trim().slice(0, 80);
}

function storeCountry(raw: string | null | undefined): string {
  return canonicalizeMarketplaceCountry(normalizeCountry(raw)) || "";
}

/* ─── Launch + categories ────────────────────────────────────────────────── */

router.get("/autoparts/launch", requireAutopartsAccess, (_req, res) => {
  res.json({
    publicLaunch: AUTOPARTS_PUBLIC_LAUNCH,
    module: "autoparts",
    subscription: sellerSubscriptionsEnabled() ? {
      ...AUTOPARTS_SUBSCRIPTION,
      authorizedLaunchPromotionNote:
        "Free trial: 30 days starts when you publish your first product. 7-day payment grace after trial.",
    } : freeSellerLaunch,
  });
});

router.get("/autoparts/categories", requireAutopartsAccess, async (_req, res): Promise<void> => {
  await ensureAutopartsCategories();
  const rows = await db
    .select()
    .from(autopartsCategoriesTable)
    .where(eq(autopartsCategoriesTable.isActive, true))
    .orderBy(asc(autopartsCategoriesTable.sortOrder), asc(autopartsCategoriesTable.id));
  res.json({ categories: rows });
});

/* ─── Vehicle make / model / year / trim (NHTSA vPIC proxy) ───────────────── */
/* Proxies public NHTSA data with in-memory TTL cache. Never invents OEM/fitment. */

router.get("/autoparts/vehicles/makes", requireAutopartsAccess, async (_req, res): Promise<void> => {
  try {
    const makes = await fetchVehicleMakes();
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    res.json({
      makes,
      source: "nhtsa_vpic",
      note: "Make list from NHTSA vPIC. Does not include OEM part numbers or fitment.",
    });
  } catch (err) {
    console.warn("autoparts vehicles/makes failed", err);
    res.status(502).json({
      error: "Vehicle makes unavailable",
      makes: [],
      note: "Enter make manually. OEM part numbers are never invented.",
    });
  }
});

router.get("/autoparts/vehicles/models", requireAutopartsAccess, async (req, res): Promise<void> => {
  const make = String(req.query.make ?? "").trim().slice(0, 80);
  if (!make) {
    res.status(400).json({ error: "make is required", models: [] });
    return;
  }
  try {
    const models = await fetchVehicleModels(make);
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    res.json({
      make,
      models,
      source: "nhtsa_vpic",
      note: "Model list from NHTSA vPIC. Does not include OEM part numbers or fitment.",
    });
  } catch (err) {
    console.warn("autoparts vehicles/models failed", err);
    res.status(502).json({
      error: "Vehicle models unavailable",
      make,
      models: [],
      note: "Enter model manually. OEM part numbers are never invented.",
    });
  }
});

router.get("/autoparts/vehicles/years", requireAutopartsAccess, async (_req, res): Promise<void> => {
  const years = getVehicleYears();
  res.setHeader("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
  res.json({
    years,
    source: "flexa_year_range",
    note: "Reasonable model-year list for garage pickers. Not OEM or fitment data.",
  });
});

router.get("/autoparts/vehicles/trims", requireAutopartsAccess, async (req, res): Promise<void> => {
  const make = String(req.query.make ?? "").trim().slice(0, 80);
  const model = String(req.query.model ?? "").trim().slice(0, 80);
  const year = Number(req.query.year);
  if (!make || !model || !Number.isFinite(year)) {
    res.status(400).json({
      error: "make, model, and year are required",
      trims: [],
      note: "Trim is free-text when NHTSA options are unavailable.",
    });
    return;
  }
  try {
    const result = await fetchVehicleTrims({ make, model, year });
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    res.json({
      make,
      model,
      year,
      trims: result.trims,
      source: result.source,
      note:
        result.note ||
        "Trim suggestions from NHTSA when available; otherwise enter trim as free-text. No OEM part numbers.",
      freeText: result.trims.length === 0,
    });
  } catch (err) {
    console.warn("autoparts vehicles/trims failed", err);
    res.json({
      make,
      model,
      year,
      trims: [],
      source: "none",
      freeText: true,
      note: "Trim is free-text — NHTSA trim lookup failed. OEM part numbers are never invented.",
    });
  }
});

/** NHTSA VIN decode — public-ish like other vehicle proxies. Never invents OEM part numbers. */
router.get("/autoparts/vehicles/vin/:vin", requireAutopartsAccess, async (req, res): Promise<void> => {
  const raw = String(req.params.vin ?? "").trim();
  try {
    const decoded = await decodeVin(raw);
    const normalized = normalizeVin(raw);
    if (!normalized) {
      res.status(400).json({
        ...decoded,
        source: "nhtsa_vpic",
        note: "Enter a valid 17-character VIN. OEM part numbers are never invented.",
      });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    res.json({
      ...decoded,
      source: "nhtsa_vpic",
      note: "Vehicle identity from NHTSA vPIC VIN decode. Does not include OEM part numbers or fitment.",
    });
  } catch (err) {
    console.warn("autoparts vehicles/vin failed", err);
    res.status(502).json({
      vin: raw,
      make: null,
      model: null,
      year: null,
      trim: null,
      engine: null,
      plant: null,
      error: "VIN decode unavailable",
      source: "nhtsa_vpic",
      note: "Enter make/model/year manually. OEM part numbers are never invented.",
    });
  }
});

router.get("/autoparts/vehicles/decode-vin", requireAutopartsAccess, async (req, res): Promise<void> => {
  const raw = String(req.query.vin ?? "").trim();
  try {
    const decoded = await decodeVin(raw);
    const normalized = normalizeVin(raw);
    if (!normalized) {
      res.status(400).json({
        ...decoded,
        source: "nhtsa_vpic",
        note: "Enter a valid 17-character VIN. OEM part numbers are never invented.",
      });
      return;
    }
    res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    res.json({
      ...decoded,
      source: "nhtsa_vpic",
      note: "Vehicle identity from NHTSA vPIC VIN decode. Does not include OEM part numbers or fitment.",
    });
  } catch (err) {
    console.warn("autoparts vehicles/decode-vin failed", err);
    res.status(502).json({
      vin: raw,
      make: null,
      model: null,
      year: null,
      trim: null,
      engine: null,
      plant: null,
      error: "VIN decode unavailable",
      source: "nhtsa_vpic",
      note: "Enter make/model/year manually. OEM part numbers are never invented.",
    });
  }
});

/* ─── Vehicle fitment (seller-confirmed rows only — never AI-invented) ───── */

const FITMENT_SELLER_STATUSES = new Set(["verified", "possible", "unknown"]);

function shapeFitment(row: typeof autopartsFitmentTable.$inferSelect) {
  return {
    id: row.id,
    catalogProductId: row.catalogProductId,
    make: row.make,
    model: row.model,
    yearFrom: row.yearFrom,
    yearTo: row.yearTo,
    engine: row.engine,
    trim: row.trim,
    transmission: row.transmission,
    drivetrain: row.drivetrain,
    status: row.status,
    source: row.status === "verified" ? "seller_confirmed" : "seller_declared",
    note:
      row.status === "verified"
        ? "Seller-confirmed vehicle compatibility. Not an AI guarantee."
        : "Seller-declared fitment. Confirm with the seller before purchase.",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function requireListingCatalogOwnedByUser(listingId: number, userId: number) {
  const [listing] = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, listingId))
    .limit(1);
  if (!listing) return { error: "Listing not found" as const, status: 404 as const };
  const store = await assertStoreOwner(listing.storeId, userId);
  if (!store) return { error: "Not authorized for this listing" as const, status: 403 as const };

  let catalogProductId = listing.catalogProductId;
  if (!catalogProductId) {
    // Auto-create a seller catalog shell so structured fitment can persist.
    const [catalog] = await db
      .insert(autopartsCatalogProductsTable)
      .values({
        canonicalName: listing.title.slice(0, 200),
        brand: listing.brand,
        categoryId: listing.categoryId,
        description: listing.description || "",
        verificationStatus: "pending",
        provenance: "merchant",
        createdBy: userId,
        specs: listing.oem ? { oem: listing.oem } : {},
      })
      .returning();
    catalogProductId = catalog.id;
    if (listing.oem) {
      try {
        await db.insert(autopartsCatalogIdentifiersTable).values({
          catalogProductId,
          idType: "oem",
          value: normalizeIdentifier(listing.oem),
        });
      } catch {
        /* duplicate OEM ok */
      }
    }
    await db
      .update(autopartsListingsTable)
      .set({ catalogProductId, updatedAt: new Date() })
      .where(eq(autopartsListingsTable.id, listing.id));
  }
  return { listing, store, catalogProductId };
}

/** Aggregated make/model/year facets from seller-confirmed fitment only. */
router.get("/autoparts/fitment/vehicles", requireAutopartsAccess, async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      make: autopartsFitmentTable.make,
      model: autopartsFitmentTable.model,
      yearFrom: autopartsFitmentTable.yearFrom,
      yearTo: autopartsFitmentTable.yearTo,
      status: autopartsFitmentTable.status,
    })
    .from(autopartsFitmentTable)
    .where(eq(autopartsFitmentTable.status, "verified"))
    .limit(5000);

  const makesSet = new Set<string>();
  const modelsByMake: Record<string, Set<string>> = {};
  const yearsByMakeModel: Record<string, Set<number>> = {};

  for (const row of rows) {
    const make = String(row.make || "").trim();
    const model = String(row.model || "").trim();
    if (!make || !model) continue;
    makesSet.add(make);
    if (!modelsByMake[make]) modelsByMake[make] = new Set();
    modelsByMake[make].add(model);
    const key = `${make}||${model}`;
    if (!yearsByMakeModel[key]) yearsByMakeModel[key] = new Set();
    const from = row.yearFrom && Number.isFinite(row.yearFrom) ? row.yearFrom : null;
    const to = row.yearTo && Number.isFinite(row.yearTo) ? row.yearTo : from;
    if (from != null && to != null) {
      const start = Math.min(from, to);
      const end = Math.max(from, to);
      for (let y = start; y <= end && y - start < 80; y++) yearsByMakeModel[key].add(y);
    }
  }

  const makes = [...makesSet].sort((a, b) => a.localeCompare(b));
  const modelsOut: Record<string, string[]> = {};
  for (const [make, set] of Object.entries(modelsByMake)) {
    modelsOut[make] = [...set].sort((a, b) => a.localeCompare(b));
  }
  const yearsOut: Record<string, number[]> = {};
  for (const [key, set] of Object.entries(yearsByMakeModel)) {
    yearsOut[key] = [...set].sort((a, b) => a - b);
  }

  res.json({
    makes,
    modelsByMake: modelsOut,
    yearsByMakeModel: yearsOut,
    source: "seller_confirmed_fitment",
    note: "Only seller-confirmed (verified) fitment rows. AI suggestions are never included.",
  });
});

router.get("/autoparts/listings/:id/fitment", optionalAuth, requireAutopartsAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [listing] = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, id))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found", fitment: [] });
    return;
  }
  const [store] = await db.select().from(autopartsStoresTable).where(eq(autopartsStoresTable.id, listing.storeId)).limit(1);
  const isOwner = store && Number(store.ownerId) === Number(req.userId);
  const isStaff = canAccessAutopartsStaff(req.user) || hasRole(req.user, "moderator");
  if (!isOwner && !isStaff) {
    const country = storeCountry(req.userId ? req.user?.country : trustedAutopartsCountry(req));
    if (!country || !isPublicAutopartsListing(listing, store) ||
        !matchesCatalogCountry([country], listing.country || store?.country || null)) {
      res.status(404).json({ error: "Listing not found", fitment: [] });
      return;
    }
  }
  if (!isOwner && isStaff && req.user && !matchesCatalogCountry(selectedCatalogCountries(req.user, req.query.country), listing.country)) {
    res.status(404).json({ error: "Listing not found", fitment: [] });
    return;
  }
  if (!listing.catalogProductId) {
    res.json({
      fitment: [],
      note: "No catalog product linked — seller has not published structured fitment.",
    });
    return;
  }
  const rows = await db
    .select()
    .from(autopartsFitmentTable)
    .where(eq(autopartsFitmentTable.catalogProductId, listing.catalogProductId))
    .orderBy(asc(autopartsFitmentTable.make), asc(autopartsFitmentTable.model));
  res.json({
    catalogProductId: listing.catalogProductId,
    fitment: rows.map(shapeFitment),
    note: "Seller-declared vehicle compatibility. AI predictions are never treated as verified.",
  });
});

router.post(
  "/autoparts/listings/me/:id/fitment",
  requireAutopartsAuthAccess,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const listingId = Number(req.params.id);
    const owned = await requireListingCatalogOwnedByUser(listingId, req.userId!);
    if ("error" in owned && owned.error) {
      res.status(owned.status).json({ error: owned.error });
      return;
    }
    const body = req.body || {};
    const make = String(body.make || "").trim().slice(0, 80);
    const model = String(body.model || "").trim().slice(0, 80);
    if (!make || !model) {
      res.status(400).json({ error: "make and model are required" });
      return;
    }
    const yearFrom = body.yearFrom != null ? Math.round(Number(body.yearFrom)) : body.year != null ? Math.round(Number(body.year)) : null;
    const yearTo = body.yearTo != null ? Math.round(Number(body.yearTo)) : yearFrom;
    if (yearFrom != null && (!Number.isFinite(yearFrom) || yearFrom < 1900 || yearFrom > 2100)) {
      res.status(400).json({ error: "Invalid yearFrom" });
      return;
    }
    if (yearTo != null && (!Number.isFinite(yearTo) || yearTo < 1900 || yearTo > 2100)) {
      res.status(400).json({ error: "Invalid yearTo" });
      return;
    }
    // Sellers must explicitly pick verified/possible/unknown — never silently upgrade.
    const status = String(body.status ?? "unknown").trim().toLowerCase().slice(0, 40);
    if (!FITMENT_SELLER_STATUSES.has(status)) {
      res.status(400).json({
        error: "INVALID_FITMENT_STATUS",
        allowed: [...FITMENT_SELLER_STATUSES],
      });
      return;
    }
    if (yearFrom != null && yearTo != null && yearFrom > yearTo) {
      res.status(400).json({ error: "INVALID_FITMENT_YEAR_RANGE" });
      return;
    }
    if (body.aiGenerated === true || body.source === "ai") {
      res.status(400).json({
        error: "AI-generated fitment cannot be saved as confirmed compatibility",
        code: "FITMENT_AI_NOT_ALLOWED",
      });
      return;
    }

    const [created] = await db
      .insert(autopartsFitmentTable)
      .values({
        catalogProductId: owned.catalogProductId!,
        make,
        model,
        yearFrom,
        yearTo,
        engine: body.engine ? String(body.engine).slice(0, 120) : null,
        trim: body.trim ? String(body.trim).slice(0, 120) : null,
        transmission: body.transmission ? String(body.transmission).slice(0, 80) : null,
        drivetrain: body.drivetrain ? String(body.drivetrain).slice(0, 80) : null,
        status,
      })
      .returning();

    await writeAudit({
      actorId: req.userId!,
      action: "fitment_create",
      entityType: "fitment",
      entityId: created.id,
      meta: { listingId, catalogProductId: owned.catalogProductId, make, model, status },
    });

    res.status(201).json({
      fitment: shapeFitment(created),
      note: "Seller-confirmed fitment saved. Not an AI guarantee.",
    });
  },
);

router.patch(
  "/autoparts/fitment/:id",
  requireAutopartsAuthAccess,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const id = Number(req.params.id);
    const [row] = await db
      .select()
      .from(autopartsFitmentTable)
      .where(eq(autopartsFitmentTable.id, id))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: "Fitment not found" });
      return;
    }
    const [listing] = await db
      .select()
      .from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.catalogProductId, row.catalogProductId))
      .limit(1);
    if (!listing) {
      res.status(404).json({ error: "No listing linked to this fitment catalog product" });
      return;
    }
    const store = await assertStoreOwner(listing.storeId, req.userId!);
    if (!store) {
      res.status(403).json({ error: "Not authorized" });
      return;
    }
    const body = req.body || {};
    if (body.aiGenerated === true || body.source === "ai") {
      res.status(400).json({ error: "AI-generated fitment cannot be saved", code: "FITMENT_AI_NOT_ALLOWED" });
      return;
    }
    const patch: Partial<typeof autopartsFitmentTable.$inferInsert> = { updatedAt: new Date() };
    if (body.make != null) patch.make = String(body.make).trim().slice(0, 80);
    if (body.model != null) patch.model = String(body.model).trim().slice(0, 80);
    if (body.yearFrom != null) patch.yearFrom = Math.round(Number(body.yearFrom)) || null;
    if (body.yearTo != null) patch.yearTo = Math.round(Number(body.yearTo)) || null;
    if (body.year != null && body.yearFrom == null) {
      patch.yearFrom = Math.round(Number(body.year)) || null;
      patch.yearTo = patch.yearFrom;
    }
    if (body.engine != null) patch.engine = body.engine ? String(body.engine).slice(0, 120) : null;
    if (body.trim != null) patch.trim = body.trim ? String(body.trim).slice(0, 120) : null;
    if (body.transmission != null) patch.transmission = body.transmission ? String(body.transmission).slice(0, 80) : null;
    if (body.drivetrain != null) patch.drivetrain = body.drivetrain ? String(body.drivetrain).slice(0, 80) : null;
    if (body.status != null) {
      const status = String(body.status).toLowerCase();
      if (!FITMENT_SELLER_STATUSES.has(status)) {
        res.status(400).json({ error: "Invalid status", allowed: [...FITMENT_SELLER_STATUSES] });
        return;
      }
      patch.status = status;
    }
    const [updated] = await db
      .update(autopartsFitmentTable)
      .set(patch)
      .where(eq(autopartsFitmentTable.id, id))
      .returning();
    await writeAudit({
      actorId: req.userId!,
      action: "fitment_update",
      entityType: "fitment",
      entityId: id,
    });
    res.json({ fitment: shapeFitment(updated) });
  },
);

router.delete(
  "/autoparts/fitment/:id",
  requireAutopartsAuthAccess,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const id = Number(req.params.id);
    const [row] = await db
      .select()
      .from(autopartsFitmentTable)
      .where(eq(autopartsFitmentTable.id, id))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: "Fitment not found" });
      return;
    }
    const [listing] = await db
      .select()
      .from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.catalogProductId, row.catalogProductId))
      .limit(1);
    if (!listing) {
      res.status(404).json({ error: "No listing linked to this fitment catalog product" });
      return;
    }
    const store = await assertStoreOwner(listing.storeId, req.userId!);
    if (!store) {
      res.status(403).json({ error: "Not authorized" });
      return;
    }
    await db.delete(autopartsFitmentTable).where(eq(autopartsFitmentTable.id, id));
    await writeAudit({
      actorId: req.userId!,
      action: "fitment_delete",
      entityType: "fitment",
      entityId: id,
    });
    res.json({ ok: true, deletedId: id });
  },
);

/* ─── Public stores ──────────────────────────────────────────────────────── */

router.get("/autoparts/stores", optionalAuth, requireAutopartsAccess, async (req, res): Promise<void> => {
  const browse = resolveAutopartsBrowseCountry(req);
  const country = browse.country;
  const city = String(req.query.city ?? "").trim().slice(0, 80);
  const q = String(req.query.q ?? "").trim().slice(0, 120);

  if (!country && !browse.allCountries) {
    res.json({
      stores: [],
      code: "COUNTRY_REQUIRED",
      message: "Select a country or city to browse nearby auto parts stores.",
    });
    return;
  }

  const conds = [
    sql`lower(${autopartsStoresTable.status}) = 'approved'`,
    ...(country ? [marketplaceCountrySqlCondition(autopartsStoresTable.country, canonicalizeMarketplaceCountry(country) || country)] : []),
  ];
  if (city) {
    conds.push(sql`lower(${autopartsStoresTable.city}) = lower(${city})`);
  }
  if (q) {
    conds.push(
      or(
        ilike(autopartsStoresTable.name, `%${q}%`),
        ilike(autopartsStoresTable.description, `%${q}%`),
        ilike(autopartsStoresTable.city, `%${q}%`),
      )!,
    );
  }

  const storeLimitRaw = Number(req.query.limit ?? 100);
  const storeLimit = Number.isFinite(storeLimitRaw)
    ? Math.min(100, Math.max(1, Math.floor(storeLimitRaw)))
    : 100;

  const rows = await db
    .select()
    .from(autopartsStoresTable)
    .where(and(...conds))
    .orderBy(desc(autopartsStoresTable.avgRating), desc(autopartsStoresTable.updatedAt))
    .limit(storeLimit);

  res.json({
    stores: rows.map(shapePublicStore),
    country,
    city: city || null,
    pagination: { limit: storeLimit, hasMore: rows.length === storeLimit },
    note: "Client may re-sort by GPS distance. Not a server-side geo query.",
  });
});

/* ─── Merchant store registration (before :idOrSlug) ─────────────────────── */

router.get("/autoparts/stores/me", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const store = await getOwnedStore(req.userId!);
  res.json({ store: store ? shapeOwnerStore(store) : null });
});

router.post("/autoparts/stores/me", requireAutopartsAuthAccess, requireNotRestricted, requireSellerModule, async (req, res): Promise<void> => {
  const existing = await getOwnedStore(req.userId!);
  if (existing) {
    res.status(409).json({ error: "You already have an auto parts store", store: existing });
    return;
  }

  const body = req.body || {};
  const name = String(body.name || "").trim().slice(0, 120);
  const accountCountry = storeCountry(req.user?.country);
  const requestedCountry = body.country != null ? storeCountry(body.country) : accountCountry;
  if (requestedCountry && accountCountry && requestedCountry.toLowerCase() !== accountCountry.toLowerCase()) {
    res.status(403).json({ error: "Auto Parts stores must use the authenticated account country" });
    return;
  }
  const country = accountCountry || requestedCountry;
  const city = String(body.city || "").trim().slice(0, 80);
  const phone = body.phone ? String(body.phone).trim().slice(0, 40) : "";
  const email = body.email ? String(body.email).trim().slice(0, 120) : "";
  const streetAddress = String(body.streetAddress || body.address || "").trim().slice(0, 240);
  if (name.length < 2 || !country || !city) {
    res.status(400).json({ error: "name, country, and city are required" });
    return;
  }
  if (!phone || !email || streetAddress.length < 5) {
    res.status(400).json({ error: "Store name, account country, business address, phone, and email are required" });
    return;
  }
  const phoneDigits = phone.replace(/[^\d+]/g, "");
  if (!/^\+?[1-9]\d{6,14}$/.test(phoneDigits.replace(/^\+/, "+")) && !/^\+?\d{7,15}$/.test(phoneDigits)) {
    res.status(400).json({ error: "Enter a valid business phone number" });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: "Enter a valid business email" });
    return;
  }

  const baseSlug = slugify(name);
  let slug = baseSlug;
  for (let i = 0; i < 5; i++) {
    const [clash] = await db
      .select({ id: autopartsStoresTable.id })
      .from(autopartsStoresTable)
      .where(eq(autopartsStoresTable.slug, slug))
      .limit(1);
    if (!clash) break;
    slug = `${baseSlug}-${Math.floor(Math.random() * 9000 + 1000)}`;
  }

  const docsPrivateKeys = sanitizeAutopartsPrivateKeys(body.docsPrivateKeys);
  const logoUrl = sanitizeAutopartsMediaUrl(body.logoUrl);
  const coverUrl = sanitizeAutopartsMediaUrl(body.coverUrl);
  const photos = sanitizeAutopartsMediaList(body.photos, 20);
  if (body.logoUrl && !logoUrl) {
    res.status(400).json({ error: "Invalid logo image URL" });
    return;
  }
  if (body.coverUrl && !coverUrl) {
    res.status(400).json({ error: "Invalid cover image URL" });
    return;
  }
  if (Array.isArray(body.photos) && body.photos.length && photos.length === 0) {
    res.status(400).json({ error: "Invalid gallery image URLs" });
    return;
  }

  const [store] = await db
    .insert(autopartsStoresTable)
    .values({
      ownerId: req.userId!,
      name,
      slug,
      description: String(body.description || "").slice(0, 4000),
      businessType: sanitizeBusinessType(body.businessType, "parts_shop"),
      legalName: body.legalName ? String(body.legalName).slice(0, 200) : null,
      taxId: body.taxId ? String(body.taxId).slice(0, 80) : null,
      phone,
      email,
      whatsapp: body.whatsapp ? String(body.whatsapp).slice(0, 40) : null,
      country,
      region: body.region ? String(body.region).slice(0, 80) : null,
      city,
      streetAddress,
      postalCode: body.postalCode ? String(body.postalCode).slice(0, 30) : null,
      latitude: body.latitude != null ? Number(body.latitude) : null,
      longitude: body.longitude != null ? Number(body.longitude) : null,
      logoUrl,
      coverUrl,
      photos,
      docsPrivateKeys,
      hours: typeof body.hours === "object" && body.hours ? body.hours : {},
      offersDelivery: Boolean(body.offersDelivery),
      offersPickup: body.offersPickup === false ? false : true,
      paymentMethods: Array.isArray(body.paymentMethods) ? body.paymentMethods.map(String).slice(0, 20) : [],
      specialties: sanitizeSpecialtySlugs(body.specialties),
      vehicleBrands: sanitizeVehicleBrands(body.vehicleBrands),
      vehicleTypes: sanitizeVehicleTypes(body.vehicleTypes),
      partsConditions: sanitizePartsConditions(body.partsConditions),
      onboardingStep:
        body.onboardingStep != null
          ? Math.min(5, Math.max(1, Number(body.onboardingStep) || 1))
          : 1,
      status: "draft",
      subscriptionPlan: sellerSubscriptionsEnabled() ? "free_trial" : "free",
      termsAcceptedAt: body.termsAccepted === true ? new Date() : null,
      privacyConsentAt: body.privacyConsent === true ? new Date() : null,
    })
    .returning();

  if (docsPrivateKeys.length) {
    await db.insert(autopartsStoreDocumentsTable).values(
      docsPrivateKeys.map((key: string) => ({
        storeId: store.id,
        docType: "registration",
        privateKey: key,
        uploadedBy: req.userId!,
      })),
    );
  }

  await writeAudit({
    actorId: req.userId!,
    action: "store_created",
    entityType: "store",
    entityId: store.id,
  });

  res.status(201).json({ store });
});

router.patch("/autoparts/stores/me", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const store = await getOwnedStore(req.userId!);
  if (!store) {
    res.status(404).json({ error: "No store found" });
    return;
  }
  if (["approved", "suspended"].includes(store.status) === false && store.status === "under_review") {
    // allow limited edits while under review via additional_info path only
  }
  if (store.status === "suspended") {
    res.status(403).json({ error: "Suspended stores cannot be edited" });
    return;
  }

  const body = req.body || {};
  const patch: Partial<typeof autopartsStoresTable.$inferInsert> = { updatedAt: new Date() };

  if (body.name != null) patch.name = String(body.name).trim().slice(0, 120);
  if (body.description != null) patch.description = String(body.description).slice(0, 4000);
  if (body.businessType != null) patch.businessType = sanitizeBusinessType(body.businessType, store.businessType);
  if (body.legalName != null) patch.legalName = String(body.legalName).slice(0, 200);
  if (body.taxId != null) patch.taxId = String(body.taxId).slice(0, 80);
  if (body.phone != null) patch.phone = String(body.phone).slice(0, 40);
  if (body.email != null) patch.email = String(body.email).slice(0, 120);
  if (body.whatsapp != null) patch.whatsapp = String(body.whatsapp).slice(0, 40);
  if (body.country != null) {
    const accountCountry = storeCountry(req.user?.country);
    const nextCountry = storeCountry(body.country);
    if (accountCountry && nextCountry && nextCountry.toLowerCase() !== accountCountry.toLowerCase()) {
      res.status(403).json({ error: "Auto Parts store country cannot be changed away from the account country" });
      return;
    }
    patch.country = accountCountry || nextCountry;
  }
  if (body.region != null) patch.region = String(body.region).slice(0, 80);
  if (body.city != null) patch.city = String(body.city).trim().slice(0, 80);
  if (body.streetAddress != null || body.address != null) {
    patch.streetAddress = String(body.streetAddress || body.address || "").slice(0, 240);
  }
  if (body.postalCode != null) patch.postalCode = String(body.postalCode).slice(0, 30);
  if (body.latitude != null) patch.latitude = Number(body.latitude);
  if (body.longitude != null) patch.longitude = Number(body.longitude);
  if (Array.isArray(body.specialties)) patch.specialties = sanitizeSpecialtySlugs(body.specialties);
  if (Array.isArray(body.vehicleBrands)) patch.vehicleBrands = sanitizeVehicleBrands(body.vehicleBrands);
  if (Array.isArray(body.vehicleTypes)) patch.vehicleTypes = sanitizeVehicleTypes(body.vehicleTypes);
  if (Array.isArray(body.partsConditions)) patch.partsConditions = sanitizePartsConditions(body.partsConditions);
  if (body.onboardingStep != null) {
    patch.onboardingStep = Math.min(5, Math.max(1, Number(body.onboardingStep) || 1));
  }
  if (body.privacyConsent === true && !store.privacyConsentAt) {
    patch.privacyConsentAt = new Date();
  }
  if (body.logoUrl !== undefined) {
    if (body.logoUrl === null || body.logoUrl === "") {
      patch.logoUrl = null;
    } else {
      const logoUrl = sanitizeAutopartsMediaUrl(body.logoUrl);
      if (!logoUrl) {
        res.status(400).json({ error: "Invalid logo image URL" });
        return;
      }
      patch.logoUrl = logoUrl;
    }
  }
  if (body.coverUrl !== undefined) {
    if (body.coverUrl === null || body.coverUrl === "") {
      patch.coverUrl = null;
    } else {
      const coverUrl = sanitizeAutopartsMediaUrl(body.coverUrl);
      if (!coverUrl) {
        res.status(400).json({ error: "Invalid cover image URL" });
        return;
      }
      patch.coverUrl = coverUrl;
    }
  }
  if (Array.isArray(body.photos)) {
    const photos = sanitizeAutopartsMediaList(body.photos, 20);
    if (body.photos.length && photos.length === 0) {
      res.status(400).json({ error: "Invalid gallery image URLs" });
      return;
    }
    patch.photos = photos;
  }
  if (typeof body.hours === "object" && body.hours) patch.hours = body.hours;
  if (body.offersDelivery != null) patch.offersDelivery = Boolean(body.offersDelivery);
  if (body.offersPickup != null) patch.offersPickup = Boolean(body.offersPickup);
  if (Array.isArray(body.paymentMethods)) patch.paymentMethods = body.paymentMethods.map(String).slice(0, 20);
  if (Array.isArray(body.docsPrivateKeys)) {
    patch.docsPrivateKeys = sanitizeAutopartsPrivateKeys(body.docsPrivateKeys);
  }
  if (body.termsAccepted === true && !store.termsAcceptedAt) {
    patch.termsAcceptedAt = new Date();
  }

  // After rejection / additional info, edits keep status until re-submit.
  if (store.status === "rejected" || store.status === "additional_info_required") {
    // stay as-is until submit
  }

  const [updated] = await db
    .update(autopartsStoresTable)
    .set(patch)
    .where(eq(autopartsStoresTable.id, store.id))
    .returning();

  await writeAudit({
    actorId: req.userId!,
    action: "store_updated",
    entityType: "store",
    entityId: store.id,
  });

  res.json({ store: shapeOwnerStore(updated) });
});

router.get("/autoparts/stores/:idOrSlug", optionalAuth, requireAutopartsAccess, async (req, res): Promise<void> => {
  const idOrSlug = String(req.params.idOrSlug || "").trim();
  if (idOrSlug === "me") {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const asId = Number(idOrSlug);
  const [store] = Number.isFinite(asId) && asId > 0
    ? await db.select().from(autopartsStoresTable).where(eq(autopartsStoresTable.id, asId)).limit(1)
    : await db.select().from(autopartsStoresTable).where(eq(autopartsStoresTable.slug, idOrSlug)).limit(1);

  if (!store) {
    res.status(404).json({ error: "Store not found" });
    return;
  }

  const isOwner = Number(req.userId) === Number(store.ownerId);
  const isStaff = canAccessAutopartsStaff(req.user) || hasRole(req.user, "moderator");
  if (!AUTOPARTS_PUBLIC_STORE_STATUSES.has(store.status) && !isOwner && !isStaff) {
    res.status(404).json({ error: "Store not found" });
    return;
  }

  if (!isOwner) {
    const allowed = isStaff && req.user
      ? selectedCatalogCountries(req.user, req.query.country)
      : [storeCountry(req.userId ? req.user?.country : trustedAutopartsCountry(req))].filter(Boolean);
    if (!matchesCatalogCountry(allowed, store.country)) {
      res.status(404).json({ error: "Store not found" });
      return;
    }
  }

  const listingRows = store.status === "approved"
    ? await db
        .select()
        .from(autopartsListingsTable)
        .where(
          and(
            eq(autopartsListingsTable.storeId, store.id),
            eq(autopartsListingsTable.status, "published"),
            ...(isOwner || isStaff ? [] : [
              eq(autopartsListingsTable.reviewStatus, "approved"),
              marketplaceCountrySqlCondition(autopartsListingsTable.country, store.country),
            ]),
          ),
        )
        .orderBy(desc(autopartsListingsTable.updatedAt))
        .limit(50)
    : [];

  res.json({
    store: isOwner || isStaff ? shapeOwnerStore(store) : shapePublicStore(store),
    listings: listingRows.map(shapeListing),
  });
});

router.post("/autoparts/stores/:id/submit", requireAutopartsAuthAccess, requireNotRestricted, requireSellerModule, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const store = await assertStoreOwner(id, req.userId!);
  if (!store) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  if (!canTransitionAutopartsStore(store.status, "submitted") && store.status !== "submitted") {
    // Allow re-submit from additional_info_required / rejected / draft
    if (!["draft", "additional_info_required", "rejected"].includes(store.status)) {
      res.status(400).json({ error: `Cannot submit from status ${store.status}` });
      return;
    }
  }
  if (!store.name || !store.country || !store.city) {
    res.status(400).json({ error: "name, country, and city are required before submit" });
    return;
  }
  if (!store.phone || !store.email) {
    res.status(400).json({ error: "Business phone and email are required before submit" });
    return;
  }
  if (!String(store.streetAddress || "").trim()) {
    res.status(400).json({ error: "Complete business address is required before submit" });
    return;
  }
  const accountCountry = storeCountry(req.user?.country);
  if (accountCountry && store.country && accountCountry.toLowerCase() !== storeCountry(store.country).toLowerCase()) {
    res.status(403).json({ error: "Auto Parts stores must stay in the authenticated account country" });
    return;
  }
  const identity = await userHasVerifiedIdentity(req.userId!);
  if (!identity.ok) {
    res.status(403).json({ error: "IDENTITY_REQUIRED", message: "Verified identity is required before store submission" });
    return;
  }
  if (!Array.isArray(store.specialties) || store.specialties.length === 0) {
    res.status(400).json({ error: "Select at least one automotive specialty before submit" });
    return;
  }
  if (!store.privacyConsentAt) {
    res.status(400).json({ error: "Privacy consent is required before submit" });
    return;
  }
  if (!store.termsAcceptedAt) {
    res.status(400).json({ error: "Terms must be accepted before submit" });
    return;
  }

  const reviewClock = startModuleReviewClock();
  const [updated] = await db
    .update(autopartsStoresTable)
    .set({
      status: reviewClock.status,
      reviewSubmittedAt: reviewClock.reviewSubmittedAt,
      autoApproveAt: reviewClock.autoApproveAt,
      rejectionReason: reviewClock.rejectionReason,
      rejectedAt: reviewClock.rejectedAt,
      rejectedBy: reviewClock.rejectedBy,
      updatedAt: new Date(),
      onboardingStep: 5,
    })
    .where(eq(autopartsStoresTable.id, store.id))
    .returning();

  await writeAudit({
    actorId: req.userId!,
    action: "store_submitted",
    entityType: "store",
    entityId: store.id,
    meta: { from: store.status },
  });

  res.json({ store: shapeOwnerStore(updated) });
});

/* ─── Merchant listings ──────────────────────────────────────────────────── */

router.get("/autoparts/listings/me", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const store = await getOwnedStore(req.userId!);
  if (!store) {
    res.json({ store: null, listings: [] });
    return;
  }
  const rows = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.storeId, store.id))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(200);
  res.json({
    store: store ? shapeOwnerStore(store) : null,
    listings: rows.map(shapeListing),
  });
});

router.post("/autoparts/listings/me", requireAutopartsAuthAccess, requireNotRestricted, requireSellerModule, async (req, res): Promise<void> => {
  const body = req.body || {};
  let store = await getOwnedStore(req.userId!);
  if (body.storeId != null) {
    const owned = await assertStoreOwner(Number(body.storeId), req.userId!);
    if (!owned) {
      res.status(403).json({ error: "Not authorized for this store" });
      return;
    }
    store = owned;
  }
  if (!store) {
    res.status(400).json({ error: "Register a store before creating listings" });
    return;
  }
  if (store.status !== "approved") {
    res.status(403).json({ error: "STORE_NOT_APPROVED", message: "Your store must be approved before creating listings." });
    return;
  }

  const title = String(body.title || "").trim().slice(0, 200);
  if (!title) {
    res.status(400).json({ error: "title is required" });
    return;
  }
  const condition = String(body.condition || "new").toLowerCase();
  if (!isValidCondition(condition)) {
    res.status(400).json({ error: "Invalid condition", allowed: ["new", "used", "refurbished", "remanufactured"] });
    return;
  }

  const allowed = allowedAutopartsCurrencies(store.country);
  const requestedCurrency = String(body.currency || currencyForAutopartsCountry(store.country) || "USD")
    .toUpperCase()
    .slice(0, 8);
  if (!allowed.includes(requestedCurrency)) {
    res.status(422).json({ error: "INVALID_CURRENCY" });
    return;
  }
  const currency = requestedCurrency;
  const priceMinor =
    body.priceMinor != null
      ? Math.round(Number(body.priceMinor))
      : toMinorUnits(Number(body.price ?? 0), currency);
  const rawPrice = Number(body.priceMinor ?? body.price ?? 0);
  if (!Number.isFinite(rawPrice) || rawPrice < 0 ||
      !Number.isSafeInteger(priceMinor) || priceMinor < 0) {
    res.status(422).json({ error: "INVALID_PRICE" });
    return;
  }
  const quantityRaw = body.quantity ?? body.stockQuantity ?? body.stockQty ?? 0;
  const quantity = Number(quantityRaw);
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    res.status(422).json({ error: "INVALID_STOCK" });
    return;
  }
  const oemRaw = body.oem ?? body.oemNumber ?? null;
  const photos = sanitizeAutopartsMediaList(body.photos, 20);

  let categorySlug =
    body.categorySlug != null && String(body.categorySlug).trim()
      ? String(body.categorySlug).trim().toLowerCase().slice(0, 80)
      : null;
  let categoryId = body.categoryId != null ? Number(body.categoryId) : null;
  if (!Number.isFinite(categoryId as number)) categoryId = null;
  if (categorySlug || body.categoryId != null) {
    if (body.categoryId != null && (!categoryId || !Number.isSafeInteger(categoryId))) {
      res.status(400).json({ error: "Invalid category", code: "UNKNOWN_CATEGORY" }); return;
    }
    const [cat] = await db.select().from(autopartsCategoriesTable).where(and(
      eq(autopartsCategoriesTable.isActive, true),
      categoryId != null ? eq(autopartsCategoriesTable.id, categoryId) : sql`lower(${autopartsCategoriesTable.slug}) = ${categorySlug}`,
    )).limit(1);
    if (!cat || (categorySlug && cat.slug.toLowerCase() !== categorySlug) || !isOfficialMarketplaceCategory("autoparts", cat.slug.toLowerCase())) {
      res.status(400).json({ error: "Unknown or inactive category", code: "UNKNOWN_CATEGORY" }); return;
    }
    categoryId = cat.id;
    categorySlug = cat.slug.toLowerCase();
  } else if (body.requireCategoryForm === true) {
    res.status(400).json({ error: "Category required", code: "CATEGORY_REQUIRED" }); return;
  }

  const attrsRaw =
    body.categoryAttributes && typeof body.categoryAttributes === "object" && !Array.isArray(body.categoryAttributes)
      ? (body.categoryAttributes as Record<string, unknown>)
      : {};
  let categoryAttributes: Record<string, unknown> = {};
  let formSchemaVersion = "1.0";
  if (categorySlug && (Object.keys(attrsRaw).length > 0 || body.requireCategoryForm === true)) {
    const validated = validateMarketplaceCategoryForm({
      module: "autoparts",
      categorySlug,
      purpose: "publish",
      attributes: {
        title,
        productName: title,
        description: String(body.description || ""),
        brand: body.brand ? String(body.brand) : undefined,
        condition,
        currency,
        priceMinor,
        quantity,
        stock: quantity,
        oemReference: oemRaw ? String(oemRaw) : undefined,
        barcode: body.barcode || body.gtin || body.upc || body.ean || undefined,
        ...attrsRaw,
      },
      allowedCurrencies: allowed,
    });
    if (!validated.ok) {
      res.status(400).json({
        error: "Invalid autoparts category form",
        code: "CATEGORY_FORM_INVALID",
        details: validated.errors,
      });
      return;
    }
    categoryAttributes = validated.attributes;
    formSchemaVersion = validated.schemaVersion;
  }

  if (Array.isArray(body.photos) && body.photos.length && photos.length === 0) {
    res.status(400).json({ error: "Product photos must be uploaded HTTPS image URLs" });
    return;
  }

  const [listing] = await db
    .insert(autopartsListingsTable)
    .values({
      storeId: store.id,
      catalogProductId: body.catalogProductId ? Number(body.catalogProductId) : null,
      title,
      description: String(body.description || "").slice(0, 4000),
      brand: body.brand ? String(body.brand).slice(0, 120) : null,
      oem: oemRaw ? normalizeIdentifier(String(oemRaw)).slice(0, 80) : null,
      categoryId,
      categorySlug,
      categoryAttributes,
      formSchemaVersion,
      priceMinor: Math.max(0, priceMinor),
      currency,
      quantity,
      condition,
      warranty: body.warranty ? String(body.warranty).slice(0, 240) : null,
      photos,
      status: "draft",
      offersDelivery: body.offersDelivery != null ? Boolean(body.offersDelivery) : store.offersDelivery,
      offersPickup: body.offersPickup != null ? Boolean(body.offersPickup) : store.offersPickup,
      country: store.country,
      city: store.city,
    })
    .returning();

  const saved = await rememberListingIdentifiers(listing, req.userId!, {
    barcode: body.barcode || body.gtin || body.upc || body.ean,
    oem: oemRaw,
  });

  res.status(201).json({ listing: shapeListing(saved) });
});

router.delete("/autoparts/listings/me/:id", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [listing] = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, id))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  const store = await assertStoreOwner(listing.storeId, req.userId!);
  if (!store) {
    res.status(403).json({ error: "Not authorized for this listing" });
    return;
  }
  const [order] = await db
    .select({ id: autopartsOrdersTable.id })
    .from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.listingId, listing.id))
    .limit(1);
  if (order) {
    await db
      .update(autopartsListingsTable)
      .set({ status: "unpublished", updatedAt: new Date() })
      .where(eq(autopartsListingsTable.id, listing.id));
    res.json({ ok: true, hidden: true, archived: true, status: "unpublished", deletedId: null });
    return;
  }
  await db.delete(autopartsReviewsTable).where(eq(autopartsReviewsTable.listingId, listing.id));
  await db.delete(autopartsListingsTable).where(eq(autopartsListingsTable.id, listing.id));
  res.json({ ok: true, deletedId: listing.id });
});

router.patch("/autoparts/listings/me/:id", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [listing] = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, id))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  const store = await assertStoreOwner(listing.storeId, req.userId!);
  if (!store) {
    res.status(403).json({ error: "Not authorized for this listing" });
    return;
  }

  const body = req.body || {};
  const patch: Partial<typeof autopartsListingsTable.$inferInsert> = { updatedAt: new Date() };
  if (body.title != null) patch.title = String(body.title).trim().slice(0, 200);
  if (body.description != null) patch.description = String(body.description).slice(0, 4000);
  if (body.brand != null) patch.brand = String(body.brand).slice(0, 120);
  if (body.oem != null || body.oemNumber != null) {
    const oemRaw = body.oem ?? body.oemNumber;
    patch.oem = oemRaw ? normalizeIdentifier(String(oemRaw)).slice(0, 80) : null;
  }
  if (body.catalogProductId != null) patch.catalogProductId = Number(body.catalogProductId) || null;
  if (body.condition != null) {
    const c = String(body.condition).toLowerCase();
    if (!isValidCondition(c)) {
      res.status(400).json({ error: "Invalid condition" });
      return;
    }
    patch.condition = c;
  }
  if (body.warranty != null) patch.warranty = String(body.warranty).slice(0, 240);
  if (Array.isArray(body.photos)) {
    const photos = sanitizeAutopartsMediaList(body.photos, 20);
    if (body.photos.length && photos.length === 0) {
      res.status(400).json({ error: "Product photos must be uploaded HTTPS image URLs" });
      return;
    }
    patch.photos = photos;
  }
  if (body.offersDelivery != null) patch.offersDelivery = Boolean(body.offersDelivery);
  if (body.offersPickup != null) patch.offersPickup = Boolean(body.offersPickup);
  if (body.quantity != null || body.stockQuantity != null || body.stockQty != null) {
    const quantity = Number(body.quantity ?? body.stockQuantity ?? body.stockQty);
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      res.status(422).json({ error: "INVALID_STOCK" });
      return;
    }
    patch.quantity = quantity;
  }
  if (body.priceMinor != null || body.price != null) {
    const allowed = allowedAutopartsCurrencies(store.country);
    const requested = String(body.currency || listing.currency || currencyForAutopartsCountry(store.country) || "USD")
      .toUpperCase();
    if (!allowed.includes(requested)) {
      res.status(422).json({ error: "INVALID_CURRENCY" });
      return;
    }
    const currency = requested;
    const priceMinor =
      body.priceMinor != null
        ? Math.round(Number(body.priceMinor))
        : toMinorUnits(Number(body.price), currency);
    const rawPrice = Number(body.priceMinor ?? body.price ?? 0);
    if (!Number.isFinite(rawPrice) || rawPrice < 0 ||
        !Number.isSafeInteger(priceMinor) || priceMinor < 0) {
      res.status(422).json({ error: "INVALID_PRICE" });
      return;
    }
    patch.currency = currency;
    patch.priceMinor = priceMinor;
  }
  if (body.categoryId != null || body.categoryAttributes != null || body.categorySlug != null) {
    const id = Number(body.categoryId ?? listing.categoryId);
    if (!Number.isSafeInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid category", code: "UNKNOWN_CATEGORY" }); return;
    }
    const [cat] = await db.select().from(autopartsCategoriesTable).where(and(
      eq(autopartsCategoriesTable.id, id), eq(autopartsCategoriesTable.isActive, true),
    )).limit(1);
    const slug = cat?.slug.toLowerCase();
    if (!slug || (body.categorySlug && String(body.categorySlug).toLowerCase() !== slug) || !isOfficialMarketplaceCategory("autoparts", slug)) {
      res.status(400).json({ error: "Unknown or inactive category", code: "UNKNOWN_CATEGORY" }); return;
    }
    const item = { ...listing, ...patch };
    const attrs = body.categoryAttributes ?? (listing.categoryId === id ? listing.categoryAttributes : {});
    const validated = validateMarketplaceCategoryForm({
      module: "autoparts", purpose: "publish", categorySlug: slug,
      attributes: {
        ...attrs, title: item.title, productName: item.title, description: item.description ?? "",
        brand: item.brand ?? undefined, condition: item.condition, currency: item.currency,
        priceMinor: item.priceMinor, quantity: item.quantity, stock: item.quantity, oemReference: item.oem ?? undefined,
      },
      allowedCurrencies: allowedAutopartsCurrencies(store.country),
    });
    if (!validated.ok) {
      res.status(400).json({ error: "Invalid autoparts category form", code: "CATEGORY_FORM_INVALID", details: validated.errors }); return;
    }
    patch.categoryId = id;
    patch.categorySlug = slug;
    patch.categoryAttributes = validated.attributes;
    patch.formSchemaVersion = validated.schemaVersion;
  }
  const fitmentNote = String(body.fitmentNotes ?? body.compatibilityNotes ?? "").trim();
  if (fitmentNote) {
    const base = String(patch.description ?? listing.description ?? "").trim();
    const line = `Fitment: ${fitmentNote}`.slice(0, 4000);
    patch.description = base.includes(line) ? base : [base, line].filter(Boolean).join("\n\n").slice(0, 4000);
  }
  if (body.status === "unpublished" && listing.status === "published") {
    if (canTransitionAutopartsListing(listing.status, "unpublished")) {
      patch.status = "unpublished";
    }
  }

  const updatedRaw = await db.transaction(async (tx) => {
    if (patch.quantity != null) {
      await tx.select({ id: autopartsListingsTable.id }).from(autopartsListingsTable)
        .where(eq(autopartsListingsTable.id, listing.id)).for("update");
      if (patch.quantity < await reservedAutopartsUnits(tx, listing.id)) return null;
    }
    const [updated] = await tx.update(autopartsListingsTable).set(patch)
      .where(eq(autopartsListingsTable.id, listing.id)).returning();
    return updated;
  });
  if (!updatedRaw) {
    res.status(409).json({ error: "STOCK_RESERVED" });
    return;
  }
  const updated = await rememberListingIdentifiers(updatedRaw, req.userId!, {
    barcode: body.barcode || body.gtin || body.upc || body.ean,
    oem: body.oem ?? body.oemNumber ?? updatedRaw.oem,
  });

  res.json({ listing: shapeListing(updated) });
});

router.post("/autoparts/listings/:id/publish", requireAutopartsAuthAccess, requireNotRestricted, requireSellerModule, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [listing] = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, id))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  const store = await assertStoreOwner(listing.storeId, req.userId!);
  if (!store) {
    res.status(403).json({ error: "Not authorized for this listing" });
    return;
  }

  const gate = canPublishListing({
    storeStatus: store.status,
    title: listing.title,
    priceMinor: listing.priceMinor,
    quantity: listing.quantity,
    photos: listing.photos as string[],
    categoryId: listing.categoryId,
    condition: listing.condition,
    currentStatus: listing.status,
  });
  if (!gate.ok) {
    res.status(400).json({ error: gate.reason });
    return;
  }

  const [updated] = await db
    .update(autopartsListingsTable)
    .set({
      status: "published",
      publishedAt: new Date(),
      updatedAt: new Date(),
      country: store.country,
      city: store.city,
      ...startAutopartsListingReviewClockFields(),
    })
    .where(eq(autopartsListingsTable.id, listing.id))
    .returning();

  // Free trial begins on first published product — never at store registration.
  if (sellerSubscriptionsEnabled() && !store.subscriptionTrialStartedAt) {
    const trialStart = new Date();
    const graceEnd = new Date(
      trialStart.getTime() +
        (AUTOPARTS_SUBSCRIPTION.freeTrialDays + AUTOPARTS_SUBSCRIPTION.paymentGraceDays) *
          24 *
          60 *
          60 *
          1000,
    );
    await db
      .update(autopartsStoresTable)
      .set({
        subscriptionTrialStartedAt: trialStart,
        subscriptionGraceEndsAt: graceEnd,
        subscriptionPlan: "free_trial",
        updatedAt: new Date(),
      })
      .where(eq(autopartsStoresTable.id, store.id));
  }

  await writeAudit({
    actorId: req.userId!,
    action: "listing_published",
    entityType: "listing",
    entityId: listing.id,
  });

  res.json({ listing: shapeListing(updated) });
});

router.get("/autoparts/listings/:id", optionalAuth, requireAutopartsAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [listing] = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, id))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const [store] = await db
    .select()
    .from(autopartsStoresTable)
    .where(eq(autopartsStoresTable.id, listing.storeId))
    .limit(1);

  const isOwner = store && Number(store.ownerId) === Number(req.userId);
  const isStaff = canAccessAutopartsStaff(req.user) || hasRole(req.user, "moderator");
  if (!isOwner && !isStaff && !isPublicAutopartsListing(listing, store)) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  if (listing.status !== "published" && !isOwner && !isStaff) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  // Country isolation on direct ID lookup (profile country wins; guests must select).
  if (!isOwner && !isStaff) {
    const country = storeCountry(req.userId ? req.user?.country : trustedAutopartsCountry(req));
    if (!country) {
      res.status(400).json({
        code: "COUNTRY_REQUIRED",
        error: req.userId
          ? "Your account country is required to view this listing."
          : "Select a marketplace country.",
      });
      return;
    }
    if (!matchesCatalogCountry([country], listing.country || store?.country || null)) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
  }

  if (!isOwner && isStaff && req.user && !matchesCatalogCountry(selectedCatalogCountries(req.user, req.query.country), listing.country || store?.country || null)) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  let catalog = null;
  if (listing.catalogProductId) {
    const [p] = await db
      .select()
      .from(autopartsCatalogProductsTable)
      .where(eq(autopartsCatalogProductsTable.id, listing.catalogProductId))
      .limit(1);
    catalog = p ?? null;
  }

  const fitment = listing.catalogProductId
    ? await db
        .select()
        .from(autopartsFitmentTable)
        .where(eq(autopartsFitmentTable.catalogProductId, listing.catalogProductId))
        .limit(50)
    : [];

  res.json({
    listing: shapeListing(listing),
    store: store
      ? (isOwner || isStaff ? shapeOwnerStore(store) : shapePublicStore(store))
      : null,
    catalog,
    fitment,
  });
});

/* ─── Product search ─────────────────────────────────────────────────────── */

router.get("/autoparts/products/search", optionalAuth, requireAutopartsAccess, async (req, res): Promise<void> => {
  const q = String(req.query.q ?? "").trim().slice(0, 120);
  const oem = normalizeIdentifier(String(req.query.oem ?? ""));
  const barcode = normalizeIdentifier(String(req.query.barcode ?? ""));
  const brand = String(req.query.brand ?? "").trim().slice(0, 80);
  const categorySlug = String(
    req.query.category ?? req.query.c ?? req.query.categorySlug ?? "",
  )
    .trim()
    .slice(0, 80)
    .toLowerCase();
  const categoryIdRaw = Number(req.query.categoryId ?? NaN);
  const vehicleMake = String(req.query.vehicleMake ?? req.query.make ?? "").trim().slice(0, 80);
  const vehicleModel = String(req.query.vehicleModel ?? req.query.model ?? "").trim().slice(0, 80);
  const vehicleYearRaw = Number(req.query.vehicleYear ?? req.query.year ?? NaN);
  const vehicleYear = Number.isFinite(vehicleYearRaw) ? Math.floor(vehicleYearRaw) : null;
  const storeId = Number(req.query.storeId ?? NaN);
  const categoryIdNumeric = Number(req.query.categoryId ?? NaN);
  const browse = resolveAutopartsBrowseCountry(req);
  const country = browse.country;
  if (!country && !browse.allCountries) { res.status(400).json({ error: "COUNTRY_REQUIRED" }); return; }
  const limit = Math.min(40, Math.max(1, Number(req.query.limit) || 20));
  const offsetRaw = Number(req.query.offset ?? 0);
  const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0;

  await ensureAutopartsCategories();
  let categoryId: number | null =
    Number.isFinite(categoryIdNumeric) && categoryIdNumeric > 0
      ? Math.floor(categoryIdNumeric)
      : null;
  if (categoryId == null && categorySlug) {
    const [cat] = await db
      .select({ id: autopartsCategoriesTable.id })
      .from(autopartsCategoriesTable)
      .where(sql`lower(${autopartsCategoriesTable.slug}) = ${categorySlug}`)
      .limit(1);
    categoryId = cat?.id ?? null;
    if (categoryId == null) { res.json({catalog:[],listings:[],categorySlug,pagination:{limit,offset,hasMore:false},empty:true}); return; }
  }

  const catalogConds = [];
  if (q) {
    catalogConds.push(
      or(
        ilike(autopartsCatalogProductsTable.canonicalName, `%${q}%`),
        ilike(autopartsCatalogProductsTable.brand, `%${q}%`),
        ilike(autopartsCatalogProductsTable.description, `%${q}%`),
      )!,
    );
  }
  if (brand) {
    catalogConds.push(ilike(autopartsCatalogProductsTable.brand, `%${brand}%`));
  }
  if (categoryId != null) {
    catalogConds.push(eq(autopartsCatalogProductsTable.categoryId, categoryId));
  }

  let catalogHits: (typeof autopartsCatalogProductsTable.$inferSelect)[] = [];
  if (barcode || oem) {
    const value = barcode || oem;
    const idTypeHint = barcode
      ? or(
          eq(autopartsCatalogIdentifiersTable.idType, "barcode"),
          eq(autopartsCatalogIdentifiersTable.idType, "gtin"),
          eq(autopartsCatalogIdentifiersTable.idType, "upc"),
          eq(autopartsCatalogIdentifiersTable.idType, "ean"),
        )
      : or(
          eq(autopartsCatalogIdentifiersTable.idType, "oem"),
          eq(autopartsCatalogIdentifiersTable.idType, "mpn"),
        );
    const ids = await db
      .select({
        product: autopartsCatalogProductsTable,
      })
      .from(autopartsCatalogIdentifiersTable)
      .innerJoin(
        autopartsCatalogProductsTable,
        eq(autopartsCatalogProductsTable.id, autopartsCatalogIdentifiersTable.catalogProductId),
      )
      .where(and(eq(autopartsCatalogIdentifiersTable.value, value), idTypeHint!))
      .limit(20);
    catalogHits = ids.map((r) => r.product);
  } else if (catalogConds.length) {
    catalogHits = await db
      .select()
      .from(autopartsCatalogProductsTable)
      .where(and(...catalogConds))
      .orderBy(desc(autopartsCatalogProductsTable.updatedAt))
      .limit(40);
  }

  const listingConds = [
    eq(autopartsListingsTable.status, "published"),
    eq(autopartsListingsTable.reviewStatus, "approved"),
    sql`lower(${autopartsStoresTable.status}) = 'approved'`,
  ];
  if (req.user && (req.user.isAdmin || req.user.isSuperAdmin)) {
    const staffScope = catalogFilter("autoparts_listings", catalogCountries(req.user));
    if (staffScope) listingConds.push(staffScope);
  }
  if (country) {
    listingConds.push(marketplaceCountrySqlCondition(autopartsListingsTable.country, canonicalizeMarketplaceCountry(country) || country));
  }
  if (q) {
    listingConds.push(
      or(
        ilike(autopartsListingsTable.title, `%${q}%`),
        ilike(autopartsListingsTable.brand, `%${q}%`),
        ilike(autopartsListingsTable.oem, `%${q}%`),
        ilike(autopartsListingsTable.description, `%${q}%`),
      )!,
    );
  }
  if (oem) {
    listingConds.push(eq(autopartsListingsTable.oem, oem));
  }
  if (brand) {
    listingConds.push(ilike(autopartsListingsTable.brand, `%${brand}%`));
  }
  if (Number.isFinite(storeId) && storeId > 0) {
    listingConds.push(eq(autopartsListingsTable.storeId, storeId));
  }
  if (categoryId != null) {
    listingConds.push(eq(autopartsListingsTable.categoryId, categoryId));
  }
  // Require all supplied vehicle fields on the same seller-verified record.
  // Correlated EXISTS — no artificial 80-row prefilter that drops eligible parts.
  const engine = String(req.query.vehicleEngine ?? req.query.engine ?? "").trim().slice(0, 120);
  const trim = String(req.query.vehicleTrim ?? req.query.trim ?? "").trim().slice(0, 120);
  if (req.query.listingId != null) {
    const targetId = Number(req.query.listingId);
    if (!Number.isSafeInteger(targetId) || targetId < 1) {
      res.status(400).json({ error: "Invalid listing" });
      return;
    }
    listingConds.push(eq(autopartsListingsTable.id, targetId));
  }
  const vehicleFilter = Boolean(vehicleMake || vehicleModel || vehicleYear != null || engine || trim);
  if (vehicleFilter) {
    const fitConds = [
      eq(autopartsFitmentTable.status, "verified"),
      sql`${autopartsFitmentTable.catalogProductId} = ${autopartsListingsTable.catalogProductId}`,
    ];
    if (vehicleMake) {
      fitConds.push(
        sql`lower(trim(${autopartsFitmentTable.make})) = lower(trim(${vehicleMake}))`,
      );
    }
    if (vehicleModel) {
      fitConds.push(
        sql`lower(trim(${autopartsFitmentTable.model})) = lower(trim(${vehicleModel}))`,
      );
    }
    if (vehicleYear != null) {
      fitConds.push(
        and(
          sql`(${autopartsFitmentTable.yearFrom} IS NULL OR ${autopartsFitmentTable.yearFrom} <= ${vehicleYear})`,
          sql`(${autopartsFitmentTable.yearTo} IS NULL OR ${autopartsFitmentTable.yearTo} >= ${vehicleYear})`,
        )!,
      );
    }
    if (engine) fitConds.push(sql`lower(trim(${autopartsFitmentTable.engine})) = lower(${engine}::text)`);
    if (trim) fitConds.push(sql`lower(trim(${autopartsFitmentTable.trim})) = lower(${trim}::text)`);
    listingConds.push(
      sql`exists (${db
        .select({ id: autopartsFitmentTable.id })
        .from(autopartsFitmentTable)
        .where(and(...fitConds))})`,
    );
  }
  if (barcode) {
    const catalogIds = catalogHits.map((row) => row.id).filter(Boolean);
    if (catalogIds.length) {
      listingConds.push(
        sql`${autopartsListingsTable.catalogProductId} IN (${sql.join(
          catalogIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      );
    } else {
      listingConds.push(sql`false`);
    }
  }

  // Empty filters browse recent published parts. Vehicle and barcode searches stay exact.
  const listings = await db
    .select({ listing: autopartsListingsTable, store: autopartsStoresTable })
    .from(autopartsListingsTable)
    .innerJoin(autopartsStoresTable, eq(autopartsStoresTable.id, autopartsListingsTable.storeId))
    .where(and(...listingConds))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(limit)
    .offset(offset);

  const hasMore = listings.length === limit;

  res.json({
    catalog: catalogHits,
    listings: listings.map((r) => ({
      ...shapeListing(r.listing),
      store: shapePublicStore(r.store),
    })),
    categoryId,
    categorySlug: categorySlug || null,
    pagination: { limit, offset, hasMore },
    // Empty results are expected until merchants register — never fabricate.
    empty: catalogHits.length === 0 && listings.length === 0,
  });
});

/* ─── Garage vehicles CRUD ───────────────────────────────────────────────── */

router.get("/autoparts/garage", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(autopartsGarageVehiclesTable)
    .where(eq(autopartsGarageVehiclesTable.userId, req.userId!))
    .orderBy(desc(autopartsGarageVehiclesTable.updatedAt));
  res.json({ vehicles: rows });
});

router.post("/autoparts/garage", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const body = req.body || {};
  const parsed = garageFields(body, true);
  if ("error" in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const [vehicle] = await db
    .insert(autopartsGarageVehiclesTable)
    .values({
      userId: req.userId!,
      ...parsed.fields,
      make: parsed.fields.make!,
      model: parsed.fields.model!,
      engine: body.engine ? String(body.engine).slice(0, 80) : null,
      trim: body.trim ? String(body.trim).slice(0, 80) : null,
      transmission: body.transmission ? String(body.transmission).slice(0, 80) : null,
      drivetrain: body.drivetrain ? String(body.drivetrain).slice(0, 80) : null,
      nickname: body.nickname ? String(body.nickname).slice(0, 80) : null,
    })
    .returning();
  res.status(201).json({ vehicle });
});

router.patch("/autoparts/garage/:id", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [row] = await db
    .select()
    .from(autopartsGarageVehiclesTable)
    .where(and(eq(autopartsGarageVehiclesTable.id, id), eq(autopartsGarageVehiclesTable.userId, req.userId!)))
    .limit(1);
  if (!row) {
    res.status(404).json({ error: "Vehicle not found" });
    return;
  }
  const body = req.body || {};
  const parsed = garageFields(body, false);
  if ("error" in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const patch: Partial<typeof autopartsGarageVehiclesTable.$inferInsert> = { ...parsed.fields, updatedAt: new Date() };
  if (body.engine != null) patch.engine = String(body.engine).slice(0, 80);
  if (body.trim != null) patch.trim = String(body.trim).slice(0, 80);
  if (body.transmission != null) patch.transmission = String(body.transmission).slice(0, 80);
  if (body.drivetrain != null) patch.drivetrain = String(body.drivetrain).slice(0, 80);
  if (body.nickname != null) patch.nickname = String(body.nickname).slice(0, 80);
  const [updated] = await db
    .update(autopartsGarageVehiclesTable)
    .set(patch)
    .where(eq(autopartsGarageVehiclesTable.id, id))
    .returning();
  res.json({ vehicle: updated });
});

router.delete("/autoparts/garage/:id", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const deleted = await db
    .delete(autopartsGarageVehiclesTable)
    .where(and(eq(autopartsGarageVehiclesTable.id, id), eq(autopartsGarageVehiclesTable.userId, req.userId!)))
    .returning({ id: autopartsGarageVehiclesTable.id });
  if (!deleted.length) {
    res.status(404).json({ error: "Vehicle not found" });
    return;
  }
  res.json({ ok: true, id });
});

/* ─── Part requests + offers ─────────────────────────────────────────────── */

router.post("/autoparts/part-requests", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body || {};
  const title = String(body.title || "").trim().slice(0, 200);
  if (!title) {
    res.status(400).json({ error: "title is required" });
    return;
  }
  const [row] = await db
    .insert(autopartsPartRequestsTable)
    .values({
      userId: req.userId!,
      garageVehicleId: body.garageVehicleId ? Number(body.garageVehicleId) : null,
      title,
      description: String(body.description || "").slice(0, 4000),
      oem: (body.oem ?? body.oemNumber)
        ? normalizeIdentifier(String(body.oem ?? body.oemNumber)).slice(0, 80)
        : null,
      brand: body.brand ? String(body.brand).slice(0, 120) : null,
      categoryId: body.categoryId ? Number(body.categoryId) : null,
      make: (body.make ?? body.vehicleMake) ? String(body.make ?? body.vehicleMake).slice(0, 80) : null,
      model: (body.model ?? body.vehicleModel) ? String(body.model ?? body.vehicleModel).slice(0, 80) : null,
      year: (body.year ?? body.vehicleYear) != null && Number.isFinite(Number(body.year ?? body.vehicleYear))
        ? Number(body.year ?? body.vehicleYear)
        : null,
      country: normalizeCountry(body.country || req.user?.country) || null,
      city: body.city ? String(body.city).slice(0, 80) : null,
      photos: Array.isArray(body.photos) ? body.photos.map(String).slice(0, 10) : [],
      status: "open",
    })
    .returning();
  res.status(201).json({ request: row });
});

router.get("/autoparts/part-requests/me", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(autopartsPartRequestsTable)
    .where(eq(autopartsPartRequestsTable.userId, req.userId!))
    .orderBy(desc(autopartsPartRequestsTable.createdAt))
    .limit(100);
  res.json({
    requests: rows.map((row) => ({
      ...row,
      vehicleMake: row.make,
      vehicleModel: row.model,
      vehicleYear: row.year,
      oemNumber: row.oem,
    })),
  });
});

router.get("/autoparts/part-requests", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  // Merchants browse open requests in their country
  const store = await getOwnedStore(req.userId!);
  const country = normalizeCountry(String(req.query.country ?? store?.country ?? req.user?.country ?? ""));
  const conds = [eq(autopartsPartRequestsTable.status, "open")];
  if (country) {
    conds.push(sql`lower(${autopartsPartRequestsTable.country}) = lower(${country})`);
  }
  const rows = await db
    .select()
    .from(autopartsPartRequestsTable)
    .where(and(...conds))
    .orderBy(desc(autopartsPartRequestsTable.createdAt))
    .limit(100);
  res.json({
    requests: rows.map((row) => ({
      ...row,
      vehicleMake: row.make,
      vehicleModel: row.model,
      vehicleYear: row.year,
      oemNumber: row.oem,
    })),
    country: country || null,
  });
});

router.post("/autoparts/part-requests/:id/offers", requireAutopartsAuthAccess, requireNotRestricted, requireSellerModule, async (req, res): Promise<void> => {
  const requestId = Number(req.params.id);
  const store = await getOwnedStore(req.userId!);
  if (!store || store.status !== "approved") {
    res.status(403).json({ error: "Approved store required to offer parts" });
    return;
  }
  const [request] = await db
    .select()
    .from(autopartsPartRequestsTable)
    .where(eq(autopartsPartRequestsTable.id, requestId))
    .limit(1);
  if (!request || request.status !== "open") {
    res.status(404).json({ error: "Open part request not found" });
    return;
  }

  const body = req.body || {};
  const currency = String(body.currency || "USD").toUpperCase().slice(0, 8);
  const priceMinor =
    body.priceMinor != null
      ? Math.round(Number(body.priceMinor))
      : body.price != null
        ? toMinorUnits(Number(body.price), currency)
        : null;
  if (!allowedAutopartsCurrencies(store.country).includes(currency)
      || (priceMinor != null && (!Number.isSafeInteger(priceMinor) || priceMinor < 1 || priceMinor > 2147483647))) {
    res.status(422).json({ error: "Invalid offer currency or price" });
    return;
  }
  if (body.listingId != null) {
    const [item] = await db.select().from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.id, Number(body.listingId)));
    if (!item || item.storeId !== store.id || item.currency !== currency || !isPublicAutopartsListing(item, store)) {
      res.status(422).json({ error: "Invalid offer listing or currency" });
      return;
    }
  }
  const offer = await db.transaction(async (tx) => {
    const [open] = await tx.select().from(autopartsPartRequestsTable)
      .where(eq(autopartsPartRequestsTable.id, requestId)).for("update");
    if (!open || open.status !== "open" || open.userId === store.ownerId) return null;
    const [offer] = await tx
      .insert(autopartsPartOffersTable)
      .values({
        requestId,
        storeId: store.id,
        merchantId: req.userId!,
        listingId: body.listingId ? Number(body.listingId) : null,
        message: String(body.message || "").slice(0, 2000),
        priceMinor,
        currency,
        status: "pending",
      })
      .returning();
    return offer;
  });
  if (!offer) {
    res.status(409).json({ error: "Request unavailable" });
    return;
  }

  await safeNotify({ userId: request.userId, actorId: store.ownerId, type: "autoparts_offer",
    referenceId: request.id, message: `Auto Parts · Ou resevwa yon òf pou demann #${request.id}.` }, req.log);
  res.status(201).json({ offer });
});

router.get("/autoparts/part-requests/:id/offers", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const requestId = Number(req.params.id);
  const [request] = await db
    .select()
    .from(autopartsPartRequestsTable)
    .where(eq(autopartsPartRequestsTable.id, requestId))
    .limit(1);
  if (!request) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const store = await getOwnedStore(req.userId!);
  const isOwner = request.userId === req.userId;
  const isMerchant = !!store;
  const isStaff = canAccessAutopartsStaff(req.user) || hasRole(req.user, "moderator");
  if (!isOwner && !isMerchant && !isStaff) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const offers = await db
    .select()
    .from(autopartsPartOffersTable)
    .where(eq(autopartsPartOffersTable.requestId, requestId))
    .orderBy(desc(autopartsPartOffersTable.createdAt));
  res.json({ request, offers });
});

/* ─── Admin ──────────────────────────────────────────────────────────────── */

router.get("/autoparts/admin/metrics", requireAdminOrModerator, async (req, res): Promise<void> => {
  const countries = selectedCatalogCountries(req.user!, req.query.country);
  const [storeCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      approved: sql<number>`count(*) FILTER (WHERE status = 'approved')::int`,
      submitted: sql<number>`count(*) FILTER (WHERE status IN ('submitted', 'under_review'))::int`,
      suspended: sql<number>`count(*) FILTER (WHERE status = 'suspended')::int`,
    })
    .from(autopartsStoresTable).where(catalogFilter("autoparts_stores", countries));

  const [listingCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      published: sql<number>`count(*) FILTER (WHERE status = 'published')::int`,
    })
    .from(autopartsListingsTable).where(catalogFilter("autoparts_listings", countries));

  const [catalogCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      unverified: sql<number>`count(*) FILTER (WHERE verification_status = 'unverified')::int`,
    })
    .from(autopartsCatalogProductsTable).where(autoCatalogFilter(countries));

  res.json({
    stores: storeCounts,
    listings: listingCounts,
    catalog: catalogCounts,
    publicLaunch: AUTOPARTS_PUBLIC_LAUNCH,
    statuses: AUTOPARTS_STORE_STATUSES,
  });
});

router.get("/autoparts/admin/stores", requireAdminOrModerator, async (req, res): Promise<void> => {
  const status = String(req.query.status || "").trim();
  const country = normalizeCountry(String(req.query.country || ""));
  const conds = [];
  if (status) conds.push(eq(autopartsStoresTable.status, status));
  if (country) conds.push(marketplaceCountrySqlCondition(autopartsStoresTable.country, canonicalizeMarketplaceCountry(country) || country));

  const rows = await db
    .select()
    .from(autopartsStoresTable)
    .where(and(catalogFilter("autoparts_stores", selectedCatalogCountries(req.user!, req.query.country)), ...conds))
    .orderBy(desc(autopartsStoresTable.updatedAt))
    .limit(200);

  const { withOwnerPreviews } = await import("../lib/adminPreviews");
  res.json({ stores: await withOwnerPreviews(rows) });
});

router.post("/autoparts/admin/stores/:id/review", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [store] = await db.select().from(autopartsStoresTable).where(eq(autopartsStoresTable.id, id)).limit(1);
  if (!store) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const decision = String(req.body?.decision || req.body?.action || "").trim().toLowerCase();
  const notes = String(req.body?.notes || req.body?.reason || "").slice(0, 2000);
  const patch: Partial<typeof autopartsStoresTable.$inferInsert> = {
    updatedAt: new Date(),
    adminNotes: notes || store.adminNotes,
  };

  switch (decision) {
    case "approve": {
      const approved = approveModuleReviewFields();
      patch.status = "approved";
      patch.verified = true;
      patch.verifiedAt = approved.publishedAt;
      patch.publishedAt = approved.publishedAt;
      patch.suspendedAt = null;
      patch.suspensionReason = null;
      patch.rejectionReason = approved.rejectionReason;
      patch.rejectedAt = approved.rejectedAt;
      patch.rejectedBy = approved.rejectedBy;
      patch.autoApproveAt = approved.autoApproveAt;
      break;
    }
    case "reject":
      Object.assign(
        patch,
        rejectModuleReviewFields({
          reason: notes || "Rejected",
          rejectedBy: req.userId!,
        }),
      );
      break;
    case "additional_info":
      patch.status = "additional_info_required";
      break;
    case "under_review":
      patch.status = "under_review";
      break;
    case "suspend":
      patch.status = "suspended";
      patch.suspendedAt = new Date();
      patch.suspensionReason = notes || "Suspended by admin";
      break;
    case "reactivate":
      patch.status = "approved";
      patch.publishedAt = store.publishedAt ?? new Date();
      patch.suspendedAt = null;
      patch.suspensionReason = null;
      break;
    default:
      res.status(400).json({
        error: "Invalid decision",
        allowed: ["approve", "reject", "additional_info", "under_review", "suspend", "reactivate"],
      });
      return;
  }

  const [updated] = await db
    .update(autopartsStoresTable)
    .set(patch)
    .where(eq(autopartsStoresTable.id, id))
    .returning();

  // Unpublish listings when suspended
  if (decision === "suspend") {
    await db
      .update(autopartsListingsTable)
      .set({ status: "unpublished", updatedAt: new Date() })
      .where(and(eq(autopartsListingsTable.storeId, id), eq(autopartsListingsTable.status, "published")));
  }

  await writeAudit({
    actorId: req.userId!,
    action: `admin_${decision}`,
    entityType: "store",
    entityId: id,
    meta: { notes },
  });
  await logAdminAction(req, {
    actionType: `autoparts_store_${decision}`,
    actionCategory: "moderation",
    description: `AutoParts store #${id} (${updated.name}) -> ${decision}`,
    targetType: "autoparts_store",
    targetId: id,
    targetName: updated.name,
    beforeState: { status: store.status },
    afterState: { status: updated.status },
    riskLevel: decision === "suspend" ? "high" : "medium",
  });

  res.json({ store: shapeOwnerStore(updated) });
});

router.post("/autoparts/admin/listings/:id/review", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [listing] = await db
    .select()
    .from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, id))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const decision = String(req.body?.decision || req.body?.action || "").trim().toLowerCase();
  const notes = String(req.body?.notes || req.body?.reason || "").slice(0, 2000);
  const patch: Partial<typeof autopartsListingsTable.$inferInsert> = {
    updatedAt: new Date(),
  };

  switch (decision) {
    case "approve":
      Object.assign(patch, approveModuleReviewFields());
      break;
    case "reject":
      Object.assign(
        patch,
        rejectModuleReviewFields({
          reason: notes || "Rejected",
          rejectedBy: req.userId!,
        }),
      );
      break;
    default:
      res.status(400).json({ error: "Invalid decision", allowed: ["approve", "reject"] });
      return;
  }

  const [updated] = await db
    .update(autopartsListingsTable)
    .set(patch)
    .where(eq(autopartsListingsTable.id, id))
    .returning();

  await writeAudit({
    actorId: req.userId!,
    action: `admin_listing_${decision}`,
    entityType: "listing",
    entityId: id,
    meta: { notes },
  });
  await logAdminAction(req, {
    actionType: `autoparts_listing_${decision}`,
    actionCategory: "listing",
    description: `AutoParts listing #${id} (${updated.title}) -> ${decision}`,
    targetType: "autoparts_listing",
    targetId: id,
    targetName: updated.title,
    afterState: { status: updated.status },
    riskLevel: "medium",
  });

  res.json({ listing: shapeListing(updated) });
});

router.post("/autoparts/admin/stores/:id/suspend", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  req.body = { ...(req.body || {}), decision: "suspend" };
  // Delegate to review handler by reusing logic via redirect-style call
  const id = Number(req.params.id);
  const notes = String(req.body?.notes || req.body?.reason || "Suspended by admin").slice(0, 2000);
  const [store] = await db.select().from(autopartsStoresTable).where(eq(autopartsStoresTable.id, id)).limit(1);
  if (!store) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const [updated] = await db
    .update(autopartsStoresTable)
    .set({
      status: "suspended",
      suspendedAt: new Date(),
      suspensionReason: notes,
      updatedAt: new Date(),
    })
    .where(eq(autopartsStoresTable.id, id))
    .returning();
  await db
    .update(autopartsListingsTable)
    .set({ status: "unpublished", updatedAt: new Date() })
    .where(and(eq(autopartsListingsTable.storeId, id), eq(autopartsListingsTable.status, "published")));
  await writeAudit({
    actorId: req.userId!,
    action: "admin_suspend",
    entityType: "store",
    entityId: id,
    meta: { notes },
  });
  await logAdminAction(req, {
    actionType: "autoparts_store_suspend",
    actionCategory: "moderation",
    description: `Suspended AutoParts store #${id} (${updated.name}): ${notes}`,
    targetType: "autoparts_store",
    targetId: id,
    targetName: updated.name,
    beforeState: { status: store.status },
    afterState: { status: "suspended" },
    riskLevel: "high",
  });
  res.json({ store: shapeOwnerStore(updated) });
});

router.get("/autoparts/admin/catalog", requireAdminOrModerator, async (req, res): Promise<void> => {
  const status = String(req.query.verificationStatus || req.query.status || "").trim();
  const conds = status ? [eq(autopartsCatalogProductsTable.verificationStatus, status)] : [];
  const rows = await db
    .select()
    .from(autopartsCatalogProductsTable)
    .where(and(autoCatalogFilter(selectedCatalogCountries(req.user!, req.query.country)), ...conds))
    .orderBy(desc(autopartsCatalogProductsTable.updatedAt))
    .limit(200);
  res.json({ products: rows });
});

router.post("/autoparts/admin/catalog/:id/moderate", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [product] = await db
    .select()
    .from(autopartsCatalogProductsTable)
    .where(eq(autopartsCatalogProductsTable.id, id))
    .limit(1);
  if (!product) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const decision = String(req.body?.decision || "").trim().toLowerCase();
  let verificationStatus = product.verificationStatus;
  if (decision === "verify" || decision === "approve") verificationStatus = "verified";
  else if (decision === "reject") verificationStatus = "rejected";
  else if (decision === "pending") verificationStatus = "pending";
  else {
    res.status(400).json({ error: "Invalid decision", allowed: ["verify", "approve", "reject", "pending"] });
    return;
  }

  const [updated] = await db
    .update(autopartsCatalogProductsTable)
    .set({ verificationStatus, updatedAt: new Date() })
    .where(eq(autopartsCatalogProductsTable.id, id))
    .returning();

  await writeAudit({
    actorId: req.userId!,
    action: `catalog_${decision}`,
    entityType: "catalog_product",
    entityId: id,
  });
  await logAdminAction(req, {
    actionType: `autoparts_catalog_${decision}`,
    actionCategory: "moderation",
    description: `AutoParts catalog #${id} -> ${verificationStatus}`,
    targetType: "autoparts_catalog",
    targetId: id,
    afterState: { verificationStatus },
    riskLevel: "low",
  });

  res.json({ product: updated });
});

router.get("/autoparts/admin/control-center-module", requireAdminOrModerator, async (_req, res) => {
  res.json({
    module: "autoparts",
    title: "Flexa Auto Parts",
    publicLaunch: AUTOPARTS_PUBLIC_LAUNCH,
    hrefs: {
      stores: "/autoparts/admin/stores",
      metrics: "/autoparts/admin/metrics",
      catalog: "/autoparts/admin/catalog",
    },
  });
});

// Super-admin can force-seed categories
router.post("/autoparts/admin/seed-categories", requireAuth, requireSuperAdmin, async (_req, res): Promise<void> => {
  await ensureAutopartsCategories();
  const rows = await db.select().from(autopartsCategoriesTable).orderBy(asc(autopartsCategoriesTable.sortOrder));
  res.json({ categories: rows, seeded: true });
});

/**
 * Create / reuse Auto Parts Market chat (conversationType=autoparts).
 * Resolves seller from the Autoparts store owner — never marketplace listing IDs.
 * Seeds a durable product card once per listing in the conversation.
 */
router.post(
  "/autoparts/conversations",
  requireAutopartsAuthAccess,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const buyerId = req.userId!;
    const listingId = Number(req.body?.listingId);
    const claimedSellerId = req.body?.sellerId != null ? Number(req.body.sellerId) : null;

    if (!Number.isFinite(listingId) || listingId <= 0) {
      res.status(400).json({ error: "listingId is required" });
      return;
    }

    const [listing] = await db
      .select()
      .from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.id, listingId))
      .limit(1);
    if (!listing) {
      res.status(404).json({ error: "Product not found" });
      return;
    }

    const [store] = await db
      .select()
      .from(autopartsStoresTable)
      .where(eq(autopartsStoresTable.id, listing.storeId))
      .limit(1);
    if (!store) {
      res.status(404).json({ error: "Store not found" });
      return;
    }

    const sellerId = store.ownerId;
    if (!Number.isFinite(sellerId) || sellerId <= 0) {
      res.status(400).json({ error: "Invalid seller" });
      return;
    }
    if (claimedSellerId != null && claimedSellerId !== sellerId) {
      res.status(400).json({ error: "Seller does not own this product" });
      return;
    }

    const isStaff = canAccessAutopartsStaff(req.user) || hasRole(req.user, "moderator");
    if (buyerId === sellerId) {
      res.status(400).json({ error: "Cannot chat with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
      return;
    }

    if (store.status === "suspended") {
      res.status(400).json({ error: "This store is suspended and cannot receive messages" });
      return;
    }
    if (store.status !== "approved" && !isStaff) {
      res.status(400).json({ error: "Store is not eligible for messaging" });
      return;
    }
    if (!isStaff && !isPublicAutopartsListing(listing, store)) {
      res.status(404).json({ error: "Product not found" });
      return;
    }

    const buyerCountry = storeCountry(req.user?.country ?? null);
    const listingCountry = storeCountry(listing.country || store.country);
    if (
      !isStaff &&
      (!buyerCountry || !listingCountry || !matchesCatalogCountry([buyerCountry], listingCountry))
    ) {
      res.status(400).json({
        error: "Chat blocked: product is not available in your account country",
      });
      return;
    }

    const photos = Array.isArray(listing.photos) ? (listing.photos as string[]) : [];
    const card = buildAutopartsCardPayload({
      listingId: listing.id,
      storeId: store.id,
      title: listing.title,
      image: photos[0] ?? null,
      price: fromMinorUnits(listing.priceMinor, listing.currency),
      currency: listing.currency,
      brand: listing.brand,
      oem: listing.oem,
      condition: listing.condition,
      storeName: store.name,
    });
    const cardContent = serializeAutopartsCard(card);
    const preview = autopartsCardPreview(card);
    const clientMessageId = autopartsCardClientMessageId(listing.id);

    // Prefer exact listing match; fall back to unique index race handling.
    const [open] = await db
      .select()
      .from(conversationsTable)
      .where(
        and(
          eq(conversationsTable.buyerId, buyerId),
          eq(conversationsTable.sellerId, sellerId),
          eq(conversationsTable.conversationType, "autoparts"),
          eq(conversationsTable.autopartsListingId, listing.id),
        ),
      )
      .orderBy(desc(conversationsTable.lastMessageAt))
      .limit(1);

    let conversationId = open?.id ?? 0;
    let createdConversation = false;

    if (!conversationId) {
      try {
        const [conv] = await db
          .insert(conversationsTable)
          .values({
            listingId: null,
            autopartsListingId: listing.id,
            autopartsStoreId: store.id,
            buyerId,
            sellerId,
            conversationType: "autoparts",
            lastMessage: preview,
            lastMessageAt: new Date(),
          } as any)
          .returning();
        conversationId = conv.id;
        createdConversation = true;
      } catch (err: any) {
        // Concurrent create — unique index on (buyer, seller, listing).
        const [again] = await db
          .select()
          .from(conversationsTable)
          .where(
            and(
              eq(conversationsTable.buyerId, buyerId),
              eq(conversationsTable.sellerId, sellerId),
              eq(conversationsTable.conversationType, "autoparts"),
              eq(conversationsTable.autopartsListingId, listing.id),
            ),
          )
          .limit(1);
        if (!again) {
          res.status(500).json({ error: err?.message || "Could not create conversation" });
          return;
        }
        conversationId = again.id;
      }
    } else if (!open.autopartsStoreId) {
      await db
        .update(conversationsTable)
        .set({ autopartsStoreId: store.id } as any)
        .where(eq(conversationsTable.id, conversationId));
    }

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
              ${messagesTable.messageType} = ${AUTOPARTS_CARD_MESSAGE_TYPE}
              AND ${messagesTable.content} ILIKE ${`%"listingId":${listing.id}%`}
            )
          )`,
        ),
      )
      .limit(1);

    if (existingCard) {
      res.json({
        id: conversationId,
        conversationType: "autoparts",
        listingId: listing.id,
        storeId: store.id,
        sourceLabel: AUTOPARTS_SOURCE_LABEL_EN,
        cardInserted: false,
      });
      return;
    }

    const [msg] = await db
      .insert(messagesTable)
      .values({
        conversationId,
        senderId: buyerId,
        content: cardContent,
        messageType: AUTOPARTS_CARD_MESSAGE_TYPE,
        imageUrl: card.image,
        mediaUrl: card.image,
        clientMessageId,
      })
      .onConflictDoNothing()
      .returning();

    if (!msg) {
      res.json({
        id: conversationId,
        conversationType: "autoparts",
        listingId: listing.id,
        storeId: store.id,
        sourceLabel: AUTOPARTS_SOURCE_LABEL_EN,
        cardInserted: false,
      });
      return;
    }

    await db
      .update(conversationsTable)
      .set({ lastMessage: preview, lastMessageAt: msg.createdAt })
      .where(eq(conversationsTable.id, conversationId));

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

    await writeAudit({
      actorId: buyerId,
      action: "conversation_started",
      entityType: "listing",
      entityId: listing.id,
      meta: { conversationId, sellerId, storeId: store.id },
    });

    res.status(createdConversation ? 201 : 200).json({
      id: conversationId,
      conversationType: "autoparts",
      listingId: listing.id,
      storeId: store.id,
      sourceLabel: AUTOPARTS_SOURCE_LABEL_EN,
      cardInserted: true,
    });
  },
);

/* ─── Pro Max: orders / pay / ship / reviews / favorites / admin ─────────── */

function shapeAutopartsOrder(row: typeof autopartsOrdersTable.$inferSelect) {
  return {
    ...row,
    unitPrice: fromMinorUnits(row.unitPriceMinor, row.currency),
    total: fromMinorUnits(row.totalMinor, row.currency),
  };
}

async function loadAutopartsOrderForActor(orderId: number, userId: number, user: any) {
  const [order] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, orderId))
    .limit(1);
  if (!order) return { error: "Not found" as const, status: 404 as const };
  const staff = canAccessAutopartsStaff(user) || hasRole(user, "moderator");
  if (order.buyerId !== userId && order.sellerId !== userId && !staff) {
    return { error: "Forbidden" as const, status: 403 as const };
  }
  return { order };
}

router.post("/autoparts/orders", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const listingId = Number(body.listingId);
  if (!Number.isFinite(listingId)) {
    res.status(400).json({ error: "listingId is required" });
    return;
  }

  const rawQuantity = body.quantity;
  const quantity =
    rawQuantity === undefined || rawQuantity === null || rawQuantity === ""
      ? 1
      : Number(rawQuantity);
  if (
    (rawQuantity !== undefined
      && rawQuantity !== null
      && rawQuantity !== ""
      && typeof rawQuantity !== "number"
      && typeof rawQuantity !== "string")
    || !Number.isSafeInteger(quantity)
    || quantity < 1
    || quantity > 99
  ) {
    res.status(400).json({ error: "INVALID_AUTOPARTS_QUANTITY" });
    return;
  }

  const checkoutKey = String(body.checkoutKey || "").trim().slice(0, 80);
  if (checkoutKey && !/^[a-zA-Z0-9_.:-]+$/.test(checkoutKey)) {
    res.status(400).json({ error: "INVALID_CHECKOUT_KEY" });
    return;
  }

  // A settled purchase is a historical receipt, independent of today's catalog.
  if (checkoutKey) {
    const o = autopartsOrdersTable;
    const prefix = `[ck:${checkoutKey}]`;
    const [receipt] = await db.select().from(o).where(and(
      eq(o.buyerId, req.userId!), eq(o.listingId, listingId), eq(o.quantity, quantity),
      eq(o.paymentStatus, "paid"), sql`starts_with(${o.buyerNote}, ${prefix})`,
    )).orderBy(desc(o.id)).limit(1);
    if (receipt) {
      res.json({ order: shapeAutopartsOrder(receipt), reused: true });
      return;
    }
  }

  const [listing] = await db.select().from(autopartsListingsTable)
    .where(eq(autopartsListingsTable.id, listingId))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }


  const [store] = await db.select().from(autopartsStoresTable)
    .where(eq(autopartsStoresTable.id, listing.storeId))
    .limit(1);
  if (!store || !isPublicAutopartsListing(listing, store)) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  if (Number(store.ownerId) === Number(req.userId)) {
    res.status(400).json({ error: "Cannot order your own listing" });
    return;
  }

  const listingCountry = normalizeCountry(listing.country || store.country);
  const accountCountry = storeCountry(req.user?.country);
  if (!accountCountry || !matchesCatalogCountry([accountCountry], listingCountry)) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  const fulfillmentMode = resolveAutopartsFulfillmentMode(body.fulfillmentMode, listingCountry);
  if (fulfillmentMode !== "pickup") {
    const addr = String(body.shippingAddress || body.address || "").trim();
    const city = String(body.shippingCity || body.city || "").trim();
    if (!addr || !city) {
      res.status(400).json({ error: "shippingAddress and shippingCity are required for delivery" });
      return;
    }
  }

  const unitPriceMinor = listing.priceMinor;
  const totalMinor = unitPriceMinor * quantity;
  const currency = listing.currency || currencyForAutopartsCountry(listingCountry) || "USD";
  const noteBody = body.buyerNote != null ? String(body.buyerNote).slice(0, 1900) : "";
  const buyerNote = checkoutKey
    ? `[ck:${checkoutKey}]${noteBody}`.slice(0, 2000)
    : (noteBody || null);

  const values = {
    buyerId: req.userId!,
    sellerId: store.ownerId,
    storeId: store.id,
    listingId: listing.id,
    offerId: body.offerId != null ? Number(body.offerId) : null,
    quantity,
    unitPriceMinor,
    totalMinor,
    currency,
    paymentStatus: "unpaid",
    status: "awaiting_payment",
    fulfillmentMode,
    shippingName: body.shippingName != null ? String(body.shippingName).slice(0, 120) : null,
    shippingPhone: body.shippingPhone != null ? String(body.shippingPhone).slice(0, 40) : null,
    shippingCity: body.shippingCity != null || body.city != null
      ? String(body.shippingCity || body.city).slice(0, 120)
      : null,
    shippingAddress: body.shippingAddress != null || body.address != null
      ? String(body.shippingAddress || body.address).slice(0, 500)
      : null,
    shippingRegion: body.shippingRegion != null || body.region != null
      ? String(body.shippingRegion || body.region).slice(0, 120)
      : null,
    shippingPostal: body.shippingPostal != null || body.postal != null
      ? String(body.shippingPostal || body.postal).slice(0, 40)
      : null,
    listingCountry,
    buyerNote,
  };
  const result = await db.transaction(async (tx) => {
    if (checkoutKey) {
      const prefix = `[ck:${checkoutKey}]`;
      await tx.execute(sql`select pg_advisory_xact_lock(${req.userId!}::int, hashtext(${prefix}))`);
      const [existing] = await tx.select().from(autopartsOrdersTable)
        .where(and(
          eq(autopartsOrdersTable.buyerId, req.userId!),
          sql`starts_with(${autopartsOrdersTable.buyerNote}, ${prefix})`,
        )).orderBy(desc(autopartsOrdersTable.createdAt)).limit(1);
      if (existing) {
        if (existing.paymentStatus === "paid" && existing.listingId === listingId && existing.quantity === quantity) {
          return { order: existing, reused: true };
        }
        const same = Object.entries(values).every(([key, value]) =>
          key === "status" || key === "paymentStatus" || existing[key as keyof typeof values] === value);
        if (!same || existing.status === "cancelled" || existing.paymentStatus === "refunded") return null;
        return { order: existing, reused: true };
      }
      if (listing.quantity < quantity) return "stock" as const;
      const replaces = String(body.replacesCheckoutKey ?? "").trim();
      if (replaces && replaces !== checkoutKey) {
        if (!/^[a-zA-Z0-9_.:-]{1,80}$/.test(replaces)) return null;
        const o = autopartsOrdersTable;
        const [prior] = await tx.select().from(o).where(and(eq(o.buyerId, req.userId!),
          eq(o.listingId, listingId), sql`starts_with(${o.buyerNote}, ${`[ck:${replaces}]`})`))
          .orderBy(desc(o.id)).limit(1).for("update");
        // A rejected intermediate attempt must never become a new payment chain.
        if (!prior) return null;
        if (prior.status !== "awaiting_payment" || ["paid", "refunded"].includes(prior.paymentStatus)) return null;
        if (prior.stripePaymentIntentId && !(await cancelReplacedAutopartsIntent(prior.stripePaymentIntentId))) return null;
        await tx.update(o).set({ status: "cancelled", paymentStatus: "canceled", updatedAt: new Date() })
          .where(eq(o.id, prior.id));
      }
    }
    if (!checkoutKey && listing.quantity < quantity) return "stock" as const;
    const [order] = await tx.insert(autopartsOrdersTable).values({ ...values, platformCommissionMinor: moduleCommissionMinor(totalMinor) }).returning();
    return { order, reused: false };
  });
  if (result === "stock") {
    res.status(400).json({ error: "Insufficient stock" });
    return;
  }
  if (!result) {
    res.status(409).json({ error: "CHECKOUT_DETAILS_CHANGED" });
    return;
  }
  const { order, reused } = result;
  if (reused) {
    res.json({ order: shapeAutopartsOrder(order), reused });
    return;
  }

  await writeAudit({
    actorId: req.userId!,
    action: "order_created",
    entityType: "order",
    entityId: order!.id,
    meta: { listingId, fulfillmentMode, totalMinor },
  });

  res.status(201).json({ order: shapeAutopartsOrder(order!) });
});

router.post("/autoparts/orders/:id/pay", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const loaded = await loadAutopartsOrderForActor(id, req.userId!, req.user);
  if (loaded.status !== undefined && "error" in loaded) {
    res.status(loaded.status).json({ error: loaded.error });
    return;
  }
  const { order } = loaded;
  if (order.buyerId !== req.userId) {
    res.status(403).json({ error: "Only the buyer can pay" });
    return;
  }
  if (order.paymentStatus === "paid") {
    res.json({
      order: shapeAutopartsOrder(order),
      payment: { clientSecret: null, paymentIntentId: order.stripePaymentIntentId, alreadyPaid: true },
    });
    return;
  }

  const payment = await createAutopartsPaymentIntent({
    orderId: order.id,
    amountMinor: order.totalMinor,
    currency: order.currency,
    buyerId: order.buyerId,
    sellerId: order.sellerId,
    storeId: order.storeId,
    listingId: order.listingId,
  });
  if (payment.error) {
    res.status(409).json({ error: payment.error });
    return;
  }

  const [fresh] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, order.id))
    .limit(1);

  res.json({
    order: shapeAutopartsOrder(fresh || order),
    payment: {
      clientSecret: payment.clientSecret,
      paymentIntentId: payment.paymentIntentId,
      alreadyPaid: fresh?.paymentStatus === "paid",
    },
  });
});

router.post("/autoparts/orders/:id/verify-payment", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const loaded = await loadAutopartsOrderForActor(id, req.userId!, req.user);
  if (loaded.status !== undefined && "error" in loaded) {
    res.status(loaded.status).json({ error: loaded.error });
    return;
  }
  try {
    const result = await reconcileAutopartsOrderPayment(id);
    const [fresh] = await db.select().from(autopartsOrdersTable)
      .where(eq(autopartsOrdersTable.id, id))
      .limit(1);
    res.json({ ...result, order: fresh ? shapeAutopartsOrder(fresh) : null });
  } catch (err: any) {
    if (err?.http === 404) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    throw err;
  }
});

router.get("/autoparts/orders/me", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const rows = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.buyerId, req.userId!))
    .orderBy(desc(autopartsOrdersTable.createdAt))
    .limit(100);
  res.json({ orders: rows.map(shapeAutopartsOrder) });
});

router.get("/autoparts/orders/store", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const store = await getOwnedStore(req.userId!);
  if (!store) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  const rows = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.storeId, store.id))
    .orderBy(desc(autopartsOrdersTable.createdAt))
    .limit(200);
  res.json({ orders: rows.map(shapeAutopartsOrder), storeId: store.id });
});

router.get("/autoparts/orders/:id", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const loaded = await loadAutopartsOrderForActor(id, req.userId!, req.user);
  if (loaded.status !== undefined && "error" in loaded) {
    res.status(loaded.status).json({ error: loaded.error });
    return;
  }
  res.json({ order: shapeAutopartsOrder(loaded.order) });
});

router.post("/autoparts/orders/:id/ship", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [order] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, id))
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (order.sellerId !== req.userId && !canAccessAutopartsStaff(req.user)) {
    res.status(403).json({ error: "Only the seller can ship" });
    return;
  }
  if (order.paymentStatus !== "paid") {
    res.status(400).json({ error: "Order must be paid before shipping" });
    return;
  }
  if (!["paid", "preparing"].includes(order.status)) {
    res.status(409).json({ error: "Order already dispatched or closed" });
    return;
  }
  const body = req.body ?? {};
  let patch: Partial<typeof autopartsOrdersTable.$inferInsert> = { updatedAt: new Date() };

  if (order.fulfillmentMode === "livrezon") {
    const deliveryId = await ensureAutopartsLivrezonDelivery(order.id);
    if (!deliveryId) {
      res.status(409).json({ error: "Livrezon unavailable" });
      return;
    }

    patch = {
      ...patch,
      deliveryId,
      status: "ready_for_fulfillment",
    };
  } else if (order.fulfillmentMode === "carrier") {
    const carrier = String(body.carrier || "").trim().slice(0, 80);
    const trackingNumber = String(body.trackingNumber || "").trim().slice(0, 120);
    if (!carrier || !trackingNumber) {
      res.status(400).json({ error: "carrier and trackingNumber are required" });
      return;
    }
    patch = {
      ...patch,
      carrier,
      trackingNumber,
      status: "shipped",
      shippedAt: new Date(),
    };
  } else {
    // pickup
    patch = {
      ...patch,
      status: "ready_for_fulfillment",
    };
  }

  const updated = await db.transaction(async (tx) => {
    const [next] = await tx.update(autopartsOrdersTable).set(patch)
      .where(and(eq(autopartsOrdersTable.id, id), eq(autopartsOrdersTable.status, order.status),
        eq(autopartsOrdersTable.paymentStatus, "paid"))).returning();
    if (next && patch.deliveryId) {
      const [ready] = await tx.update(deliveriesTable).set({
        status: "waiting", packageReady: true, packageReadyAt: new Date(), updatedAt: new Date(),
      }).where(and(eq(deliveriesTable.id, patch.deliveryId), eq(deliveriesTable.autopartsOrderId, id),
        inArray(deliveriesTable.status, ["preparing", "waiting"]))).returning({ id: deliveriesTable.id });
      if (!ready) throw new Error("Auto Parts delivery no longer available");
    }
    return next;
  });
  if (!updated) {
    res.status(409).json({ error: "Order changed. Refresh and try again." });
    return;
  }

  await writeAudit({
    actorId: req.userId!,
    action: "order_shipped",
    entityType: "order",
    entityId: id,
    meta: { fulfillmentMode: order.fulfillmentMode, status: updated?.status },
  });

  await safeNotify({ userId: order.buyerId, actorId: order.sellerId, type: "autoparts_shipped",
    referenceId: id, message: updated.status === "shipped"
      ? `Auto Parts · Yo voye kòmand #${id}.` : `Auto Parts · Kòmand #${id} pare pou livrezon.` }, req.log);
  res.json({ order: shapeAutopartsOrder(updated) });
});

router.post("/autoparts/orders/:id/confirm-delivered", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [order] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, id))
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (order.buyerId !== req.userId) {
    res.status(403).json({ error: "Only the buyer can confirm receipt" });
    return;
  }
  if (modulePayoutsEnabled() && order.status === "delivered" && order.paymentStatus === "paid") {
    await tryReleaseModulePayout("autoparts",id,req.userId!);
    res.json({order:shapeAutopartsOrder(order)}); return;
  }
  const ready = order.fulfillmentMode === "carrier"
    ? order.status === "shipped" && order.trackingNumber && order.carrier
    : order.fulfillmentMode === "pickup"
      ? order.status === "ready_for_fulfillment"
      : false; // Livrezon is confirmed via the delivery PIN workflow.
  if (order.paymentStatus !== "paid" || !ready) {
    res.status(409).json({ error: "Order not ready for receipt" });
    return;
  }

  const [updated] = await db.update(autopartsOrdersTable).set({
    status: "delivered",
    deliveredAt: new Date(),
    updatedAt: new Date(),
  }).where(and(eq(autopartsOrdersTable.id, id), eq(autopartsOrdersTable.status, order.status),
    eq(autopartsOrdersTable.paymentStatus, "paid"))).returning();
  if (!updated) {
    res.status(409).json({ error: "Order already confirmed or changed" });
    return;
  }

  await writeAudit({
    actorId: req.userId!,
    action: "order_delivered",
    entityType: "order",
    entityId: id,
  });

  await tryReleaseModulePayout("autoparts",id,req.userId!);
  res.json({ order: shapeAutopartsOrder(updated!) });
});

router.post("/autoparts/orders/:id/review", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [order] = await db.select().from(autopartsOrdersTable)
    .where(eq(autopartsOrdersTable.id, id))
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (order.buyerId !== req.userId) {
    res.status(403).json({ error: "Only the buyer can review" });
    return;
  }
  if (order.status !== "delivered" || order.paymentStatus !== "paid") {
    res.status(400).json({ error: "Only paid and delivered orders can be reviewed" });
    return;
  }

  const [existing] = await db.select().from(autopartsReviewsTable)
    .where(eq(autopartsReviewsTable.orderId, id))
    .limit(1);
  if (existing) {
    res.status(409).json({ error: "This order already has a review" });
    return;
  }

  const body = req.body ?? {};
  const overallRating = Number(body.overallRating);
  if (!Number.isInteger(overallRating) || overallRating < 1 || overallRating > 5) {
    res.status(400).json({ error: "overallRating (1-5) is required" });
    return;
  }

  const [created] = await db.insert(autopartsReviewsTable).values({
    orderId: id,
    storeId: order.storeId,
    listingId: order.listingId,
    customerId: req.userId!,
    overallRating,
    comment: String(body.comment || "").slice(0, 4000),
    status: "published",
  }).onConflictDoNothing().returning();
  if (!created) {
    res.status(409).json({ error: "This order already has a review" });
    return;
  }

  const [agg] = await db.select({
    avg: sql<number>`coalesce(avg(${autopartsReviewsTable.overallRating}), 0)::float`,
    count: sql<number>`count(*)::int`,
  }).from(autopartsReviewsTable).where(and(
    eq(autopartsReviewsTable.storeId, order.storeId),
    eq(autopartsReviewsTable.status, "published"),
  ));

  await db.update(autopartsStoresTable).set({
    avgRating: Number(agg?.avg || 0),
    ratingCount: agg?.count || 0,
    updatedAt: new Date(),
  }).where(eq(autopartsStoresTable.id, order.storeId));

  res.status(201).json({ review: created });
});

router.post("/autoparts/part-offers/:id/accept", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const offerId = Number(req.params.id);
  const body = req.body ?? {};
  const rawOfferQty = body.quantity;
  const quantity =
    rawOfferQty === undefined || rawOfferQty === null || rawOfferQty === ""
      ? 1
      : Number(rawOfferQty);
  if (
    (rawOfferQty !== undefined
      && rawOfferQty !== null
      && rawOfferQty !== ""
      && typeof rawOfferQty !== "number"
      && typeof rawOfferQty !== "string")
    || !Number.isSafeInteger(quantity)
    || quantity < 1
    || quantity > 99
  ) {
    res.status(400).json({ error: "INVALID_AUTOPARTS_QUANTITY" });
    return;
  }
  const result = await db.transaction(async (tx) => {
    // Lock the parent before any sibling offer so concurrent acceptances serialize.
    const [ref] = await tx.select({ requestId: autopartsPartOffersTable.requestId })
      .from(autopartsPartOffersTable).where(eq(autopartsPartOffersTable.id, offerId));
    if (!ref) return { error: "Offer not found", code: 404 };
    const [request] = await tx.select().from(autopartsPartRequestsTable)
      .where(eq(autopartsPartRequestsTable.id, ref.requestId)).for("update");
    if (!request || request.userId !== req.userId) return { error: "Forbidden", code: 403 };
    if (request.status !== "open") return { error: "Request closed", code: 409 };
    const [offer] = await tx.select().from(autopartsPartOffersTable)
      .where(eq(autopartsPartOffersTable.id, offerId)).for("update");
    if (!offer || offer.status !== "pending" || offer.requestId !== request.id) {
      return { error: "Offer unavailable", code: 409 };
    }
    if (!offer.priceMinor || offer.priceMinor < 1 || offer.priceMinor * quantity > 2147483647) {
      return { error: "Invalid offer price", code: 422 };
    }
    const [store] = await tx.select().from(autopartsStoresTable)
      .where(eq(autopartsStoresTable.id, offer.storeId)).for("share");
    if (!store || store.status !== "approved" || store.ownerId !== offer.merchantId || store.ownerId === request.userId) {
      return { error: "Store unavailable", code: 409 };
    }
    const currency = offer.currency;
    if (!currency || !allowedAutopartsCurrencies(store.country).includes(currency)) {
      return { error: "INVALID_CURRENCY", code: 422 };
    }
    let listingId = offer.listingId;
    let listingCountry = normalizeCountry(store.country);
    if (listingId != null) {
      const [listing] = await tx.select().from(autopartsListingsTable)
        .where(eq(autopartsListingsTable.id, listingId)).for("update");
      if (!listing || listing.storeId !== store.id || !isPublicAutopartsListing(listing, store)
          || listing.quantity < quantity || listing.currency !== currency) {
        return { error: "Offer no longer matches available listing", code: 409 };
      }
      listingCountry = normalizeCountry(listing.country || store.country);
    } else if (quantity !== 1) {
      return { error: "Only one unit offered", code: 409 };
    }
    const fulfillmentMode = resolveAutopartsFulfillmentMode(body.fulfillmentMode, listingCountry);
    if (fulfillmentMode !== "pickup" && (!String(body.shippingAddress ?? "").trim() || !String(body.shippingCity ?? "").trim())) {
      return { error: "Delivery address and city required", code: 400 };
    }

    if (listingId == null) {
      const [createdListing] = await tx.insert(autopartsListingsTable).values({
        storeId: store.id,
        title: String(request.title || "Requested part").slice(0, 200),
        description: String(offer.message || request.description || "").slice(0, 4000),
        oem: request.oem || null,
        categoryId: request.categoryId || null,
        priceMinor: offer.priceMinor,
        currency,
        quantity: 1,
        condition: "new",
        photos: Array.isArray(request.photos) ? request.photos.map(String).slice(0, 8) : [],
        status: "published",
        country: store.country,
        city: store.city,
        publishedAt: new Date(),
      }).returning();
      listingId = createdListing.id;
      await tx.update(autopartsPartOffersTable).set({
        listingId,
        updatedAt: new Date(),
      }).where(eq(autopartsPartOffersTable.id, offerId));
    }
    await tx.update(autopartsPartOffersTable).set({
      status: "accepted",
      updatedAt: new Date(),
    }).where(eq(autopartsPartOffersTable.id, offerId));

    await tx.update(autopartsPartRequestsTable).set({
      status: "matched",
      updatedAt: new Date(),
    }).where(eq(autopartsPartRequestsTable.id, request.id));

    // Decline sibling pending offers on same request.
    await tx.update(autopartsPartOffersTable).set({
      status: "declined",
      updatedAt: new Date(),
    }).where(and(
      eq(autopartsPartOffersTable.requestId, request.id),
      eq(autopartsPartOffersTable.status, "pending"),
    ));
    const [order] = await tx.insert(autopartsOrdersTable).values({
      buyerId: req.userId!,
      sellerId: store.ownerId,
      storeId: store.id,
      listingId: listingId!,
      offerId: offer.id,
      quantity,
      unitPriceMinor: offer.priceMinor,
      totalMinor: offer.priceMinor * quantity,
      platformCommissionMinor: moduleCommissionMinor(offer.priceMinor * quantity),
      currency,
      paymentStatus: "unpaid",
      status: "awaiting_payment",
      fulfillmentMode,
      shippingName: body.shippingName != null ? String(body.shippingName).slice(0, 120) : null,
      shippingPhone: body.shippingPhone != null ? String(body.shippingPhone).slice(0, 40) : null,
      shippingCity: body.shippingCity != null ? String(body.shippingCity).slice(0, 120) : null,
      shippingAddress: body.shippingAddress != null ? String(body.shippingAddress).slice(0, 500) : null,
      shippingRegion: body.shippingRegion != null ? String(body.shippingRegion).slice(0, 120) : null,
      shippingPostal: body.shippingPostal != null ? String(body.shippingPostal).slice(0, 40) : null,
      listingCountry,
      buyerNote: body.buyerNote != null ? String(body.buyerNote).slice(0, 2000) : null,
    }).returning();
    return { order, offer };
  });
  if (result.error) {
    res.status(result.code!).json({ error: result.error });
    return;
  }
  const { order, offer } = result;

  await writeAudit({
    actorId: req.userId!,
    action: "offer_accepted",
    entityType: "offer",
    entityId: offerId,
    meta: { orderId: order!.id },
  });

  res.status(201).json({ order: shapeAutopartsOrder(order!), offer: { ...offer, status: "accepted" } });
});

router.post("/autoparts/part-offers/:id/decline", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const offerId = Number(req.params.id);
  const [offer] = await db.select().from(autopartsPartOffersTable)
    .where(eq(autopartsPartOffersTable.id, offerId))
    .limit(1);
  if (!offer || offer.status !== "pending") {
    res.status(404).json({ error: "Pending offer not found" });
    return;
  }
  const [request] = await db.select().from(autopartsPartRequestsTable)
    .where(eq(autopartsPartRequestsTable.id, offer.requestId))
    .limit(1);
  if (!request || request.userId !== req.userId) {
    res.status(403).json({ error: "Only the request owner can decline" });
    return;
  }

  const [updated] = await db.update(autopartsPartOffersTable).set({
    status: "declined",
    updatedAt: new Date(),
  }).where(and(eq(autopartsPartOffersTable.id, offerId), eq(autopartsPartOffersTable.status, "pending"))).returning();
  if (!updated) {
    res.status(409).json({ error: "Offer already resolved" });
    return;
  }

  res.json({ offer: updated });
});

router.post("/autoparts/favorites/stores/:id", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [store] = await db.select().from(autopartsStoresTable)
    .where(eq(autopartsStoresTable.id, id))
    .limit(1);
  if (!store || !AUTOPARTS_PUBLIC_STORE_STATUSES.has(store.status as any)) {
    res.status(404).json({ error: "Store not found" });
    return;
  }
  try {
    await db.insert(autopartsFavoritesTable).values({
      userId: req.userId!,
      storeId: id,
    });
  } catch {
    /* unique — already favorited */
  }
  res.status(201).json({ ok: true });
});

router.delete("/autoparts/favorites/stores/:id", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  await db.delete(autopartsFavoritesTable).where(and(
    eq(autopartsFavoritesTable.userId, req.userId!),
    eq(autopartsFavoritesTable.storeId, id),
  ));
  res.json({ ok: true });
});

router.get("/autoparts/favorites", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const favs = await db.select().from(autopartsFavoritesTable)
    .where(eq(autopartsFavoritesTable.userId, req.userId!))
    .orderBy(desc(autopartsFavoritesTable.createdAt))
    .limit(100);
  const storeIds = favs.map((f) => f.storeId);
  let stores: Array<ReturnType<typeof shapePublicStore>> = [];
  if (storeIds.length) {
    const rows = await db.select().from(autopartsStoresTable)
      .where(inArray(autopartsStoresTable.id, storeIds));
    stores = rows.map((r) => shapePublicStore(r));
  }
  res.json({ favorites: favs, stores });
});

router.get("/autoparts/stores/:id/reviews", requireAutopartsAccess, async (req, res): Promise<void> => {
  const storeId = Number(req.params.id);
  const rows = await db.select().from(autopartsReviewsTable)
    .where(and(
      eq(autopartsReviewsTable.storeId, storeId),
      eq(autopartsReviewsTable.status, "published"),
    ))
    .orderBy(desc(autopartsReviewsTable.createdAt))
    .limit(100);
  res.json({ reviews: rows });
});

router.post("/autoparts/reviews/:id/reply", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [review] = await db.select().from(autopartsReviewsTable)
    .where(eq(autopartsReviewsTable.id, id))
    .limit(1);
  if (!review) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const store = await getOwnedStore(req.userId!);
  if ((!store || store.id !== review.storeId) && !canAccessAutopartsStaff(req.user)) {
    res.status(403).json({ error: "Only the store owner can reply" });
    return;
  }
  const reply = String(req.body?.reply || req.body?.ownerReply || "").trim().slice(0, 2000);
  if (!reply) {
    res.status(400).json({ error: "reply is required" });
    return;
  }
  const [updated] = await db.update(autopartsReviewsTable).set({
    ownerReply: reply,
    ownerRepliedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(autopartsReviewsTable.id, id)).returning();
  res.json({ review: updated });
});

router.get("/autoparts/center/:storeId/revenue", requireAutopartsAuthAccess, async (req, res): Promise<void> => {
  const storeId = Number(req.params.storeId);
  const store = await getOwnedStore(req.userId!);
  const staff = canAccessAutopartsStaff(req.user);
  if ((!store || store.id !== storeId) && !staff) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const [biz] = await db.select().from(autopartsStoresTable)
    .where(eq(autopartsStoresTable.id, storeId))
    .limit(1);
  if (!biz) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 30 * 86400_000);
  const to = req.query.to ? new Date(String(req.query.to)) : new Date();
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from > to) {
    res.status(400).json({ error: "Invalid revenue date range" });
    return;
  }
  const o = autopartsOrdersTable;
  // Attribute settled orders (including later refunds) to the original UTC payment day.
  // Outstanding orders have no payment date and use creation time.
  const effectiveAt = sql`case when ${o.paymentStatus} in ('paid','refunded') then ${o.paidAt} else ${o.createdAt} end`;
  const audit = autopartsAdminAuditLogsTable;
  const refunds = db.select({
    orderId: audit.entityId,
    amount: sql<string>`sum((${audit.meta}->>'amountMinor')::bigint)`.as("refund_minor"),
  }).from(audit).where(and(eq(audit.entityType, "order"), eq(audit.action, "autoparts_refund_succeeded")))
    .groupBy(audit.entityId).as("ap_refunds");
  const rows = await db.select({
    currency: o.currency,
    day: sql<string>`to_char(${effectiveAt} at time zone 'UTC', 'YYYY-MM-DD')`,
    state: o.paymentStatus,
    amount: sql<string>`sum(${o.totalMinor})`,
    partial: sql<string>`coalesce(sum(${refunds.amount}), 0)`,
    count: sql<number>`count(*)::int`,
  }).from(o).leftJoin(refunds, eq(refunds.orderId, o.id)).where(and(
    eq(o.storeId, storeId),
    inArray(o.paymentStatus, ["paid", "refunded", "unpaid", "processing", "failed"]),
    sql`${o.status} not in ('cancelled', 'canceled')`,
    sql`${effectiveAt} between ${from.toISOString()}::timestamptz and ${to.toISOString()}::timestamptz`,
  )).groupBy(sql`1, 2, 3`).orderBy(sql`1, 2`);

  const local = currencyForAutopartsCountry(biz.country) || "USD";
  const currencies = [...new Set(rows.map((row) => row.currency))];
  if (!currencies.length) currencies.push(local);
  const byCurrency = currencies.map((currency) => {
    const bucket = rows.filter((r) => r.currency === currency);
    const sum = (...states: string[]) => bucket.reduce((n, row) =>
      states.includes(row.state) ? n + Number(row.amount) : n, 0);
    const partial = bucket.reduce((sum, row) => sum + (row.state === "paid" ? Number(row.partial) : 0), 0);
    const collectedMinor = sum("paid") - partial;
    const outstandingMinor = sum("unpaid", "processing", "failed");
    const refundedMinor = sum("refunded") + partial;
    return {
      currency, totalMinor: collectedMinor, total: fromMinorUnits(collectedMinor, currency),
      breakdown: {
        collectedMinor, collected: fromMinorUnits(collectedMinor, currency),
        outstandingMinor, outstanding: fromMinorUnits(outstandingMinor, currency),
        refundedMinor, refunded: fromMinorUnits(refundedMinor, currency),
      },
      series: bucket.filter((row) => row.state === "paid").map((row) => ({
        day: row.day, count: row.count, totalMinor: Number(row.amount) - Number(row.partial),
        total: fromMinorUnits(Number(row.amount) - Number(row.partial), currency),
      })),
    };
  });
  // Old clients receive one currency, never a mixed total.
  const primary = byCurrency.find((group) => group.currency === local) ?? byCurrency[0];
  res.json({ ...primary, byCurrency, from: from.toISOString(), to: to.toISOString() });
});

router.get("/autoparts/admin/audit", requireAuth, requireSuperAdmin, async (req, res) => {
  const storeId = req.query.storeId != null ? Number(req.query.storeId) : null;
  const conds = storeId != null && Number.isFinite(storeId)
    ? [and(eq(autopartsAdminAuditLogsTable.entityType, "store"), eq(autopartsAdminAuditLogsTable.entityId, storeId))]
    : [];
  const rows = await db.select().from(autopartsAdminAuditLogsTable)
    .where(conds.length ? and(...conds) : sql`true`)
    .orderBy(desc(autopartsAdminAuditLogsTable.createdAt))
    .limit(200);
  const { withPersonPreviews } = await import("../lib/adminPreviews");
  res.json({ logs: await withPersonPreviews(rows, "actorId") });
});

router.get("/autoparts/admin/reports", requireAuth, requireSuperAdmin, async (req, res) => {
  const status = String(req.query.status || "").trim();
  const conds = status ? [eq(autopartsReportsTable.status, status)] : [];
  const rows = await db.select().from(autopartsReportsTable)
    .where(conds.length ? and(...conds) : sql`true`)
    .orderBy(desc(autopartsReportsTable.createdAt))
    .limit(200);
  const { withPersonPreviews } = await import("../lib/adminPreviews");
  res.json({ reports: await withPersonPreviews(rows, "reporterId") });
});

router.patch("/autoparts/admin/reports/:id/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || req.body?.status || "").trim().toLowerCase();
  if (!["resolved", "dismissed", "reviewing", "open"].includes(decision)) {
    res.status(400).json({ error: "decision must be resolved|dismissed|reviewing|open" });
    return;
  }
  const [updated] = await db.update(autopartsReportsTable).set({
    status: decision,
    resolvedBy: ["resolved", "dismissed"].includes(decision) ? req.userId! : null,
    resolvedAt: ["resolved", "dismissed"].includes(decision) ? new Date() : null,
  }).where(eq(autopartsReportsTable.id, id)).returning();
  if (!updated) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await writeAudit({
    actorId: req.userId!,
    action: "report_decided",
    entityType: "report",
    entityId: id,
    meta: { decision },
  });
  await logAdminAction(req, {
    actionType: "autoparts_report_decided",
    actionCategory: "report",
    description: `AutoParts report #${id} -> ${decision}`,
    targetType: "autoparts_report",
    targetId: id,
    afterState: { status: decision },
    riskLevel: "low",
  });
  res.json({ report: updated });
});

router.post("/autoparts/reports", requireAutopartsAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const reason = String(body.reason || "").trim().slice(0, 200);
  if (!reason) {
    res.status(400).json({ error: "reason is required" });
    return;
  }
  const [created] = await db.insert(autopartsReportsTable).values({
    reporterId: req.userId!,
    storeId: body.storeId != null ? Number(body.storeId) : null,
    listingId: body.listingId != null ? Number(body.listingId) : null,
    reviewId: body.reviewId != null ? Number(body.reviewId) : null,
    reason,
    details: String(body.details || "").slice(0, 4000),
    status: "open",
  }).returning();
  res.status(201).json({ report: created });
});

export default router;
