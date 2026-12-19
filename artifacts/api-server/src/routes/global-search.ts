/**
 * Global cross-module search across Market, Auto Parts, Wholesale, Services,
 * Digital Services, Restaurant, and Séduire Beauty.
 *
 * Preserves original product IDs, modules, sellers, prices, inventory, and
 * canonical routes. Does not duplicate records into other tables.
 */
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  db,
  listingsTable,
  categoriesTable,
  usersTable,
  wholesaleProductsTable,
  wholesaleWarehousesTable,
  restaurantsTable,
  beautyBusinessesTable,
  autopartsListingsTable,
  autopartsStoresTable,
  autopartsCatalogProductsTable,
} from "@workspace/db";
import { optionalAuth } from "../middlewares/auth";
import { isPubliclyDiscoverable } from "../lib/productEligibility";
import { listingHasUsableImageSql } from "../lib/listingMedia";
import { publicListingNotQaSql } from "../lib/publicListingHygiene";
import { logger } from "../lib/logger";
import {
  canonicalizeMarketplaceCountry,
  marketplaceCountrySqlCondition,
} from "../lib/marketplaceCountryEligibility";

const router = Router();

const searchLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many search requests." },
});

export type GlobalSearchModule =
  | "market"
  | "auto-parts"
  | "wholesale"
  | "services"
  | "digital-services"
  | "restaurant"
  | "beauty";

type GlobalHit = {
  id: number | string;
  module: GlobalSearchModule;
  title: string;
  description?: string | null;
  price?: number | null;
  currency?: string | null;
  image?: string | null;
  country?: string | null;
  city?: string | null;
  sellerId?: number | null;
  sellerName?: string | null;
  inventory?: number | null;
  category?: string | null;
  canonicalRoute: string;
  matchReason: string;
};

function escapeIlike(term: string): string {
  return term.replace(/[%_\\]/g, "\\$&");
}

function parseModules(raw: unknown): GlobalSearchModule[] | null {
  if (!raw) return null;
  const list = Array.isArray(raw)
    ? raw
    : String(raw).split(",").map((s) => s.trim()).filter(Boolean);
  const allowed = new Set<GlobalSearchModule>([
    "market", "auto-parts", "wholesale", "services", "digital-services", "restaurant", "beauty",
  ]);
  const out = list.filter((m): m is GlobalSearchModule => allowed.has(m as GlobalSearchModule));
  return out.length ? out : null;
}

async function recordAnalytics(params: {
  userId?: number | null;
  query: string;
  module: string;
  country?: string | null;
  resultCount: number;
}) {
  try {
    await db.execute(sql`
      INSERT INTO search_analytics (user_id, query, module, country, result_count, source)
      VALUES (${params.userId ?? null}, ${params.query.slice(0, 300)}, ${params.module},
              ${params.country ?? null}, ${params.resultCount}, 'global_search')
    `);
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "search_analytics insert skipped");
  }
}

/** Flexa Market listings only — never misclassify as Auto Parts. */
async function searchMarket(q: string, country: string, limit: number): Promise<GlobalHit[]> {
  const pat = `%${escapeIlike(q)}%`;
  const conditions = [
    eq(listingsTable.status, "available"),
    eq(listingsTable.moderationStatus, "approved"),
    listingHasUsableImageSql(),
    publicListingNotQaSql(),
    or(ilike(listingsTable.title, pat), ilike(listingsTable.description, pat))!,
    marketplaceCountrySqlCondition(listingsTable.country, country) as any,
  ];

  const rows = await db
    .select({
      listing: listingsTable,
      categorySlug: categoriesTable.slug,
      categoryName: categoriesTable.name,
      sellerName: usersTable.name,
    })
    .from(listingsTable)
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .where(and(...conditions))
    .orderBy(desc(listingsTable.isBoosted), desc(listingsTable.createdAt))
    .limit(limit);

  const market: GlobalHit[] = [];
  for (const row of rows) {
    if (!isPubliclyDiscoverable(row.listing as any)) continue;
    market.push({
      id: row.listing.id,
      module: "market",
      title: row.listing.title,
      description: row.listing.description,
      price: row.listing.price,
      currency: row.listing.currency,
      image: Array.isArray(row.listing.images) ? row.listing.images[0] ?? null : null,
      country: row.listing.country,
      city: row.listing.city,
      sellerId: row.listing.sellerId,
      sellerName: row.sellerName,
      inventory: row.listing.stockQuantity ?? null,
      category: row.categoryName,
      canonicalRoute: `/listings/${row.listing.id}`,
      matchReason: "title_or_description",
    });
  }
  return market;
}

/**
 * Authoritative Auto Parts catalog — queries autoparts_listings (+ optional catalog),
 * never the market listings table.
 */
async function searchAutoParts(q: string, country: string, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const conditions = [
      eq(autopartsListingsTable.status, "published"),
      eq(autopartsStoresTable.status, "approved"),
      or(
        ilike(autopartsListingsTable.title, pat),
        ilike(autopartsListingsTable.description, pat),
        ilike(autopartsListingsTable.brand, pat),
        ilike(autopartsListingsTable.oem, pat),
        ilike(autopartsCatalogProductsTable.canonicalName, pat),
        ilike(autopartsCatalogProductsTable.brand, pat),
      )!,
      sql`lower(coalesce(${autopartsListingsTable.country}, ${autopartsStoresTable.country}, '')) = lower(${country})`,
    ];

    const rows = await db
      .select({
        listing: autopartsListingsTable,
        store: autopartsStoresTable,
        catalog: autopartsCatalogProductsTable,
      })
      .from(autopartsListingsTable)
      .innerJoin(autopartsStoresTable, eq(autopartsListingsTable.storeId, autopartsStoresTable.id))
      .leftJoin(
        autopartsCatalogProductsTable,
        eq(autopartsListingsTable.catalogProductId, autopartsCatalogProductsTable.id),
      )
      .where(and(...conditions))
      .orderBy(desc(autopartsListingsTable.publishedAt), desc(autopartsListingsTable.id))
      .limit(limit);

    return rows.map((row): GlobalHit => {
      const photos = Array.isArray(row.listing.photos) ? row.listing.photos : [];
      const price =
        typeof row.listing.priceMinor === "number"
          ? Math.round(row.listing.priceMinor) / 100
          : null;
      return {
        id: row.listing.id,
        module: "auto-parts",
        title: row.listing.title,
        description: row.listing.description,
        price,
        currency: row.listing.currency ?? "USD",
        image: photos[0] ?? row.catalog?.imageUrl ?? row.store.logoUrl ?? null,
        country: row.listing.country ?? row.store.country,
        city: row.listing.city ?? row.store.city,
        sellerId: row.store.ownerId,
        sellerName: row.store.name,
        inventory: row.listing.quantity ?? null,
        category: row.listing.brand ?? row.catalog?.brand ?? null,
        canonicalRoute: `/autoparts/product/${row.listing.id}`,
        matchReason: "autoparts_title_brand_oem",
      };
    });
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "autoparts global search skipped");
    return [];
  }
}

async function searchWholesale(q: string, country: string, limit: number) {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const conditions = [
      eq(wholesaleProductsTable.status, "active"),
      or(
        ilike(wholesaleProductsTable.title, pat),
        ilike(wholesaleProductsTable.description, pat),
      )!,
      eq(wholesaleWarehousesTable.verificationStatus, "verified"),
      eq(wholesaleWarehousesTable.isActive, true),
      sql`lower(coalesce(${wholesaleProductsTable.country}, '')) = lower(${country})`,
    ];
    const rows = await db
      .select({
        product: wholesaleProductsTable,
        sellerName: usersTable.name,
      })
      .from(wholesaleProductsTable)
      .innerJoin(
        wholesaleWarehousesTable,
        and(
          eq(wholesaleWarehousesTable.id, wholesaleProductsTable.warehouseId),
          sql`${wholesaleWarehousesTable.sellerId} = ${wholesaleProductsTable.sellerId}`,
        ),
      )
      .leftJoin(usersTable, eq(wholesaleProductsTable.sellerId, usersTable.id))
      .where(and(...conditions))
      .orderBy(desc(wholesaleProductsTable.createdAt))
      .limit(limit);

    return rows.map((row): GlobalHit => ({
      id: row.product.id,
      module: "wholesale",
      title: row.product.title,
      description: row.product.description,
      price: row.product.unitPrice ?? null,
      currency: row.product.currency ?? "USD",
      image: Array.isArray(row.product.images) ? row.product.images[0] ?? null : null,
      country: row.product.country,
      city: row.product.city ?? null,
      sellerId: row.product.sellerId,
      sellerName: row.sellerName,
      inventory: row.product.stockQuantity ?? null,
      category: row.product.category ?? null,
      canonicalRoute: `/wholesale/products/${row.product.id}`,
      matchReason: "wholesale_title_or_description",
    }));
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "wholesale global search skipped");
    return [] as GlobalHit[];
  }
}

async function searchServices(q: string, country: string, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    // Discovery uses status='approved' and catalog_only=false — match that contract.
    const rows = await db.execute(sql`
      SELECT id, name AS title, description, country, city, owner_id AS seller_id, cover_url, logo_url
      FROM services_businesses
      WHERE status = 'approved'
        AND COALESCE(catalog_only, false) = false
        AND (name ILIKE ${pat} OR COALESCE(description, '') ILIKE ${pat})
        AND lower(coalesce(country, '')) = lower(${country})
      ORDER BY id DESC
      LIMIT ${limit}
    `);
    const list = (rows as unknown as { rows?: any[] }).rows ?? (rows as unknown as any[]);
    return (list || []).map((row: any): GlobalHit => ({
      id: row.id,
      module: "services",
      title: String(row.title || ""),
      description: row.description ?? null,
      country: row.country ?? null,
      city: row.city ?? null,
      sellerId: row.seller_id ?? null,
      image: row.cover_url || row.logo_url || null,
      canonicalRoute: `/services/${row.id}`,
      matchReason: "services_text",
    }));
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "services global search skipped");
    return [];
  }
}

async function searchDigitalServices(q: string, country: string, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const rows = await db.execute(sql`
      SELECT id, title, description, country, seller_id, cover_image
      FROM digital_service_listings
      WHERE status = 'published'
        AND (title ILIKE ${pat} OR COALESCE(description, '') ILIKE ${pat})
        AND lower(coalesce(country, '')) = lower(${country})
      ORDER BY id DESC
      LIMIT ${limit}
    `);
    const list = (rows as unknown as { rows?: any[] }).rows ?? (rows as unknown as any[]);
    return (list || []).map((row: any): GlobalHit => ({
      id: row.id,
      module: "digital-services",
      title: String(row.title || ""),
      description: row.description ?? null,
      country: row.country ?? null,
      sellerId: row.seller_id ?? null,
      image: row.cover_image ?? null,
      canonicalRoute: `/services/digital/${row.id}`,
      matchReason: "digital_services_text",
    }));
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "digital services global search skipped");
    return [];
  }
}

async function searchRestaurants(q: string, country: string, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const conditions = [
      or(
        eq(restaurantsTable.status, "published"),
        eq(restaurantsTable.status, "approved"),
      )!,
      or(ilike(restaurantsTable.name, pat), ilike(restaurantsTable.description, pat))!,
      sql`lower(${restaurantsTable.country}) = lower(${country})`,
    ];
    const rows = await db
      .select()
      .from(restaurantsTable)
      .where(and(...conditions))
      .orderBy(desc(restaurantsTable.id))
      .limit(limit);
    return rows.map((row): GlobalHit => ({
      id: row.id,
      module: "restaurant",
      title: row.name,
      description: row.description,
      country: row.country,
      city: row.city,
      sellerId: row.ownerId,
      image: row.coverUrl || row.logoUrl,
      canonicalRoute: `/restaurant/${row.id}`,
      matchReason: "restaurant_text",
    }));
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "restaurant global search skipped");
    return [];
  }
}

async function searchBeauty(q: string, country: string, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const conditions = [
      eq(beautyBusinessesTable.status, "approved"),
      or(ilike(beautyBusinessesTable.name, pat), ilike(beautyBusinessesTable.description, pat))!,
      sql`lower(${beautyBusinessesTable.country}) = lower(${country})`,
    ];
    const rows = await db
      .select()
      .from(beautyBusinessesTable)
      .where(and(...conditions))
      .orderBy(desc(beautyBusinessesTable.id))
      .limit(limit);
    return rows.map((row): GlobalHit => ({
      id: row.id,
      module: "beauty",
      title: row.name,
      description: row.description,
      country: row.country,
      city: row.city,
      sellerId: row.ownerId,
      image: row.coverUrl || row.logoUrl,
      canonicalRoute: `/beauty/${row.id}`,
      matchReason: "beauty_text",
    }));
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "beauty global search skipped");
    return [];
  }
}

/**
 * Programmatic cross-module search for Smart Scan / visual pipelines.
 * Requires an authoritative buyer country (fail-closed callers must enforce).
 */
export async function runGlobalSearchQuery(opts: {
  q: string;
  country: string;
  limit?: number;
  modules?: GlobalSearchModule[] | null;
}): Promise<{ results: GlobalHit[]; groups: Partial<Record<GlobalSearchModule, GlobalHit[]>> }> {
  const q = String(opts.q || "").trim().slice(0, 200);
  const country = String(opts.country || "").trim();
  const limit = Math.min(40, Math.max(5, Number(opts.limit ?? 20) || 20));
  const modules = opts.modules ?? null;
  if (q.length < 2 || !country) {
    return { results: [], groups: {} };
  }

  const want = (m: GlobalSearchModule) => !modules || modules.includes(m);
  const groups: Partial<Record<GlobalSearchModule, GlobalHit[]>> = {};
  const tasks: Array<Promise<void>> = [];

  if (want("market")) {
    tasks.push(searchMarket(q, country, limit).then((rows) => { groups.market = rows; }));
  }
  if (want("auto-parts")) {
    tasks.push(searchAutoParts(q, country, limit).then((rows) => { groups["auto-parts"] = rows; }));
  }
  if (want("wholesale")) {
    tasks.push(searchWholesale(q, country, limit).then((rows) => { groups.wholesale = rows; }));
  }
  if (want("services")) {
    tasks.push(searchServices(q, country, limit).then((rows) => { groups.services = rows; }));
  }
  if (want("digital-services")) {
    tasks.push(searchDigitalServices(q, country, limit).then((rows) => { groups["digital-services"] = rows; }));
  }
  if (want("restaurant")) {
    tasks.push(searchRestaurants(q, country, limit).then((rows) => { groups.restaurant = rows; }));
  }
  if (want("beauty")) {
    tasks.push(searchBeauty(q, country, limit).then((rows) => { groups.beauty = rows; }));
  }

  await Promise.all(tasks);
  return { results: Object.values(groups).flat(), groups };
}

/**
 * GET /api/search/global?q=&modules=&country=&limit=
 * POST /api/search/global { q, modules, country, limit }
 */
async function handleGlobalSearch(req: Request, res: Response): Promise<void> {
  const body = req.method === "POST" ? req.body || {} : {};
  const q = String(body.q ?? req.query.q ?? "").trim().slice(0, 200);
  if (q.length < 2) {
    res.status(400).json({ error: "Query must be at least 2 characters" });
    return;
  }

  const modules = parseModules(body.modules ?? req.query.modules);
  const limit = Math.min(40, Math.max(5, Number(body.limit ?? req.query.limit ?? 20) || 20));
  const isAdmin = Boolean(req.user?.isSuperAdmin || req.user?.isAdmin);
  const rawQueryCountry = (body.country ?? req.query.country ?? null) as string | null;
  const requestedCountry = canonicalizeMarketplaceCountry(rawQueryCountry);
  const profileCountry = canonicalizeMarketplaceCountry(req.user?.country ?? null);
  const adminAll = isAdmin && !requestedCountry;
  const resolvedCountry = requestedCountry ?? (isAdmin ? null : profileCountry);

  // Fail closed: non-admin callers without a trusted country cannot browse catalogs.
  if (!isAdmin && !resolvedCountry) {
    res.status(400).json({
      error: req.userId
        ? "Your account country is required to search. Update your profile country."
        : "Select a marketplace country before searching.",
      code: "COUNTRY_REQUIRED",
      query: q,
      total: 0,
      groups: {},
      results: [],
    });
    return;
  }

  // Super Admin without a filter may search across countries; pass a sentinel only when needed.
  // For admin all-countries mode we still require each module search to handle null carefully —
  // use empty string skip is unsafe; run per-module without country only for admins.
  const country = resolvedCountry;
  const adminAllCountries = Boolean(adminAll);

  const want = (m: GlobalSearchModule) => !modules || modules.includes(m);
  const results: Record<string, GlobalHit[]> = {};
  const tasks: Array<Promise<void>> = [];

  // When admin browses all countries, use a broad SQL bypass via optional country helper.
  const countryOrAll = adminAllCountries ? null : (country as string);

  if (want("market") || !modules) {
    tasks.push(
      (async () => {
        if (countryOrAll) {
          results.market = await searchMarket(q, countryOrAll, limit);
        } else if (adminAllCountries) {
          // Admin: reuse market search without country by temporarily querying via raw path
          const pat = `%${escapeIlike(q)}%`;
          const rows = await db
            .select({
              listing: listingsTable,
              categoryName: categoriesTable.name,
              sellerName: usersTable.name,
            })
            .from(listingsTable)
            .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
            .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
            .where(and(
              eq(listingsTable.status, "available"),
              eq(listingsTable.moderationStatus, "approved"),
              listingHasUsableImageSql(),
              publicListingNotQaSql(),
              or(ilike(listingsTable.title, pat), ilike(listingsTable.description, pat))!,
            ))
            .orderBy(desc(listingsTable.isBoosted), desc(listingsTable.createdAt))
            .limit(limit);
          results.market = rows
            .filter((row) => isPubliclyDiscoverable(row.listing as any))
            .map((row): GlobalHit => ({
              id: row.listing.id,
              module: "market",
              title: row.listing.title,
              description: row.listing.description,
              price: row.listing.price,
              currency: row.listing.currency,
              image: Array.isArray(row.listing.images) ? row.listing.images[0] ?? null : null,
              country: row.listing.country,
              city: row.listing.city,
              sellerId: row.listing.sellerId,
              sellerName: row.sellerName,
              inventory: row.listing.stockQuantity ?? null,
              category: row.categoryName,
              canonicalRoute: `/listings/${row.listing.id}`,
              matchReason: "title_or_description",
            }));
        }
      })(),
    );
  }

  if (want("auto-parts") || !modules) {
    tasks.push(
      (async () => {
        if (countryOrAll) {
          results["auto-parts"] = await searchAutoParts(q, countryOrAll, limit);
          return;
        }
        if (!adminAllCountries) return;
        try {
          const pat = `%${escapeIlike(q)}%`;
          const rows = await db
            .select({
              listing: autopartsListingsTable,
              store: autopartsStoresTable,
            })
            .from(autopartsListingsTable)
            .innerJoin(autopartsStoresTable, eq(autopartsListingsTable.storeId, autopartsStoresTable.id))
            .where(and(
              eq(autopartsListingsTable.status, "published"),
              eq(autopartsStoresTable.status, "approved"),
              or(
                ilike(autopartsListingsTable.title, pat),
                ilike(autopartsListingsTable.description, pat),
                ilike(autopartsListingsTable.brand, pat),
                ilike(autopartsListingsTable.oem, pat),
              )!,
            ))
            .orderBy(desc(autopartsListingsTable.id))
            .limit(limit);
          results["auto-parts"] = rows.map((row): GlobalHit => ({
            id: row.listing.id,
            module: "auto-parts",
            title: row.listing.title,
            description: row.listing.description,
            price: typeof row.listing.priceMinor === "number" ? row.listing.priceMinor / 100 : null,
            currency: row.listing.currency ?? "USD",
            image: Array.isArray(row.listing.photos) ? row.listing.photos[0] ?? null : null,
            country: row.listing.country ?? row.store.country,
            city: row.listing.city ?? row.store.city,
            sellerId: row.store.ownerId,
            sellerName: row.store.name,
            inventory: row.listing.quantity ?? null,
            canonicalRoute: `/autoparts/product/${row.listing.id}`,
            matchReason: "autoparts_title_brand_oem",
          }));
        } catch (err) {
          logger.warn({ err: (err as Error)?.message }, "admin autoparts search skipped");
          results["auto-parts"] = [];
        }
      })(),
    );
  }

  if ((want("wholesale") || !modules) && countryOrAll) {
    tasks.push(searchWholesale(q, countryOrAll, limit).then((rows) => { results.wholesale = rows; }));
  }
  if ((want("services") || !modules) && countryOrAll) {
    tasks.push(searchServices(q, countryOrAll, limit).then((rows) => { results.services = rows; }));
  }
  if ((want("digital-services") || !modules) && countryOrAll) {
    tasks.push(searchDigitalServices(q, countryOrAll, limit).then((rows) => { results["digital-services"] = rows; }));
  }
  if ((want("restaurant") || !modules) && countryOrAll) {
    tasks.push(searchRestaurants(q, countryOrAll, limit).then((rows) => { results.restaurant = rows; }));
  }
  if ((want("beauty") || !modules) && countryOrAll) {
    tasks.push(searchBeauty(q, countryOrAll, limit).then((rows) => { results.beauty = rows; }));
  }

  await Promise.all(tasks);

  const flat = Object.values(results).flat();

  await recordAnalytics({
    userId: req.userId ?? null,
    query: q,
    module: modules?.join(",") || "all",
    country: countryOrAll || (adminAllCountries ? "ALL" : null),
    resultCount: flat.length,
  });

  const restoreToken = Buffer.from(
    JSON.stringify({ q, modules, country: countryOrAll, ts: Date.now() }),
  ).toString("base64url");

  res.json({
    query: q,
    country: countryOrAll || (adminAllCountries ? null : country),
    modules: modules || "all",
    total: flat.length,
    groups: results,
    results: flat,
    restoreToken,
  });
}

router.get("/search/global", optionalAuth, searchLimiter, handleGlobalSearch);
router.post("/search/global", optionalAuth, searchLimiter, handleGlobalSearch);

export default router;
