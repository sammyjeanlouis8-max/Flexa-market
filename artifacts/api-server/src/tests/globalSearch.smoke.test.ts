import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Smoke: global search router is mounted and validates query params without requiring DB. */
describe("global search routes smoke", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/global-search.ts"), "utf8");
  const index = readFileSync(resolve(__dirname, "../routes/index.ts"), "utf8");

  it("mounts globalSearchRouter", () => {
    expect(index).toContain('import globalSearchRouter from "./global-search"');
    expect(index).toContain("router.use(globalSearchRouter)");
  });

  it("registers GET /search/global and POST /search/events/convert", () => {
    expect(routes).toContain('"/search/global"');
    expect(routes).toContain('"/search/events/convert"');
    expect(routes).toContain("optionalAuth");
    expect(routes).toContain("requireAuth");
  });

  it("exports module list and validates min query length", () => {
    expect(routes).toContain("GLOBAL_SEARCH_MODULES");
    expect(routes).toContain('"market"');
    expect(routes).toContain('"auto_parts"');
    expect(routes).toContain('"wholesale"');
    expect(routes).toContain('"restaurant"');
    expect(routes).toContain('"beauty"');
    expect(routes).toContain('"services"');
    expect(routes).toContain('"digital_services"');
    expect(routes).toContain("QUERY_TOO_SHORT");
    expect(routes).toContain("Query must be at least 2 characters");
    expect(routes).toContain("parseLimit");
    expect(routes).toContain("parseModules");
  });

  it("deduplicates auto_parts out of market and never fails on missing analytics tables", () => {
    expect(routes).toContain("excludeAutoParts");
    expect(routes).toContain("onlyAutoParts");
    expect(routes).toContain("isAutoPartsCategory");
    expect(routes).toContain("recordSearchEventFireAndForget");
    expect(routes).toContain("isUndefinedTableError");
    expect(routes).toContain("searchEventsTable");
  });

  it("searches only published/public surfaces across modules", () => {
    expect(routes).toContain('eq(listingsTable.status, "available")');
    expect(routes).toContain('eq(listingsTable.moderationStatus, "approved")');
    expect(routes).toContain('eq(wholesaleProductsTable.status, "active")');
    expect(routes).toContain("IN ('published', 'approved')");
    expect(routes).toContain("beautyBusinessesTable.status");
    expect(routes).toContain("servicesBusinessesTable.catalogOnly");
    expect(routes).toContain('eq(digitalServiceListingsTable.status, "published")');
  });

  it("supports barcode/qr type and conversion tracking body", () => {
    expect(routes).toContain('parseSearchType');
    expect(routes).toContain('"barcode"');
    expect(routes).toContain('"qr"');
    expect(routes).toContain("searchEventId");
    expect(routes).toContain("converted: true");
  });
});

describe("global search helper contracts", () => {
  it("keeps parse helpers and labels in source for frontend section rendering", () => {
    const routes = readFileSync(resolve(__dirname, "../routes/global-search.ts"), "utf8");
    expect(routes).toContain("MODULE_LABELS");
    expect(routes).toContain("Flexa Market");
    expect(routes).toContain("Séduire Beauty");
    expect(routes).toContain("Digital Services");
    expect(routes).toContain("href: `/listings/${id}`");
    expect(routes).toContain("href: `/wholesale/products/${row.product.id}`");
    expect(routes).toContain("href: `/restaurant/${biz.id}`");
    expect(routes).toContain("href: `/beauty/${biz.id}`");
    expect(routes).toContain("href: `/services/${biz.id}`");
    expect(routes).toContain("href: `/digital-services/${row.listing.id}`");
  });
});
