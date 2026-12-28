import { matchesCatalogCountry, catalogFilter, type CatalogTable } from "./catalogScope";
import { countDigitalCatalog, listDigitalCatalog } from "./digitalCatalogModeration";
/**
 * Persistent auto-approve worker for module publications.
 * Safe under retries / multi-worker: only rows still `under_review` with
 * `auto_approve_at <= now` flip to approved.
 */
import { and, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  beautyBusinessesTable,
  beautyServicesTable,
  servicesBusinessesTable,
  servicesOfferingsTable,
  restaurantsTable,
  restaurantDishModelsTable,
  restaurantDailyMenuItemsTable,
  autopartsStoresTable,
  autopartsListingsTable,
  wholesaleWarehousesTable,
  wholesaleProductsTable,
} from "@workspace/db";
import {
  approveModuleReviewFields,
  moduleReviewNow,
  type ModulePublicationKey,
} from "./modulePublicationReview";
import { notifyRestaurantReview } from "./restaurantReviewNotify";
import { assertCountryAllowsPublicOps } from "./restaurantCountryPolicy";
import { getRestaurantCountry, hasBlockingExpiredOrMissingPermits } from "./restaurantCountryStore";

export type ModuleReviewQueueItem = {
  module: ModulePublicationKey;
  entityKind: "business" | "item";
  entityTable: string;
  entityId: number;
  parentEntityId: number | null;
  ownerId: number | null;
  country: string | null;
  title: string;
  status: string;
  reviewSubmittedAt: string | null;
  autoApproveAt: string | null;
  rejectionReason: string | null;
  rejectedAt: string | null;
  rejectedBy: number | null;
  coverImage?: string | null;
  description?: string | null;
};

function iso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  return Number.isNaN(x.getTime()) ? null : x.toISOString();
}

async function autoApproveBeautyBusinesses(now: Date): Promise<number> {
  const approved = approveModuleReviewFields({ approvedAt: now, bySystem: true });
  const rows = await db
    .update(beautyBusinessesTable)
    .set({
      status: "approved",
      publishedAt: approved.publishedAt,
      rejectionReason: null,
      rejectedAt: null,
      rejectedBy: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      inArray(beautyBusinessesTable.status, ["under_review", "submitted"]),
      isNotNull(beautyBusinessesTable.autoApproveAt),
      lte(beautyBusinessesTable.autoApproveAt, now),
    ))
    .returning({ id: beautyBusinessesTable.id });
  return rows.length;
}

async function autoApproveBeautyServices(now: Date): Promise<number> {
  const approved = approveModuleReviewFields({ approvedAt: now, bySystem: true });
  const rows = await db
    .update(beautyServicesTable)
    .set({
      reviewStatus: "approved",
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(beautyServicesTable.reviewStatus, "under_review"),
      isNotNull(beautyServicesTable.autoApproveAt),
      lte(beautyServicesTable.autoApproveAt, now),
    ))
    .returning({ id: beautyServicesTable.id });
  return rows.length;
}

async function autoApproveServicesBusinesses(now: Date): Promise<number> {
  const approved = approveModuleReviewFields({ approvedAt: now, bySystem: true });
  const rows = await db
    .update(servicesBusinessesTable)
    .set({
      status: "approved",
      publishedAt: approved.publishedAt,
      rejectionReason: null,
      rejectedAt: null,
      rejectedBy: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      inArray(servicesBusinessesTable.status, ["under_review", "submitted"]),
      isNotNull(servicesBusinessesTable.autoApproveAt),
      lte(servicesBusinessesTable.autoApproveAt, now),
    ))
    .returning({ id: servicesBusinessesTable.id });
  return rows.length;
}

async function autoApproveServicesOfferings(now: Date): Promise<number> {
  const rows = await db
    .update(servicesOfferingsTable)
    .set({
      reviewStatus: "approved",
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(servicesOfferingsTable.reviewStatus, "under_review"),
      isNotNull(servicesOfferingsTable.autoApproveAt),
      lte(servicesOfferingsTable.autoApproveAt, now),
    ))
    .returning({ id: servicesOfferingsTable.id });
  return rows.length;
}

async function autoApproveRestaurants(now: Date): Promise<number> {
  const approved = approveModuleReviewFields({ approvedAt: now, bySystem: true });
  // Match admin approve hard gates: never auto-publish without IDV + food safety + open country.
  const due = await db
    .select({
      id: restaurantsTable.id,
      name: restaurantsTable.name,
      ownerId: restaurantsTable.ownerId,
      country: restaurantsTable.country,
      businessType: restaurantsTable.businessType,
    })
    .from(restaurantsTable)
    .where(and(
      inArray(restaurantsTable.status, ["under_review", "submitted"]),
      isNotNull(restaurantsTable.autoApproveAt),
      lte(restaurantsTable.autoApproveAt, now),
      eq(restaurantsTable.identityStatus, "verified"),
      eq(restaurantsTable.foodSafetyCompleted, true),
      isNotNull(restaurantsTable.foodResponsibilityAcceptedAt),
    ));

  const rows: Array<{ id: number; name: string; ownerId: number }> = [];
  for (const candidate of due) {
    const countryRow = await getRestaurantCountry(candidate.country);
    if (!assertCountryAllowsPublicOps(countryRow, { businessType: candidate.businessType }).ok) continue;
    if (await hasBlockingExpiredOrMissingPermits(candidate.id, candidate.country, candidate.businessType)) continue;
    const [updated] = await db
      .update(restaurantsTable)
      .set({
        status: "published",
        publishedAt: approved.publishedAt,
        rejectionReason: null,
        rejectedAt: null,
        rejectedBy: null,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(restaurantsTable.id, candidate.id),
        eq(restaurantsTable.businessType, candidate.businessType),
        inArray(restaurantsTable.status, ["under_review", "submitted"]),
      ))
      .returning({
        id: restaurantsTable.id,
        name: restaurantsTable.name,
        ownerId: restaurantsTable.ownerId,
      });
    if (updated) rows.push(updated);
  }

  for (const row of rows) {
    void notifyRestaurantReview({
      ownerId: row.ownerId,
      restaurantId: row.id,
      businessName: row.name,
      kind: "publication",
      event: "approved",
    });
  }
  return rows.length;
}

async function autoApproveRestaurantDishes(now: Date): Promise<number> {
  const dishes = await db
    .update(restaurantDishModelsTable)
    .set({
      reviewStatus: "approved",
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(restaurantDishModelsTable.reviewStatus, "under_review"),
      isNotNull(restaurantDishModelsTable.autoApproveAt),
      lte(restaurantDishModelsTable.autoApproveAt, now),
    ))
    .returning({ id: restaurantDishModelsTable.id });

  const items = await db
    .update(restaurantDailyMenuItemsTable)
    .set({
      reviewStatus: "approved",
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(restaurantDailyMenuItemsTable.reviewStatus, "under_review"),
      isNotNull(restaurantDailyMenuItemsTable.autoApproveAt),
      lte(restaurantDailyMenuItemsTable.autoApproveAt, now),
    ))
    .returning({ id: restaurantDailyMenuItemsTable.id });

  return dishes.length + items.length;
}

async function autoApproveAutopartsStores(now: Date): Promise<number> {
  const approved = approveModuleReviewFields({ approvedAt: now, bySystem: true });
  const rows = await db
    .update(autopartsStoresTable)
    .set({
      status: "approved",
      verified: true,
      verifiedAt: approved.publishedAt,
      publishedAt: approved.publishedAt,
      rejectionReason: null,
      rejectedAt: null,
      rejectedBy: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      inArray(autopartsStoresTable.status, ["under_review", "submitted"]),
      isNotNull(autopartsStoresTable.autoApproveAt),
      lte(autopartsStoresTable.autoApproveAt, now),
    ))
    .returning({ id: autopartsStoresTable.id });
  return rows.length;
}

async function autoApproveAutopartsListings(now: Date): Promise<number> {
  const rows = await db
    .update(autopartsListingsTable)
    .set({
      reviewStatus: "approved",
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(autopartsListingsTable.reviewStatus, "under_review"),
      isNotNull(autopartsListingsTable.autoApproveAt),
      lte(autopartsListingsTable.autoApproveAt, now),
    ))
    .returning({ id: autopartsListingsTable.id });
  return rows.length;
}

async function autoApproveWholesaleWarehouses(now: Date): Promise<number> {
  const approved = approveModuleReviewFields({ approvedAt: now, bySystem: true });
  // Incomplete warehouses (missing required contact / address) must never auto-verify.
  const rows = await db
    .update(wholesaleWarehousesTable)
    .set({
      verificationStatus: "verified",
      verifiedAt: approved.publishedAt,
      rejectionReason: null,
      rejectedAt: null,
      rejectedBy: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      inArray(wholesaleWarehousesTable.verificationStatus, [
        "pending",
        "under_review",
        "manual_review",
        "auto_review",
      ]),
      isNotNull(wholesaleWarehousesTable.autoApproveAt),
      lte(wholesaleWarehousesTable.autoApproveAt, now),
      sql`char_length(trim(coalesce(${wholesaleWarehousesTable.name}, ''))) >= 2`,
      sql`char_length(trim(coalesce(${wholesaleWarehousesTable.country}, ''))) > 0`,
      sql`char_length(trim(coalesce(${wholesaleWarehousesTable.city}, ''))) > 0`,
      sql`char_length(trim(coalesce(${wholesaleWarehousesTable.address}, ''))) > 0`,
      sql`coalesce(${wholesaleWarehousesTable.email}, '') ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'`,
      sql`coalesce(${wholesaleWarehousesTable.phone}, '') ~ '^\\+[1-9]\\d{7,14}$'`,
      sql`coalesce((${wholesaleWarehousesTable.verificationEvidence} ->> 'identityVerified'), 'false') = 'true'`,
    ))
    .returning({ id: wholesaleWarehousesTable.id });
  return rows.length;
}

async function autoApproveWholesaleProducts(now: Date): Promise<number> {
  const rows = await db
    .update(wholesaleProductsTable)
    .set({
      reviewStatus: "approved",
      rejectedAt: null,
      rejectedBy: null,
      rejectionReason: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(wholesaleProductsTable.reviewStatus, "under_review"),
      isNotNull(wholesaleProductsTable.autoApproveAt),
      lte(wholesaleProductsTable.autoApproveAt, now),
    ))
    .returning({ id: wholesaleProductsTable.id });
  return rows.length;
}

export async function sweepModulePublicationReviews(now: Date = moduleReviewNow()): Promise<{
  approved: number;
  at: string;
}> {
  const counts = await Promise.all([
    autoApproveBeautyBusinesses(now),
    autoApproveBeautyServices(now),
    autoApproveServicesBusinesses(now),
    autoApproveServicesOfferings(now),
    autoApproveRestaurants(now),
    autoApproveRestaurantDishes(now),
    autoApproveAutopartsStores(now),
    autoApproveAutopartsListings(now),
    autoApproveWholesaleWarehouses(now),
    autoApproveWholesaleProducts(now),
  ]);
  return {
    approved: counts.reduce((a, b) => a + b, 0),
    at: now.toISOString(),
  };
}

export type ModuleReviewCounters = {
  module: ModulePublicationKey;
  totalSubmitted: number;
  underReview: number;
  approved: number;
  rejected: number;
};

function dateBounds(from?: string | null, to?: string | null): { from: Date | null; to: Date | null } {
  const fromD = from ? new Date(from) : null;
  const toD = to ? new Date(to) : null;
  return {
    from: fromD && !Number.isNaN(fromD.getTime()) ? fromD : null,
    to: toD && !Number.isNaN(toD.getTime()) ? toD : null,
  };
}

function submittedInRangeSql(column: any, from: Date | null, to: Date | null) {
  const parts = [isNotNull(column)];
  if (from) parts.push(sql`${column} >= ${from}`);
  if (to) parts.push(sql`${column} <= ${to}`);
  return and(...parts);
}

async function countBusinessQueue(
  table: any,
  statusCol: any,
  submittedCol: any,
  name: CatalogTable,
  opts: { from: Date | null; to: Date | null; countries?: string[] | null },
): Promise<Omit<ModuleReviewCounters, "module">> {
  const where = [submittedInRangeSql(submittedCol, opts.from, opts.to)];
  where.push(catalogFilter(name, opts.countries));
  const [row] = await db
    .select({
      totalSubmitted: sql<number>`count(*)::int`,
      underReview: sql<number>`count(*) FILTER (WHERE ${statusCol} IN ('under_review', 'submitted', 'pending'))::int`,
      approved: sql<number>`count(*) FILTER (WHERE ${statusCol} IN ('approved', 'published', 'verified'))::int`,
      rejected: sql<number>`count(*) FILTER (WHERE ${statusCol} = 'rejected')::int`,
    })
    .from(table)
    .where(and(...where));
  return {
    totalSubmitted: Number(row?.totalSubmitted || 0),
    underReview: Number(row?.underReview || 0),
    approved: Number(row?.approved || 0),
    rejected: Number(row?.rejected || 0),
  };
}

async function countItemQueue(
  table: any,
  reviewStatusCol: any,
  submittedCol: any,
  name: CatalogTable,
  opts: { from: Date | null; to: Date | null; countries?: string[] | null },
): Promise<Omit<ModuleReviewCounters, "module">> {
  const where = [submittedInRangeSql(submittedCol, opts.from, opts.to)];
  where.push(catalogFilter(name, opts.countries));
  const [row] = await db
    .select({
      totalSubmitted: sql<number>`count(*)::int`,
      underReview: sql<number>`count(*) FILTER (WHERE ${reviewStatusCol} = 'under_review')::int`,
      approved: sql<number>`count(*) FILTER (WHERE ${reviewStatusCol} = 'approved')::int`,
      rejected: sql<number>`count(*) FILTER (WHERE ${reviewStatusCol} = 'rejected')::int`,
    })
    .from(table)
    .where(and(...where));
  return {
    totalSubmitted: Number(row?.totalSubmitted || 0),
    underReview: Number(row?.underReview || 0),
    approved: Number(row?.approved || 0),
    rejected: Number(row?.rejected || 0),
  };
}

function sumCounters(
  a: Omit<ModuleReviewCounters, "module">,
  b: Omit<ModuleReviewCounters, "module">,
): Omit<ModuleReviewCounters, "module"> {
  return {
    totalSubmitted: a.totalSubmitted + b.totalSubmitted,
    underReview: a.underReview + b.underReview,
    approved: a.approved + b.approved,
    rejected: a.rejected + b.rejected,
  };
}

export async function getModuleReviewCounters(opts: {
  countries?: string[] | null;
  module?: ModulePublicationKey | null;
  country?: string | null;
  from?: string | null;
  to?: string | null;
}): Promise<ModuleReviewCounters[]> {
  const bounds = dateBounds(opts.from, opts.to);
  const countries = opts.country
    ? (matchesCatalogCountry(opts.countries ?? null, opts.country) ? [opts.country] : [])
    : opts.countries;
  const filter = { ...bounds, countries };
  const modules: ModulePublicationKey[] = opts.module ? [opts.module] : [
    "wholesale", "restaurant", "beauty", "services", "autoparts",
  ];

  const out: ModuleReviewCounters[] = [];
  for (const module of modules) {
    let counts: Omit<ModuleReviewCounters, "module"> = {
      totalSubmitted: 0, underReview: 0, approved: 0, rejected: 0,
    };
    if (module === "beauty") {
      counts = sumCounters(
        await countBusinessQueue(beautyBusinessesTable, beautyBusinessesTable.status, beautyBusinessesTable.reviewSubmittedAt, "beauty_businesses", filter),
        await countItemQueue(beautyServicesTable, beautyServicesTable.reviewStatus, beautyServicesTable.reviewSubmittedAt, "beauty_services", filter),
      );
    } else if (module === "services") {
      counts = sumCounters(sumCounters(
        await countBusinessQueue(servicesBusinessesTable, servicesBusinessesTable.status, servicesBusinessesTable.reviewSubmittedAt, "services_businesses", filter),
        await countItemQueue(servicesOfferingsTable, servicesOfferingsTable.reviewStatus, servicesOfferingsTable.reviewSubmittedAt, "services_offerings", filter),
      ), await countDigitalCatalog(filter));
    } else if (module === "restaurant") {
      counts = sumCounters(
        await countBusinessQueue(restaurantsTable, restaurantsTable.status, restaurantsTable.reviewSubmittedAt, "restaurants", filter),
        sumCounters(
          await countItemQueue(restaurantDishModelsTable, restaurantDishModelsTable.reviewStatus, restaurantDishModelsTable.reviewSubmittedAt, "restaurant_dish_models", filter),
          await countItemQueue(restaurantDailyMenuItemsTable, restaurantDailyMenuItemsTable.reviewStatus, restaurantDailyMenuItemsTable.reviewSubmittedAt, "restaurant_daily_menu_items", filter),
        ),
      );
    } else if (module === "autoparts") {
      counts = sumCounters(
        await countBusinessQueue(autopartsStoresTable, autopartsStoresTable.status, autopartsStoresTable.reviewSubmittedAt, "autoparts_stores", filter),
        await countItemQueue(autopartsListingsTable, autopartsListingsTable.reviewStatus, autopartsListingsTable.reviewSubmittedAt, "autoparts_listings", filter),
      );
    } else if (module === "wholesale") {
      counts = sumCounters(
        await countBusinessQueue(wholesaleWarehousesTable, wholesaleWarehousesTable.verificationStatus, wholesaleWarehousesTable.reviewSubmittedAt, "wholesale_warehouses", filter),
        await countItemQueue(wholesaleProductsTable, wholesaleProductsTable.reviewStatus, wholesaleProductsTable.reviewSubmittedAt, "wholesale_products", filter),
      );
    }
    out.push({ module, ...counts });
  }
  return out;
}

export async function getModuleUnderReviewBadges(countries?: string[] | null): Promise<Record<ModulePublicationKey, number>> {
  const counters = await getModuleReviewCounters({ countries });
  const badges = {
    wholesale: 0,
    restaurant: 0,
    beauty: 0,
    services: 0,
    autoparts: 0,
  } as Record<ModulePublicationKey, number>;
  for (const c of counters) badges[c.module] = c.underReview;
  return badges;
}

/** List under-review publications for one module (admin badge click). */
export async function listModuleUnderReview(module: ModulePublicationKey, limit = 100, countries?: string[] | null): Promise<ModuleReviewQueueItem[]> {
  const items: ModuleReviewQueueItem[] = [];

  if (module === "beauty") {
    const businesses = await db.select().from(beautyBusinessesTable)
      .where(and(catalogFilter("beauty_businesses", countries), inArray(beautyBusinessesTable.status, ["under_review", "submitted"])))
      .limit(limit);
    for (const b of businesses) {
      items.push({
        module, entityKind: "business", entityTable: "beauty_businesses", entityId: b.id,
        parentEntityId: null, ownerId: b.ownerId, country: b.country, title: b.name,
        status: b.status, reviewSubmittedAt: iso((b as any).reviewSubmittedAt),
        autoApproveAt: iso((b as any).autoApproveAt),
        rejectionReason: (b as any).rejectionReason ?? null,
        rejectedAt: iso((b as any).rejectedAt), rejectedBy: (b as any).rejectedBy ?? null,
      });
    }
    const services = await db.select().from(beautyServicesTable)
      .where(and(catalogFilter("beauty_services", countries), eq(beautyServicesTable.reviewStatus, "under_review")))
      .limit(limit);
    for (const s of services) {
      items.push({
        module, entityKind: "item", entityTable: "beauty_services", entityId: s.id,
        parentEntityId: s.businessId, ownerId: null, country: null, title: s.name,
        status: (s as any).reviewStatus, reviewSubmittedAt: iso((s as any).reviewSubmittedAt),
        autoApproveAt: iso((s as any).autoApproveAt),
        rejectionReason: (s as any).rejectionReason ?? null,
        rejectedAt: iso((s as any).rejectedAt), rejectedBy: (s as any).rejectedBy ?? null,
      });
    }
  } else if (module === "services") {
    const businesses = await db.select().from(servicesBusinessesTable)
      .where(and(catalogFilter("services_businesses", countries), inArray(servicesBusinessesTable.status, ["under_review", "submitted"])))
      .limit(limit);
    for (const b of businesses) {
      items.push({
        module, entityKind: "business", entityTable: "services_businesses", entityId: b.id,
        parentEntityId: null, ownerId: b.ownerId, country: b.country, title: b.name,
        status: b.status, reviewSubmittedAt: iso((b as any).reviewSubmittedAt),
        autoApproveAt: iso((b as any).autoApproveAt),
        rejectionReason: (b as any).rejectionReason ?? null,
        rejectedAt: iso((b as any).rejectedAt), rejectedBy: (b as any).rejectedBy ?? null,
      });
    }
    const offerings = await db.select().from(servicesOfferingsTable)
      .where(and(catalogFilter("services_offerings", countries), eq(servicesOfferingsTable.reviewStatus, "under_review")))
      .limit(limit);
    for (const s of offerings) {
      items.push({
        module, entityKind: "item", entityTable: "services_offerings", entityId: s.id,
        parentEntityId: s.businessId, ownerId: null, country: null, title: s.name,
        status: (s as any).reviewStatus, reviewSubmittedAt: iso((s as any).reviewSubmittedAt),
        autoApproveAt: iso((s as any).autoApproveAt),
        rejectionReason: (s as any).rejectionReason ?? null,
        rejectedAt: iso((s as any).rejectedAt), rejectedBy: (s as any).rejectedBy ?? null,
      });
    }
  } else if (module === "restaurant") {
    const rows = await db.select().from(restaurantsTable)
      .where(and(catalogFilter("restaurants", countries), inArray(restaurantsTable.status, ["under_review", "submitted"])))
      .limit(limit);
    for (const b of rows) {
      items.push({
        module, entityKind: "business", entityTable: "restaurants", entityId: b.id,
        parentEntityId: null, ownerId: b.ownerId, country: b.country, title: b.name,
        status: b.status, reviewSubmittedAt: iso((b as any).reviewSubmittedAt),
        autoApproveAt: iso((b as any).autoApproveAt),
        rejectionReason: (b as any).rejectionReason ?? null,
        rejectedAt: iso((b as any).rejectedAt), rejectedBy: (b as any).rejectedBy ?? null,
      });
    }
    const dishes = await db.select().from(restaurantDishModelsTable)
      .where(and(catalogFilter("restaurant_dish_models", countries), eq(restaurantDishModelsTable.reviewStatus, "under_review")))
      .limit(limit);
    for (const d of dishes) {
      items.push({
        module, entityKind: "item", entityTable: "restaurant_dish_models", entityId: d.id,
        parentEntityId: d.restaurantId, ownerId: null, country: null, title: d.name,
        status: (d as any).reviewStatus, reviewSubmittedAt: iso((d as any).reviewSubmittedAt),
        autoApproveAt: iso((d as any).autoApproveAt),
        rejectionReason: (d as any).rejectionReason ?? null,
        rejectedAt: iso((d as any).rejectedAt), rejectedBy: (d as any).rejectedBy ?? null,
      });
    }
  } else if (module === "autoparts") {
    const stores = await db.select().from(autopartsStoresTable)
      .where(and(catalogFilter("autoparts_stores", countries), inArray(autopartsStoresTable.status, ["under_review", "submitted"])))
      .limit(limit);
    for (const b of stores) {
      items.push({
        module, entityKind: "business", entityTable: "autoparts_stores", entityId: b.id,
        parentEntityId: null, ownerId: b.ownerId, country: b.country, title: b.name,
        status: b.status, reviewSubmittedAt: iso((b as any).reviewSubmittedAt),
        autoApproveAt: iso((b as any).autoApproveAt),
        rejectionReason: b.rejectionReason ?? null,
        rejectedAt: iso((b as any).rejectedAt), rejectedBy: (b as any).rejectedBy ?? null,
      });
    }
    const listings = await db.select().from(autopartsListingsTable)
      .where(and(catalogFilter("autoparts_listings", countries), eq(autopartsListingsTable.reviewStatus, "under_review")))
      .limit(limit);
    for (const l of listings) {
      items.push({
        module, entityKind: "item", entityTable: "autoparts_listings", entityId: l.id,
        parentEntityId: l.storeId, ownerId: null, country: l.country, title: l.title,
        status: (l as any).reviewStatus, reviewSubmittedAt: iso((l as any).reviewSubmittedAt),
        autoApproveAt: iso((l as any).autoApproveAt),
        rejectionReason: (l as any).rejectionReason ?? null,
        rejectedAt: iso((l as any).rejectedAt), rejectedBy: (l as any).rejectedBy ?? null,
      });
    }
  } else if (module === "wholesale") {
    const wh = await db.select().from(wholesaleWarehousesTable)
      .where(and(catalogFilter("wholesale_warehouses", countries), inArray(wholesaleWarehousesTable.verificationStatus, [
        "pending",
        "under_review",
        "manual_review",
        "auto_review",
        "needs_information",
      ])))
      .limit(limit);
    for (const b of wh) {
      items.push({
        module, entityKind: "business", entityTable: "wholesale_warehouses", entityId: b.id,
        parentEntityId: null, ownerId: b.sellerId, country: b.country, title: b.name,
        status: b.verificationStatus, reviewSubmittedAt: iso((b as any).reviewSubmittedAt),
        autoApproveAt: iso((b as any).autoApproveAt),
        rejectionReason: b.rejectionReason ?? null,
        rejectedAt: iso((b as any).rejectedAt), rejectedBy: (b as any).rejectedBy ?? null,
      });
    }
    const products = await db.select().from(wholesaleProductsTable)
      .where(and(catalogFilter("wholesale_products", countries), eq(wholesaleProductsTable.reviewStatus, "under_review")))
      .limit(limit);
    for (const p of products) {
      items.push({
        module, entityKind: "item", entityTable: "wholesale_products", entityId: p.id,
        parentEntityId: p.warehouseId, ownerId: p.sellerId, country: p.country, title: p.title,
        status: (p as any).reviewStatus, reviewSubmittedAt: iso((p as any).reviewSubmittedAt),
        autoApproveAt: iso((p as any).autoApproveAt),
        rejectionReason: (p as any).rejectionReason ?? null,
        rejectedAt: iso((p as any).rejectedAt), rejectedBy: (p as any).rejectedBy ?? null,
      });
    }
  }

  return items.sort((a, b) => String(a.autoApproveAt || "").localeCompare(String(b.autoApproveAt || "")));
}

/**
 * List catalog "models" (item entities) for admin reject/delete queues.
 * reviewStatus filter: under_review | approved | rejected | "" (all non-deleted).
 */
export async function listModuleCatalogItems(
  module: ModulePublicationKey,
  opts?: { reviewStatus?: string; limit?: number; countries?: string[] | null; catalog?: "local" | "digital" },
): Promise<ModuleReviewQueueItem[]> {
  const limit = Math.min(300, Math.max(1, opts?.limit ?? 200));
  const reviewStatus = String(opts?.reviewStatus || "").trim().toLowerCase();
  const statusFilter = (reviewStatus === "under_review" || reviewStatus === "approved" || reviewStatus === "rejected")
    ? reviewStatus
    : null;
  const items: ModuleReviewQueueItem[] = [];

  if (module === "beauty") {
    const rows = await db.select().from(beautyServicesTable)
      .where(and(catalogFilter("beauty_services", opts?.countries), and(
        sql`${beautyServicesTable.status} <> 'deleted'`,
        ...(statusFilter ? [eq(beautyServicesTable.reviewStatus, statusFilter)] : []),
      )))
      .orderBy(sql`${beautyServicesTable.updatedAt} desc`)
      .limit(limit);
    for (const s of rows) {
      items.push({
        module, entityKind: "item", entityTable: "beauty_services", entityId: s.id,
        parentEntityId: s.businessId, ownerId: null, country: null, title: s.name,
        status: String((s as any).reviewStatus || s.status),
        reviewSubmittedAt: iso((s as any).reviewSubmittedAt),
        autoApproveAt: iso((s as any).autoApproveAt),
        rejectionReason: (s as any).rejectionReason ?? null,
        rejectedAt: iso((s as any).rejectedAt), rejectedBy: (s as any).rejectedBy ?? null,
      });
    }
  } else if (module === "services") {
    if (opts?.catalog !== "digital") {
    const rows = await db.select().from(servicesOfferingsTable)
      .where(and(catalogFilter("services_offerings", opts?.countries), and(
        sql`${servicesOfferingsTable.status} <> 'archived'`,
        ...(statusFilter ? [eq(servicesOfferingsTable.reviewStatus, statusFilter)] : []),
      )))
      .orderBy(sql`${servicesOfferingsTable.updatedAt} desc`)
      .limit(limit);
    for (const s of rows) {
      items.push({
        module, entityKind: "item", entityTable: "services_offerings", entityId: s.id,
        parentEntityId: s.businessId, ownerId: null, country: null, title: s.name,
        status: String((s as any).reviewStatus || s.status),
        reviewSubmittedAt: iso((s as any).reviewSubmittedAt),
        autoApproveAt: iso((s as any).autoApproveAt),
        rejectionReason: (s as any).rejectionReason ?? null,
        rejectedAt: iso((s as any).rejectedAt), rejectedBy: (s as any).rejectedBy ?? null,
      });
    }
    }
    if (opts?.catalog !== "local") items.push(...await listDigitalCatalog({ countries: opts?.countries, status: statusFilter, limit }));
  } else if (module === "restaurant") {
    const dishes = await db.select().from(restaurantDishModelsTable)
      .where(and(catalogFilter("restaurant_dish_models", opts?.countries), and(
        eq(restaurantDishModelsTable.isDeleted, false),
        ...(statusFilter ? [eq(restaurantDishModelsTable.reviewStatus, statusFilter)] : []),
      )))
      .orderBy(sql`${restaurantDishModelsTable.updatedAt} desc`)
      .limit(limit);
    for (const d of dishes) {
      items.push({
        module, entityKind: "item", entityTable: "restaurant_dish_models", entityId: d.id,
        parentEntityId: d.restaurantId, ownerId: null, country: null, title: d.name,
        status: String((d as any).reviewStatus || "unknown"),
        reviewSubmittedAt: iso((d as any).reviewSubmittedAt),
        autoApproveAt: iso((d as any).autoApproveAt),
        rejectionReason: (d as any).rejectionReason ?? null,
        rejectedAt: iso((d as any).rejectedAt), rejectedBy: (d as any).rejectedBy ?? null,
      });
    }
    const daily = await db.select().from(restaurantDailyMenuItemsTable)
      .where(and(catalogFilter("restaurant_daily_menu_items", opts?.countries), statusFilter ? eq(restaurantDailyMenuItemsTable.reviewStatus, statusFilter) : sql`true`))
      .orderBy(sql`${restaurantDailyMenuItemsTable.updatedAt} desc`)
      .limit(limit);
    for (const d of daily) {
      items.push({
        module, entityKind: "item", entityTable: "restaurant_daily_menu_items", entityId: d.id,
        parentEntityId: d.restaurantId, ownerId: null, country: null, title: d.name,
        status: String((d as any).reviewStatus || "unknown"),
        reviewSubmittedAt: iso((d as any).reviewSubmittedAt),
        autoApproveAt: iso((d as any).autoApproveAt),
        rejectionReason: (d as any).rejectionReason ?? null,
        rejectedAt: iso((d as any).rejectedAt), rejectedBy: (d as any).rejectedBy ?? null,
      });
    }
  } else if (module === "autoparts") {
    const rows = await db.select().from(autopartsListingsTable)
      .where(and(catalogFilter("autoparts_listings", opts?.countries), and(
        sql`${autopartsListingsTable.status} <> 'unpublished'`,
        ...(statusFilter ? [eq(autopartsListingsTable.reviewStatus, statusFilter)] : []),
      )))
      .orderBy(sql`${autopartsListingsTable.updatedAt} desc`)
      .limit(limit);
    for (const l of rows) {
      items.push({
        module, entityKind: "item", entityTable: "autoparts_listings", entityId: l.id,
        parentEntityId: l.storeId, ownerId: null, country: l.country, title: l.title,
        status: String((l as any).reviewStatus || l.status),
        reviewSubmittedAt: iso((l as any).reviewSubmittedAt),
        autoApproveAt: iso((l as any).autoApproveAt),
        rejectionReason: (l as any).rejectionReason ?? null,
        rejectedAt: iso((l as any).rejectedAt), rejectedBy: (l as any).rejectedBy ?? null,
      });
    }
  } else if (module === "wholesale") {
    const rows = await db.select().from(wholesaleProductsTable)
      .where(and(catalogFilter("wholesale_products", opts?.countries), and(
        sql`${wholesaleProductsTable.status} <> 'archived'`,
        ...(statusFilter ? [eq(wholesaleProductsTable.reviewStatus, statusFilter)] : []),
      )))
      .orderBy(sql`${wholesaleProductsTable.updatedAt} desc`)
      .limit(limit);
    for (const p of rows) {
      items.push({
        module, entityKind: "item", entityTable: "wholesale_products", entityId: p.id,
        parentEntityId: p.warehouseId, ownerId: p.sellerId, country: p.country, title: p.title,
        status: String((p as any).reviewStatus || p.status),
        reviewSubmittedAt: iso((p as any).reviewSubmittedAt),
        autoApproveAt: iso((p as any).autoApproveAt),
        rejectionReason: (p as any).rejectionReason ?? null,
        rejectedAt: iso((p as any).rejectedAt), rejectedBy: (p as any).rejectedBy ?? null,
      });
    }
  }

  if (module === "services") items.sort((a,b) => String(b.reviewSubmittedAt || "").localeCompare(String(a.reviewSubmittedAt || "")));
  return items.slice(0, limit);
}
