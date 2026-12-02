/**
 * Global cross-module search across Market, Auto Parts, Wholesale, Services,
 * Digital Services, Restaurant, and Séduire Beauty.
 *
 * Preserves original product IDs, modules, sellers, prices, inventory, and
 * canonical routes. Does not duplicate records.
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
} from "@workspace/db";
import { optionalAuth } from "../middlewares/auth";
import { isPubliclyDiscoverable } from "../lib/productEligibility";
import { logger } from "../lib/logger";
import { resolveBuyerCountry } from "../lib/wholesaleCountry";
import { fromMinorUnits } from "../lib/autoparts";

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

async function searchMarketAndAutoParts(q: string, country: string | null, limit: number) {
  const pat = `%${escapeIlike(q)}%`;
  const conditions = [
    eq(listingsTable.status, "available"),
    or(ilike(listingsTable.title, pat), ilike(listingsTable.description, pat))!,
  ];
  if (country) {
    conditions.push(sql`lower(coalesce(${listingsTable.country}, '')) = lower(${country})`);
  }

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
  const autoParts: GlobalHit[] = [];

  for (const row of rows) {
    if (!isPubliclyDiscoverable(row.listing as any)) continue;
    const slug = String(row.categorySlug || "");
    const isAuto =
      slug === "auto-parts" ||
      slug.includes("auto-part") ||
      /auto\s*parts?/i.test(String(row.categoryName || ""));
    const hit: GlobalHit = {
      id: row.listing.id,
      module: isAuto ? "auto-parts" : "market",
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
    };
    if (isAuto) autoParts.push(hit);
    else market.push(hit);
  }
  return { market, autoParts };
}

/** True Flexa Auto Parts listings (autoparts_listings) — never marketplace listing IDs. */
async function searchAutopartsModule(q: string, country: string | null, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const conditions = [
      eq(autopartsListingsTable.status, "published"),
      sql`lower(${autopartsStoresTable.status}) = 'approved'`,
      or(
        ilike(autopartsListingsTable.title, pat),
        ilike(autopartsListingsTable.brand, pat),
        ilike(autopartsListingsTable.oem, pat),
        ilike(autopartsListingsTable.description, pat),
      )!,
    ];
    if (country) {
      conditions.push(sql`lower(coalesce(${autopartsListingsTable.country}, ${autopartsStoresTable.country}, '')) = lower(${country})`);
    }
    const rows = await db
      .select({
        listing: autopartsListingsTable,
        store: autopartsStoresTable,
      })
      .from(autopartsListingsTable)
      .innerJoin(autopartsStoresTable, eq(autopartsStoresTable.id, autopartsListingsTable.storeId))
      .where(and(...conditions))
      .orderBy(desc(autopartsListingsTable.updatedAt))
      .limit(limit);

    return rows.map((row): GlobalHit => {
      const photos = Array.isArray(row.listing.photos) ? (row.listing.photos as string[]) : [];
      return {
        id: row.listing.id,
        module: "auto-parts",
        title: row.listing.title,
        description: row.listing.description,
        price: fromMinorUnits(row.listing.priceMinor, row.listing.currency),
        currency: row.listing.currency ?? "USD",
        image: photos[0] ?? null,
        country: row.listing.country || row.store.country,
        city: row.listing.city || row.store.city,
        sellerId: row.store.ownerId,
        sellerName: row.store.name,
        inventory: row.listing.quantity ?? null,
        category: row.listing.brand ?? null,
        canonicalRoute: `/autoparts/product/${row.listing.id}`,
        matchReason: "autoparts_title_brand_oem",
      };
    });
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "autoparts global search skipped");
    return [];
  }
}

async function searchWholesale(q: string, country: string | null, limit: number) {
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
    ];
    if (country) {
      conditions.push(sql`lower(coalesce(${wholesaleProductsTable.country}, '')) = lower(${country})`);
    }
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

async function searchServices(q: string, country: string | null, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const rows = await db.execute(sql`
      SELECT id, name AS title, description, country, city, owner_id AS seller_id
      FROM services_businesses
      WHERE status = 'active'
        AND (name ILIKE ${pat} OR COALESCE(description, '') ILIKE ${pat})
        ${country ? sql`AND lower(coalesce(country, '')) = lower(${country})` : sql``}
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
      canonicalRoute: `/services/business/${row.id}`,
      matchReason: "services_text",
    }));
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "services global search skipped");
    return [];
  }
}

async function searchDigitalServices(q: string, country: string | null, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const rows = await db.execute(sql`
      SELECT id, title, description, country, seller_id, cover_image
      FROM digital_service_listings
      WHERE status = 'published'
        AND (title ILIKE ${pat} OR COALESCE(description, '') ILIKE ${pat})
        ${country ? sql`AND lower(coalesce(country, '')) = lower(${country})` : sql``}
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

async function searchRestaurants(q: string, country: string | null, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const conditions = [
      eq(restaurantsTable.status, "published"),
      or(ilike(restaurantsTable.name, pat), ilike(restaurantsTable.description, pat))!,
    ];
    if (country) {
      conditions.push(sql`lower(${restaurantsTable.country}) = lower(${country})`);
    }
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

async function searchBeauty(q: string, country: string | null, limit: number): Promise<GlobalHit[]> {
  try {
    const pat = `%${escapeIlike(q)}%`;
    const conditions = [
      eq(beautyBusinessesTable.status, "approved"),
      or(ilike(beautyBusinessesTable.name, pat), ilike(beautyBusinessesTable.description, pat))!,
    ];
    if (country) {
      conditions.push(sql`lower(${beautyBusinessesTable.country}) = lower(${country})`);
    }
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
      canonicalRoute: `/beauty/business/${row.id}`,
      matchReason: "beauty_text",
    }));
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "beauty global search skipped");
    return [];
  }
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
  const resolved = resolveBuyerCountry({
    queryCountry: (body.country ?? req.query.country ?? null) as string | null,
    profileCountry: req.user?.country ?? null,
    admin: Boolean(req.user?.isSuperAdmin || req.user?.isAdmin),
  });
  const country = resolved.country;

  const want = (m: GlobalSearchModule) => !modules || modules.includes(m);
  const results: Record<string, GlobalHit[]> = {};
  const tasks: Array<Promise<void>> = [];

  if (want("market") || want("auto-parts") || !modules) {
    tasks.push(
      (async () => {
        const [{ market, autoParts }, dedicated] = await Promise.all([
          searchMarketAndAutoParts(q, country, limit),
          searchAutopartsModule(q, country, limit),
        ]);
        if (want("market") || !modules) results.market = market;
        // Dedicated Autoparts listings first (correct /autoparts/product/:id routes).
        const seen = new Set(dedicated.map((r) => Number(r.id)));
        const merged = [
          ...dedicated,
          ...autoParts.filter((h) => !seen.has(Number(h.id))),
        ];
        if (merged.length && (want("auto-parts") || want("market") || !modules)) {
          results["auto-parts"] = merged;
        }
      })(),
    );
  }

  if (want("wholesale") || !modules) {
    tasks.push(searchWholesale(q, country, limit).then((rows) => { results.wholesale = rows; }));
  }
  if (want("services") || !modules) {
    tasks.push(searchServices(q, country, limit).then((rows) => { results.services = rows; }));
  }
  if (want("digital-services") || !modules) {
    tasks.push(searchDigitalServices(q, country, limit).then((rows) => { results["digital-services"] = rows; }));
  }
  if (want("restaurant") || !modules) {
    tasks.push(searchRestaurants(q, country, limit).then((rows) => { results.restaurant = rows; }));
  }
  if (want("beauty") || !modules) {
    tasks.push(searchBeauty(q, country, limit).then((rows) => { results.beauty = rows; }));
  }

  await Promise.all(tasks);

  const flat = Object.values(results).flat();

  await recordAnalytics({
    userId: req.userId ?? null,
    query: q,
    module: modules?.join(",") || "all",
    country,
    resultCount: flat.length,
  });

  const restoreToken = Buffer.from(
    JSON.stringify({ q, modules, country, ts: Date.now() }),
  ).toString("base64url");

  res.json({
    query: q,
    country,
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
