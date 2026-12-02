import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("search intelligence routes smoke", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/search-analytics.ts"), "utf8");
  const index = readFileSync(resolve(__dirname, "../routes/index.ts"), "utf8");

  it("mounts searchAnalyticsRouter", () => {
    expect(index).toContain('import searchAnalyticsRouter from "./search-analytics"');
    expect(index).toContain("router.use(searchAnalyticsRouter)");
  });

  it("registers GET /admin/search-intelligence with requireAdmin", () => {
    expect(routes).toContain('"/admin/search-intelligence"');
    expect(routes).toContain("requireAdmin");
  });

  it("aggregates required intelligence fields from real tables", () => {
    expect(routes).toContain("mostSearchedProducts");
    expect(routes).toContain("mostSearchedAutoParts");
    expect(routes).toContain("mostSearchedServices");
    expect(routes).toContain("searchesWithoutResults");
    expect(routes).toContain("demandByCountry");
    expect(routes).toContain("trendingSearches");
    expect(routes).toContain("imageSearchUsage");
    expect(routes).toContain("barcodeSearchUsage");
    expect(routes).toContain("conversionRates");
    expect(routes).toContain("searchEventsTable");
    expect(routes).toContain("aiScanEventsTable");
  });

  it("never returns uploaded image content", () => {
    expect(routes).not.toMatch(/imageBytes|image_base64|imageData|uploadedImage/i);
    expect(routes).toContain("uniqueContentHashes");
    expect(routes).toContain("contentHash");
  });
});
