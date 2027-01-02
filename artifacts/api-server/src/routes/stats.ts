import { Router } from "express";
import { db, listingsTable, usersTable, categoriesTable } from "@workspace/db";
import { eq, desc, count, and, or, isNull, gt, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { optionalAuth, hasRole } from "../middlewares/auth";
import { getAdminScopeCountries, hasGlobalCountryAdminScope } from "../lib/adminScope";
import {
  canonicalizeMarketplaceCountry,
  listingCountryMatchesViewer,
  marketplaceCountrySqlCondition,
} from "../lib/marketplaceCountryEligibility";
import { listingHasUsableImageSql } from "../lib/listingMedia";
import { publicListingPlace } from "../lib/listingPublicPlace";
import { publicListingNotQaSql, trimListingText } from "../lib/publicListingHygiene";

const router = Router();

const subcategoriesTable = alias(categoriesTable, "subcategories");

function formatListing(
  listing: typeof listingsTable.$inferSelect,
  seller: typeof usersTable.$inferSelect,
  cat: { name: string; slug: string; icon: string } | null,
  subcat: { name: string; slug: string } | null
) {
  return {
    id: listing.id,
    title: trimListingText(listing.title),
    description: listing.description,
    price: listing.price,
    currency: listing.currency ?? "USD",
    category: cat?.name ?? "Other",
    categorySlug: cat?.slug ?? "other",
    categoryIcon: cat?.icon ?? null,
    subcategory: subcat?.name ?? null,
    subcategorySlug: subcat?.slug ?? null,
    condition: listing.condition,
    location: publicListingPlace(listing),
    city: listing.city ?? null,
    country: listing.country ?? null,
    images: listing.images ?? [],
    status: listing.status,
    isBoosted: listing.isBoosted,
    boostExpiresAt: listing.boostExpiresAt?.toISOString() ?? null,
    viewCount: listing.viewCount,
    favoriteCount: listing.favoriteCount,
    sellerId: listing.sellerId,
    sellerName: seller.name,
    sellerAvatar: seller.avatar ?? null,
    sellerRating: seller.rating,
    sellerIsVerified: seller.isVerified,
    createdAt: listing.createdAt.toISOString(),
  };
}

router.get("/stats/home", optionalAuth, async (req, res): Promise<void> => {
  const isAdmin = hasRole(req.user, "admin");

  // Explicit query param takes precedence (manual storefront pick / admin),
  // otherwise fall back to logged-in non-admin user's registration country.
  const explicitCountry = canonicalizeMarketplaceCountry(
    typeof req.query.country === "string" ? req.query.country : "",
  );

  let country: string | null =
    explicitCountry ??
    (req.userId && req.user?.country && !isAdmin ? canonicalizeMarketplaceCountry(req.user.country) : null);

  let allowedAdminCountries: string[] | null = null;
  if (isAdmin && req.user && !req.user.isSuperAdmin && !hasGlobalCountryAdminScope(req.user)) {
    const scoped = getAdminScopeCountries(req.user!).map((c) => canonicalizeMarketplaceCountry(c) ?? c);
    if (country) {
      if (!scoped.some((c) => listingCountryMatchesViewer(c, country))) {
        country = "__denied__";
      }
    } else {
      allowedAdminCountries = scoped.length > 0 ? scoped : ["__denied__"];
    }
  }

  const countryFilterSql = country === "__denied__"
    ? sql`false`
    : country
      ? marketplaceCountrySqlCondition(listingsTable.country, country)
      : allowedAdminCountries
        ? or(...allowedAdminCountries.map((c) => marketplaceCountrySqlCondition(listingsTable.country, c)))!
        : null;

  const baseWhere = and(
    eq(listingsTable.status, "available"),
    eq(listingsTable.moderationStatus, "approved"),
    listingHasUsableImageSql(),
    publicListingNotQaSql(),
    // Hide zero-stock listings from Home feeds
    or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)),
    ...(countryFilterSql ? [countryFilterSql] : []),
  );

  const [totalListingsResult] = await db.select({ count: count() }).from(listingsTable).where(baseWhere);
  const [totalUsersResult] = await db.select({ count: count() }).from(usersTable);

  const categoryCountRows = await db
    .select({
      category: categoriesTable.name,
      count: sql<number>`count(*)::int`,
    })
    .from(listingsTable)
    .innerJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .where(baseWhere)
    .groupBy(categoriesTable.name);
  const subcategoryCountRows = await db
    .select({
      category: subcategoriesTable.name,
      count: sql<number>`count(*)::int`,
    })
    .from(listingsTable)
    .innerJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(baseWhere)
    .groupBy(subcategoriesTable.name);
  const categoryCounts = [...categoryCountRows, ...subcategoryCountRows].map((row) => ({
    category: row.category,
    count: Number(row.count) || 0,
  }));

  const recentRows = await db.select().from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(baseWhere)
    .orderBy(desc(listingsTable.createdAt)).limit(12);

  const featuredRows = await db.select().from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(and(baseWhere, eq(listingsTable.isBoosted, true)))
    .orderBy(desc(listingsTable.createdAt)).limit(8);

  // Flexa Family: active paid-plan sellers, ranked by tier (VIP > Premium > Standard)
  const familyTierSql = sql<number>`(CASE ${usersTable.subscriptionPlan}
    WHEN 'vip' THEN 3
    WHEN 'premium' THEN 2
    WHEN 'standard' THEN 1
    ELSE 0
  END)`;

  // Flexa VIP: country-scoped — each user sees VIP sellers from their own country only.
  const familyOnlyWhere = and(
    eq(listingsTable.status, "available"),
    eq(listingsTable.moderationStatus, "approved"),
    listingHasUsableImageSql(),
    publicListingNotQaSql(),
    or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)),
    inArray(usersTable.subscriptionPlan, ['standard', 'premium', 'vip']),
    gt(usersTable.subscriptionExpiresAt, new Date()),
    ...(countryFilterSql ? [countryFilterSql] : []),
  );

  const flexaFamilyRows = await db.select().from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(subcategoriesTable, eq(listingsTable.subcategoryId, subcategoriesTable.id))
    .where(familyOnlyWhere)
    .orderBy(desc(familyTierSql), desc(listingsTable.createdAt))
    .limit(20);

  res.json({
    totalListings: Number(totalListingsResult.count),
    totalUsers: Number(totalUsersResult.count),
    categoryCounts,
    recentListings: recentRows.map(r => formatListing(r.listings, r.users!, r.categories, r.subcategories)),
    featuredListings: featuredRows.map(r => formatListing(r.listings, r.users!, r.categories, r.subcategories)),
    flexaFamilyListings: flexaFamilyRows.map(r => formatListing(r.listings, r.users!, r.categories, r.subcategories)),
  });
});

export default router;
