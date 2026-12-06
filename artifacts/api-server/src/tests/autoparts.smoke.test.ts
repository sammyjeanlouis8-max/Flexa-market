import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

describe("autoparts smoke", () => {
  const migrations = readFileSync(resolve(root, "lib/migrations.ts"), "utf8");
  const access = readFileSync(resolve(root, "lib/autopartsAccess.ts"), "utf8");
  const helpers = [
    readFileSync(resolve(root, "lib/autoparts.ts"), "utf8"),
    readFileSync(resolve(root, "lib/autopartsPublishGate.ts"), "utf8"),
  ].join("\n");
  const catalog = readFileSync(resolve(root, "lib/autopartsCategoriesCatalog.ts"), "utf8");
  const routes = readFileSync(resolve(root, "routes/autoparts.ts"), "utf8");
  const indexRoutes = readFileSync(resolve(root, "routes/index.ts"), "utf8");
  const boot = readFileSync(resolve(root, "index.ts"), "utf8");
  const schemaPath = resolve(__dirname, "../../../../lib/db/src/schema/autoparts.ts");
  const schemaIndex = readFileSync(
    resolve(__dirname, "../../../../lib/db/src/schema/index.ts"),
    "utf8",
  );

  it("registers autoparts schema export", () => {
    expect(existsSync(schemaPath)).toBe(true);
    expect(schemaIndex).toContain('export * from "./autoparts"');
  });

  it("enables public launch with canAccessAutoparts", () => {
    expect(access).toContain("export const AUTOPARTS_PUBLIC_LAUNCH = true");
    expect(access).toContain("canAccessAutoparts");
    expect(access).toContain("AUTOPARTS_STORE_TRANSITIONS");
    expect(access).toContain("AUTOPARTS_LISTING_TRANSITIONS");
    expect(access).toContain("draft:");
    expect(access).toContain("submitted:");
    expect(access).toContain("under_review");
    expect(access).toContain("additional_info_required");
    expect(access).toContain("approved");
    expect(access).toContain("rejected");
    expect(access).toContain("suspended");
  });

  it("registers additive autoparts migrations before the apply loop", () => {
    const names = [
      "autoparts_categories.create",
      "autoparts_stores.create",
      "autoparts_store_documents.create",
      "autoparts_catalog_products.create",
      "autoparts_catalog_identifiers.create",
      "autoparts_listings.create",
      "autoparts_fitment.create",
      "autoparts_garage_vehicles.create",
      "autoparts_part_requests.create",
      "autoparts_part_offers.create",
      "smart_scan_events.create",
      "smart_scan_external_cache.create",
      "autoparts_admin_audit_logs.create",
      "autoparts_stores.seller_onboarding_profile.v1",
      "conversations.autoparts_refs.v1",
    ];
    const loopPos = migrations.indexOf("for (const m of migrations)");
    expect(loopPos).toBeGreaterThan(-1);
    for (const name of names) {
      const pos = migrations.indexOf(`name: "${name}"`);
      expect(pos).toBeGreaterThan(-1);
      expect(pos).toBeLessThan(loopPos);
    }
    expect(migrations).toContain("autoparts_listing_id");
    expect(migrations).toContain("conversations_autoparts_buyer_seller_listing_uniq");
  });

  it("mounts autopartsRouter", () => {
    expect(indexRoutes).toContain('import autopartsRouter from "./autoparts"');
    expect(indexRoutes).toContain("router.use(autopartsRouter)");
  });

  it("exposes core autoparts endpoints", () => {
    for (const path of [
      '"/autoparts/categories"',
      '"/autoparts/stores"',
      '"/autoparts/stores/:idOrSlug"',
      '"/autoparts/stores/me"',
      '"/autoparts/stores/:id/submit"',
      '"/autoparts/listings/me"',
      '"/autoparts/listings/:id/publish"',
      '"/autoparts/products/search"',
      '"/autoparts/listings/:id"',
      '"/autoparts/conversations"',
      '"/autoparts/garage"',
      '"/autoparts/part-requests"',
      '"/autoparts/admin/stores"',
      '"/autoparts/admin/stores/:id/review"',
      '"/autoparts/admin/stores/:id/suspend"',
      '"/autoparts/admin/catalog"',
      '"/autoparts/admin/metrics"',
      '"/autoparts/fitment/vehicles"',
      '"/autoparts/listings/me/:id/fitment"',
      '"/autoparts/fitment/:id"',
      '"/autoparts/listings/:id/fitment"',
    ]) {
      expect(routes).toContain(path);
    }
    expect(routes).toContain("FITMENT_AI_NOT_ALLOWED");
    expect(routes).toContain("seller_confirmed");
    expect(routes).toContain("stockQty");
    expect(routes).toContain('conversationType: "autoparts"');
    expect(routes).toContain("AUTOPARTS_CARD_MESSAGE_TYPE");
    expect(routes).toContain("Cannot chat with yourself");
    // Category browse must filter catalog + listings (not ignore categoryId)
    expect(routes).toContain("req.query.categoryId");
    expect(routes).toContain("eq(autopartsListingsTable.categoryId, categoryId)");
    expect(routes).toContain("eq(autopartsCatalogProductsTable.categoryId, categoryId)");
  });

  it("seeds multilingual categories without inventing stores or products", () => {
    for (const slug of [
      "braking",
      "suspension",
      "batteries",
      "lubricants",
      "lighting",
      "tires",
      "engine",
      "filters",
      "electrical",
      "body",
      "interior",
      "tools",
      "accessories",
      "cooling",
      "transmission",
      "exhaust",
      "steering",
      "fuel",
      "wipers",
      "other",
    ]) {
      expect(catalog).toContain(`slug: "${slug}"`);
    }
    expect(catalog).toContain("nameFr");
    expect(catalog).toContain("nameHt");
    expect(catalog).toContain("nameEs");
    expect(catalog).toContain('imageUrl: autopartsCategoryImagePath("braking")');
    expect(catalog).not.toContain("unsplash.com");
    expect(helpers).toContain("ensureAutopartsCategories");
    expect(helpers).toContain("imageUrl: cat.imageUrl");
    expect(boot).toContain("ensureAutopartsCategories");
    expect(routes).not.toContain("Fake Auto Parts");
    expect(catalog).not.toContain("demo store");
  });

  it("keeps private document keys out of public store shaping", () => {
    expect(helpers).toContain("stripPrivateStoreFields");
    expect(helpers).toContain("docsPrivateKeys");
    expect(routes).toContain("shapePublicStore");
    expect(routes).toContain("docsPrivateKeys");
    // Public list uses approved-only filter
    expect(routes).toContain("status = 'approved'");
  });

  it("validates store media URLs on create/update", () => {
    expect(helpers).toContain("sanitizeAutopartsMediaUrl");
    expect(helpers).toContain("sanitizeAutopartsMediaList");
    expect(helpers).toContain("sanitizeAutopartsPrivateKeys");
    expect(routes).toContain("sanitizeAutopartsMediaUrl");
    expect(routes).toContain("logoUrl");
    expect(routes).toContain("coverUrl");
    expect(routes).toContain("photos");
  });

  it("gates publish on approved store via canPublishListing", () => {
    expect(helpers).toContain("canPublishListing");
    expect(helpers).toContain("Store must be approved before publishing listings");
    expect(helpers).toContain("At least one product image is required before publication");
    expect(helpers).toContain("Category is required");
    expect(routes).toContain("canPublishListing");
    expect(helpers).toContain("assertStoreOwner");
    expect(helpers).toContain("normalizeIdentifier");
    expect(helpers).toContain("slugify");
    expect(helpers).toContain("currencyForAutopartsCountry");
  });
});
