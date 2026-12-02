import { Router, type IRouter } from "express";
import { and, desc, eq, gt, ilike, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  db,
  listingsTable,
  usersTable,
  categoriesTable,
  wholesaleProductsTable,
  wholesaleWarehousesTable,
  restaurantsTable,
  restaurantDishModelsTable,
  restaurantDailyMenuItemsTable,
  beautyBusinessesTable,
  beautyServicesTable,
  servicesBusinessesTable,
  servicesOfferingsTable,
  searchEventsTable,
  digitalServiceListingsTable,
  digitalFreelancerProfilesTable,
  digitalServicePackagesTable,
} from "@workspace/db";
import { optionalAuth, requireAuth } from "../middlewares/auth";
import { listingHasUsableImageSql } from "../lib/listingMedia";
import { isUndefinedTableError } from "../lib/promaxBoostGating";
import { publicDisplayName } from "../lib/publicDisplayName";
import { fromMinorUnits } from "../lib/beautyMoney";
import { RESTAURANT_PUBLIC_LAUNCH } from "../lib/restaurantAccess";
import { BEAUTY_PUBLIC_LAUNCH } from "../lib/beautyAccess";
import { SERVICES_PUBLIC_LAUNCH } from "../lib/servicesAccess";
import { DIGITAL_SERVICES_PUBLIC_LAUNCH } from "../lib/digitalServicesAccess";

/** Keep in sync with wholesale.ts public launch flag. */
const WHOLESALE_PUBLIC_LAUNCH = true;

const router: IRouter = Router();

const subcategoriesTable = alias(categoriesTable, "global_search_subcategories");

export const GLOBAL_SEARCH_MODULES = [
  "market",
  "auto_parts",
  "wholesale",
  "restaurant",
  "beauty",
  "services",
  "digital_services",
] as const;

export type GlobalSearchModule = (typeof GLOBAL_SEARCH_MODULES)[number];

const MODULE_LABELS: Record<GlobalSearchModule, string> = {
  market: "Flexa Market",
  auto_parts: "Auto Parts",
  wholesale: "Flexa Wholesale",
  restaurant: "Flexa Restaurant",
  beauty: "Séduire Beauty",
  services: "Flexa Services",
  digital_services: "Digital Services",
};

/** Subcategory / category slugs that belong in auto_parts (not general market). */
const AUTO_PARTS_SLUGS = new Set([
  "auto-parts",
  "tires",
  "auto_parts",
  "vehicle-parts",
  "vehicle_parts",
  "car-parts",
  "car_parts",
]);

const AUTO_PARTS_NAME_RE =
  /\b(auto[\s_-]?parts?|vehicle[\s_-]?parts?|car[\s_-]?parts?|pi[eè]ces?\s*(d[e']?\s*)?(auto|voiture)|tires?|pneus?|wheels?|jantes?)\b/i;

export type GlobalSearchResult = {
  id: string;
  recordId: number;
  title: string;
  price: number | null;
  currency: string;
  inventory?: number | null;
  seller?: string | null;
  country: string | null;
  imageUrl?: string | null;
  href: string;
  module: GlobalSearchModule;
};

export type GlobalSearchSection = {
  module: GlobalSearchModule;
  label: string;
  results: GlobalSearchResult[];
};

function parseLimit(raw: unknown): number {
  const n = Math.floor(Number(raw ?? 8));
  if (!Number.isFinite(n) || n < 1) return 8;
  return Math.min(20, n);
}

function parseModules(raw: unknown): GlobalSearchModule[] {
  if (typeof raw !== "string" || !raw.trim()) {
    return [...GLOBAL_SEARCH_MODULES];
  }
  const requested = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const selected = GLOBAL_SEARCH_MODULES.filter((m) => requested.includes(m));
  return selected.length > 0 ? selected : [...GLOBAL_SEARCH_MODULES];
}

function parseSearchType(raw: unknown): "text" | "barcode" | "qr" {
  const t = String(raw ?? "text").trim().toLowerCase();
  if (t === "barcode" || t === "qr") return t;
  return "text";
}

function escapeLike(value: string): string {
  return value.replace(/[%_\\]/g, "\\$&");
}

function likePattern(q: string): string {
  return `%${escapeLike(q)}%`;
}

function firstImage(images: string[] | null | undefined): string | null {
  if (!Array.isArray(images)) return null;
  for (const img of images) {
    const s = String(img || "").trim();
    if (s) return s;
  }
  return null;
}

function sellerLabel(name: string | null | undefined): string | null {
  const label = publicDisplayName(name, "");
  return label || null;
}

function isAutoPartsCategory(opts: {
  categorySlug?: string | null;
  categoryName?: string | null;
  subcategorySlug?: string | null;
  subcategoryName?: string | null;
}): boolean {
  const slugs = [opts.subcategorySlug, opts.categorySlug]
    .map((s) => String(s || "").trim().toLowerCase())
    .filter(Boolean);
  if (slugs.some((s) => AUTO_PARTS_SLUGS.has(s))) return true;
  const names = [opts.subcategoryName, opts.categoryName, ...slugs].filter(Boolean);
  return names.some((n) => AUTO_PARTS_NAME_RE.test(String(n)));
}

function publishedListingConds() {
  return [
    eq(listingsTable.status, "available"),
    eq(listingsTable.moderationStatus, "approved"),
    sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended', 'archived', 'draft', 'pending_review', 'rejected')`,
    listingHasUsableImageSql(),
    or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)) as any,
  ];
}

async function searchMarketListings(opts: {
  q: string;
  barcode: string | null;
  country: string | null;
  limit: number;
  excludeAutoParts: boolean;
  onlyAutoParts: boolean;
}): Promise<GlobalSearchResult[]> {
  const pattern = likePattern(opts.q);
  const barcode = opts.barcode?.trim() || null;
  const conds = [...publishedListingConds()];

  if (opts.country) {
    conds.push(sql`lower(${listingsTable.country}) = lower(${opts.country})`);
  }

  if (barcode) {
    // Listings have no dedicated barcode column — match title/description for scanned codes.
    conds.push(
      or(
        ilike(listingsTable.title, likePattern(barcode)),
        ilike(listingsTable.description, likePattern(barcode)),
      )!,
    );
  } else {
    conds.push(
      or(
        ilike(listingsTable.title, pattern),
        ilike(listingsTable.description, pattern),
      )!,
    );
  }

  // Fetch a bit extra so we can split market vs auto_parts without a second query.
  const fetchLimit = Math.min(40, Math.max(opts.limit * 2, opts.limit + 8));

  const rows = await db
    .select({
      listing: listingsTable,
      sellerName: usersTable.name,
      categorySlug: categoriesTable.slug,
      categoryName: categoriesTable.name,
      subcategorySlug: subcategoriesTable.slug,
      subcategoryName: subcategoriesTable.name,
    })
    .from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(and(...conds))
    .orderBy(desc(listingsTable.isBoosted), desc(listingsTable.createdAt))
    .limit(fetchLimit);

  const moduleKey: GlobalSearchModule = opts.onlyAutoParts ? "auto_parts" : "market";
  const out: GlobalSearchResult[] = [];

  for (const row of rows) {
    const autoPart = isAutoPartsCategory({
      categorySlug: row.categorySlug,
      categoryName: row.categoryName,
      subcategorySlug: row.subcategorySlug,
      subcategoryName: row.subcategoryName,
    });
    if (opts.onlyAutoParts && !autoPart) continue;
    if (opts.excludeAutoParts && autoPart) continue;

    const id = row.listing.id;
    out.push({
      id: `${moduleKey}:${id}`,
      recordId: id,
      title: row.listing.title,
      price: row.listing.price,
      currency: row.listing.currency || "USD",
      inventory: row.listing.stockQuantity ?? null,
      seller: sellerLabel(row.sellerName),
      country: row.listing.country ?? null,
      imageUrl: firstImage(row.listing.images),
      href: `/listings/${id}`,
      module: moduleKey,
    });
    if (out.length >= opts.limit) break;
  }

  return out;
}

async function searchWholesale(opts: {
  q: string;
  barcode: string | null;
  country: string | null;
  limit: number;
}): Promise<GlobalSearchResult[]> {
  if (!WHOLESALE_PUBLIC_LAUNCH) return [];

  const pattern = likePattern(opts.q);
  const barcode = opts.barcode?.trim() || null;
  const conds = [eq(wholesaleProductsTable.status, "active")];

  if (opts.country) {
    conds.push(
      eq(wholesaleWarehousesTable.verificationStatus, "verified"),
      eq(wholesaleWarehousesTable.isActive, true),
      sql`${wholesaleWarehousesTable.sellerId} = ${wholesaleProductsTable.sellerId}`,
      sql`lower(${wholesaleWarehousesTable.country}) = lower(${wholesaleProductsTable.country})`,
      sql`lower(${wholesaleProductsTable.country}) = lower(${opts.country})`,
    );
  } else {
    // Without a country, only show products tied to a verified active warehouse.
    conds.push(
      eq(wholesaleWarehousesTable.verificationStatus, "verified"),
      eq(wholesaleWarehousesTable.isActive, true),
      sql`${wholesaleWarehousesTable.sellerId} = ${wholesaleProductsTable.sellerId}`,
    );
  }

  if (barcode) {
    conds.push(
      or(
        ilike(wholesaleProductsTable.sku, likePattern(barcode)),
        ilike(wholesaleProductsTable.title, likePattern(barcode)),
      )!,
    );
  } else {
    conds.push(
      or(
        ilike(wholesaleProductsTable.title, pattern),
        ilike(wholesaleProductsTable.description, pattern),
        ilike(wholesaleProductsTable.sku, pattern),
      )!,
    );
  }

  const rows = await db
    .select({
      product: wholesaleProductsTable,
      sellerName: usersTable.name,
    })
    .from(wholesaleProductsTable)
    .innerJoin(
      wholesaleWarehousesTable,
      eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id),
    )
    .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id))
    .where(and(...conds))
    .orderBy(desc(wholesaleProductsTable.createdAt))
    .limit(opts.limit);

  return rows.map((row) => ({
    id: `wholesale:${row.product.id}`,
    recordId: row.product.id,
    title: row.product.title,
    price: row.product.unitPrice,
    currency: row.product.currency || "USD",
    inventory: row.product.stockQuantity ?? null,
    seller: sellerLabel(row.sellerName),
    country: row.product.country ?? null,
    imageUrl: firstImage(row.product.images),
    href: `/wholesale/products/${row.product.id}`,
    module: "wholesale" as const,
  }));
}

async function searchRestaurants(opts: {
  q: string;
  country: string | null;
  limit: number;
}): Promise<GlobalSearchResult[]> {
  if (!RESTAURANT_PUBLIC_LAUNCH) return [];

  const pattern = likePattern(opts.q);
  const out: GlobalSearchResult[] = [];
  const seenBiz = new Set<number>();
  const seenDish = new Set<number>();

  const bizConds = [
    sql`lower(${restaurantsTable.status}) IN ('published', 'approved')`,
    or(
      ilike(restaurantsTable.name, pattern),
      ilike(restaurantsTable.description, pattern),
      ilike(restaurantsTable.city, pattern),
    )!,
  ];
  if (opts.country) {
    bizConds.push(sql`lower(${restaurantsTable.country}) = lower(${opts.country})`);
  }

  const businesses = await db
    .select()
    .from(restaurantsTable)
    .where(and(...bizConds))
    .orderBy(desc(restaurantsTable.avgRating), desc(restaurantsTable.publishedAt))
    .limit(opts.limit);

  for (const biz of businesses) {
    seenBiz.add(biz.id);
    out.push({
      id: `restaurant:biz:${biz.id}`,
      recordId: biz.id,
      title: biz.name,
      price: null,
      currency: "USD",
      seller: biz.name,
      country: biz.country ?? null,
      imageUrl: biz.coverUrl || biz.logoUrl || null,
      href: `/restaurant/${biz.id}`,
      module: "restaurant",
    });
  }

  const remaining = opts.limit - out.length;
  if (remaining <= 0) return out;

  const dishConds = [
    sql`lower(${restaurantsTable.status}) IN ('published', 'approved')`,
    eq(restaurantDishModelsTable.isDeleted, false),
    or(
      ilike(restaurantDishModelsTable.name, pattern),
      ilike(restaurantDishModelsTable.description, pattern),
      ilike(restaurantDailyMenuItemsTable.name, pattern),
    )!,
  ];
  if (opts.country) {
    dishConds.push(sql`lower(${restaurantsTable.country}) = lower(${opts.country})`);
  }

  // Prefer dish models; left-join daily menu items so name matches on either surface.
  const dishes = await db
    .select({
      dish: restaurantDishModelsTable,
      restaurant: restaurantsTable,
    })
    .from(restaurantDishModelsTable)
    .innerJoin(restaurantsTable, eq(restaurantDishModelsTable.restaurantId, restaurantsTable.id))
    .leftJoin(
      restaurantDailyMenuItemsTable,
      eq(restaurantDailyMenuItemsTable.dishModelId, restaurantDishModelsTable.id),
    )
    .where(and(...dishConds))
    .orderBy(desc(restaurantDishModelsTable.updatedAt))
    .limit(remaining + 4);

  for (const row of dishes) {
    if (seenDish.has(row.dish.id)) continue;
    if (seenBiz.has(row.restaurant.id) && out.length >= opts.limit) continue;
    seenDish.add(row.dish.id);
    out.push({
      id: `restaurant:dish:${row.dish.id}`,
      recordId: row.dish.id,
      title: row.dish.name,
      price: row.dish.price,
      currency: row.dish.currency || "USD",
      seller: row.restaurant.name,
      country: row.restaurant.country ?? null,
      imageUrl: firstImage(row.dish.photos) || row.restaurant.coverUrl || row.restaurant.logoUrl || null,
      href: `/restaurant/${row.restaurant.id}`,
      module: "restaurant",
    });
    if (out.length >= opts.limit) break;
  }

  return out.slice(0, opts.limit);
}

async function searchBeauty(opts: {
  q: string;
  country: string | null;
  limit: number;
}): Promise<GlobalSearchResult[]> {
  if (!BEAUTY_PUBLIC_LAUNCH) return [];

  const pattern = likePattern(opts.q);
  const out: GlobalSearchResult[] = [];

  const bizConds = [
    sql`lower(${beautyBusinessesTable.status}) = 'approved'`,
    eq(beautyBusinessesTable.vacationMode, false),
    or(
      ilike(beautyBusinessesTable.name, pattern),
      ilike(beautyBusinessesTable.description, pattern),
      ilike(beautyBusinessesTable.city, pattern),
    )!,
  ];
  if (opts.country) {
    bizConds.push(sql`lower(${beautyBusinessesTable.country}) = lower(${opts.country})`);
  }

  const businesses = await db
    .select()
    .from(beautyBusinessesTable)
    .where(and(...bizConds))
    .orderBy(desc(beautyBusinessesTable.featured), desc(beautyBusinessesTable.avgRating))
    .limit(opts.limit);

  for (const biz of businesses) {
    out.push({
      id: `beauty:biz:${biz.id}`,
      recordId: biz.id,
      title: biz.name,
      price: null,
      currency: biz.currency || "USD",
      seller: biz.name,
      country: biz.country ?? null,
      imageUrl: biz.coverUrl || biz.logoUrl || null,
      href: `/beauty/${biz.id}`,
      module: "beauty",
    });
  }

  const remaining = opts.limit - out.length;
  if (remaining <= 0) return out;

  const svcConds = [
    sql`lower(${beautyBusinessesTable.status}) = 'approved'`,
    eq(beautyServicesTable.status, "active"),
    or(
      ilike(beautyServicesTable.name, pattern),
      ilike(beautyServicesTable.description, pattern),
    )!,
  ];
  if (opts.country) {
    svcConds.push(sql`lower(${beautyBusinessesTable.country}) = lower(${opts.country})`);
  }

  const services = await db
    .select({
      service: beautyServicesTable,
      business: beautyBusinessesTable,
    })
    .from(beautyServicesTable)
    .innerJoin(beautyBusinessesTable, eq(beautyServicesTable.businessId, beautyBusinessesTable.id))
    .where(and(...svcConds))
    .orderBy(sql`${beautyServicesTable.sortOrder} ASC`, desc(beautyServicesTable.updatedAt))
    .limit(remaining);

  for (const row of services) {
    out.push({
      id: `beauty:svc:${row.service.id}`,
      recordId: row.service.id,
      title: row.service.name,
      price: fromMinorUnits(row.service.priceMinor, row.service.currency || "USD"),
      currency: row.service.currency || "USD",
      seller: row.business.name,
      country: row.business.country ?? null,
      imageUrl: row.service.imageUrl || row.business.coverUrl || row.business.logoUrl || null,
      href: `/beauty/service/${row.service.id}`,
      module: "beauty",
    });
  }

  return out.slice(0, opts.limit);
}

async function searchServices(opts: {
  q: string;
  country: string | null;
  limit: number;
}): Promise<GlobalSearchResult[]> {
  if (!SERVICES_PUBLIC_LAUNCH) return [];

  const pattern = likePattern(opts.q);
  const out: GlobalSearchResult[] = [];

  const bizConds = [
    sql`lower(${servicesBusinessesTable.status}) = 'approved'`,
    eq(servicesBusinessesTable.catalogOnly, false),
    eq(servicesBusinessesTable.vacationMode, false),
    or(
      ilike(servicesBusinessesTable.name, pattern),
      ilike(servicesBusinessesTable.description, pattern),
      ilike(servicesBusinessesTable.city, pattern),
    )!,
  ];
  if (opts.country) {
    bizConds.push(sql`lower(${servicesBusinessesTable.country}) = lower(${opts.country})`);
  }

  const businesses = await db
    .select()
    .from(servicesBusinessesTable)
    .where(and(...bizConds))
    .orderBy(desc(servicesBusinessesTable.featured), desc(servicesBusinessesTable.avgRating))
    .limit(opts.limit);

  for (const biz of businesses) {
    out.push({
      id: `services:biz:${biz.id}`,
      recordId: biz.id,
      title: biz.name,
      price: null,
      currency: biz.currency || "USD",
      seller: biz.name,
      country: biz.country ?? null,
      imageUrl: biz.coverUrl || biz.logoUrl || null,
      href: `/services/${biz.id}`,
      module: "services",
    });
  }

  const remaining = opts.limit - out.length;
  if (remaining <= 0) return out;

  const offeringConds = [
    sql`lower(${servicesBusinessesTable.status}) = 'approved'`,
    eq(servicesBusinessesTable.catalogOnly, false),
    eq(servicesOfferingsTable.status, "active"),
    or(
      ilike(servicesOfferingsTable.name, pattern),
      ilike(servicesOfferingsTable.description, pattern),
    )!,
  ];
  if (opts.country) {
    offeringConds.push(sql`lower(${servicesBusinessesTable.country}) = lower(${opts.country})`);
  }

  const offerings = await db
    .select({
      offering: servicesOfferingsTable,
      business: servicesBusinessesTable,
    })
    .from(servicesOfferingsTable)
    .innerJoin(servicesBusinessesTable, eq(servicesOfferingsTable.businessId, servicesBusinessesTable.id))
    .where(and(...offeringConds))
    .orderBy(sql`${servicesOfferingsTable.sortOrder} ASC`, desc(servicesOfferingsTable.updatedAt))
    .limit(remaining);

  for (const row of offerings) {
    out.push({
      id: `services:offering:${row.offering.id}`,
      recordId: row.offering.id,
      title: row.offering.name,
      price: fromMinorUnits(row.offering.priceMinor, row.offering.currency || "USD"),
      currency: row.offering.currency || "USD",
      seller: row.business.name,
      country: row.business.country ?? null,
      imageUrl: row.offering.imageUrl || row.business.coverUrl || row.business.logoUrl || null,
      href: `/services/service/${row.offering.id}`,
      module: "services",
    });
  }

  return out.slice(0, opts.limit);
}

async function searchDigitalServices(opts: {
  q: string;
  country: string | null;
  limit: number;
}): Promise<GlobalSearchResult[]> {
  if (!DIGITAL_SERVICES_PUBLIC_LAUNCH) return [];

  try {
    const pattern = likePattern(opts.q);
    const conds = [
      eq(digitalServiceListingsTable.status, "published"),
      eq(digitalFreelancerProfilesTable.status, "active"),
      or(
        ilike(digitalServiceListingsTable.title, pattern),
        ilike(digitalServiceListingsTable.description, pattern),
      )!,
    ];
    if (opts.country) {
      conds.push(sql`lower(${digitalFreelancerProfilesTable.country}) = lower(${opts.country})`);
    }

    const rows = await db
      .select({
        listing: digitalServiceListingsTable,
        freelancer: digitalFreelancerProfilesTable,
        basicPrice: digitalServicePackagesTable.priceMinor,
      })
      .from(digitalServiceListingsTable)
      .innerJoin(
        digitalFreelancerProfilesTable,
        eq(digitalServiceListingsTable.freelancerId, digitalFreelancerProfilesTable.id),
      )
      .leftJoin(
        digitalServicePackagesTable,
        and(
          eq(digitalServicePackagesTable.listingId, digitalServiceListingsTable.id),
          eq(digitalServicePackagesTable.tier, "basic"),
        ),
      )
      .where(and(...conds))
      .orderBy(desc(digitalServiceListingsTable.publishedAt), desc(digitalServiceListingsTable.createdAt))
      .limit(opts.limit);

    return rows.map((row) => ({
      id: `digital_services:${row.listing.id}`,
      recordId: row.listing.id,
      title: row.listing.title,
      price:
        row.basicPrice != null
          ? fromMinorUnits(row.basicPrice, row.listing.currency || "USD")
          : null,
      currency: row.listing.currency || "USD",
      seller: row.freelancer.displayName || null,
      country: row.freelancer.country ?? null,
      imageUrl: row.listing.coverImageUrl || firstImage(row.listing.galleryUrls),
      href: `/digital-services/${row.listing.id}`,
      module: "digital_services" as const,
    }));
  } catch (err) {
    if (isUndefinedTableError(err)) return [];
    throw err;
  }
}

function recordSearchEventFireAndForget(opts: {
  userId: number | null;
  query: string;
  searchType: string;
  modules: GlobalSearchModule[];
  country: string | null;
  resultCount: number;
}): void {
  void (async () => {
    try {
      await db.insert(searchEventsTable).values({
        userId: opts.userId,
        query: opts.query.slice(0, 200),
        searchType: opts.searchType,
        moduleScope: opts.modules.join(","),
        country: opts.country,
        resultCount: opts.resultCount,
        converted: false,
      });
    } catch (err) {
      // Table may not exist yet in older environments; never fail the search.
      if (!isUndefinedTableError(err)) {
        // swallow other insert errors too — analytics must not block UX
      }
    }
  })();
}

/**
 * GET /search/global
 * Cross-module public search across Market, Auto Parts, Wholesale, Restaurant,
 * Beauty, Services, and Digital Services (when available).
 */
router.get("/search/global", optionalAuth, async (req, res): Promise<void> => {
  try {
    const qRaw = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const barcodeRaw =
      typeof req.query.barcode === "string" ? req.query.barcode.trim().slice(0, 120) : "";
    const searchType = parseSearchType(req.query.type);
    const effectiveQuery =
      searchType === "barcode" || searchType === "qr"
        ? barcodeRaw || qRaw
        : qRaw;

    if (!effectiveQuery || effectiveQuery.length < 2) {
      res.status(400).json({
        error: "Query must be at least 2 characters",
        code: "QUERY_TOO_SHORT",
      });
      return;
    }

    const limit = parseLimit(req.query.limit);
    const modules = parseModules(req.query.modules);
    const queryCountry =
      typeof req.query.country === "string" ? req.query.country.trim().slice(0, 80) : "";
    const profileCountry = String(req.user?.country || "").trim();
    // Prefer explicit query country; fall back to profile. Guests may omit (broader read).
    const country = queryCountry || profileCountry || null;
    const barcode =
      searchType === "barcode" || searchType === "qr" ? barcodeRaw || effectiveQuery : null;

    const wantMarket = modules.includes("market");
    const wantAutoParts = modules.includes("auto_parts");

    const sectionPromises: Array<Promise<GlobalSearchSection | null>> = [];

    if (wantAutoParts) {
      sectionPromises.push(
        searchMarketListings({
          q: effectiveQuery,
          barcode,
          country,
          limit,
          excludeAutoParts: false,
          onlyAutoParts: true,
        }).then((results) => ({
          module: "auto_parts" as const,
          label: MODULE_LABELS.auto_parts,
          results,
        })),
      );
    }

    if (wantMarket) {
      sectionPromises.push(
        searchMarketListings({
          q: effectiveQuery,
          barcode,
          country,
          limit,
          // Deduplicate: when auto_parts is also searched, keep parts only there.
          excludeAutoParts: wantAutoParts,
          onlyAutoParts: false,
        }).then((results) => ({
          module: "market" as const,
          label: MODULE_LABELS.market,
          results,
        })),
      );
    }

    if (modules.includes("wholesale")) {
      sectionPromises.push(
        searchWholesale({ q: effectiveQuery, barcode, country, limit }).then((results) => ({
          module: "wholesale" as const,
          label: MODULE_LABELS.wholesale,
          results,
        })),
      );
    }

    if (modules.includes("restaurant")) {
      sectionPromises.push(
        searchRestaurants({ q: effectiveQuery, country, limit }).then((results) => ({
          module: "restaurant" as const,
          label: MODULE_LABELS.restaurant,
          results,
        })),
      );
    }

    if (modules.includes("beauty")) {
      sectionPromises.push(
        searchBeauty({ q: effectiveQuery, country, limit }).then((results) => ({
          module: "beauty" as const,
          label: MODULE_LABELS.beauty,
          results,
        })),
      );
    }

    if (modules.includes("services")) {
      sectionPromises.push(
        searchServices({ q: effectiveQuery, country, limit }).then((results) => ({
          module: "services" as const,
          label: MODULE_LABELS.services,
          results,
        })),
      );
    }

    if (modules.includes("digital_services")) {
      sectionPromises.push(
        searchDigitalServices({ q: effectiveQuery, country, limit }).then((results) => ({
          module: "digital_services" as const,
          label: MODULE_LABELS.digital_services,
          results,
        })),
      );
    }

    const settled = await Promise.all(
      sectionPromises.map((p) =>
        p.catch((err): GlobalSearchSection | null => {
          if (isUndefinedTableError(err)) return null;
          throw err;
        }),
      ),
    );

    // Preserve canonical module order in the response.
    const byModule = new Map<GlobalSearchModule, GlobalSearchSection>();
    for (const section of settled) {
      if (section) byModule.set(section.module, section);
    }
    const sections = GLOBAL_SEARCH_MODULES.filter((m) => byModule.has(m)).map(
      (m) => byModule.get(m)!,
    );

    const total = sections.reduce((sum, s) => sum + s.results.length, 0);

    recordSearchEventFireAndForget({
      userId: req.userId ?? null,
      query: effectiveQuery,
      searchType,
      modules,
      country,
      resultCount: total,
    });

    res.json({
      query: effectiveQuery,
      type: searchType,
      sections,
      total,
    });
  } catch (err) {
    req.log?.error?.({ err }, "GET /search/global ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Global search failed" });
  }
});

/**
 * POST /search/events/convert
 * Mark a search event as converted (click / purchase funnel). Auth required.
 */
router.post("/search/events/convert", requireAuth, async (req, res): Promise<void> => {
  try {
    const raw = req.body?.searchEventId ?? req.body?.id;
    const searchEventId = Math.floor(Number(raw));
    if (!Number.isFinite(searchEventId) || searchEventId < 1) {
      res.status(400).json({ error: "searchEventId is required" });
      return;
    }

    try {
      const [updated] = await db
        .update(searchEventsTable)
        .set({ converted: true })
        .where(
          and(
            eq(searchEventsTable.id, searchEventId),
            // Users may only convert their own events; anonymous events are not convertible.
            eq(searchEventsTable.userId, req.userId!),
          ),
        )
        .returning({ id: searchEventsTable.id, converted: searchEventsTable.converted });

      if (!updated) {
        res.status(404).json({ error: "Search event not found" });
        return;
      }
      res.json({ ok: true, searchEventId: updated.id, converted: updated.converted });
    } catch (err) {
      if (isUndefinedTableError(err)) {
        res.status(503).json({ error: "Search analytics not available", code: "SEARCH_EVENTS_UNAVAILABLE" });
        return;
      }
      throw err;
    }
  } catch (err) {
    req.log?.error?.({ err }, "POST /search/events/convert ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Failed to record conversion" });
  }
});

export default router;
