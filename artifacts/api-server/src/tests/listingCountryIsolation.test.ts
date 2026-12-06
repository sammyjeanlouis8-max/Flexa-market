import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("direct ID country isolation", () => {
  it("listings detail requires country and compares via canonical marketplace labels", () => {
    const src = readFileSync(resolve(__dirname, "../routes/listings.ts"), "utf8");
    const idx = src.indexOf('router.get("/listings/:id"');
    expect(idx).toBeGreaterThan(-1);
    const slice = src.slice(idx, idx + 3200);
    expect(slice).toContain("COUNTRY_REQUIRED");
    expect(slice).toContain("canonicalizeMarketplaceCountry");
    expect(slice).toContain("listingCountryMatchesViewer");
    expect(slice).toContain("Select a marketplace country");
    // Country mismatch must not camouflage as a generic 404.
    expect(slice).toContain("LISTING_COUNTRY_MISMATCH");
    expect(slice).toContain("listingCountry");
  });

  it("canonicalizes ISO codes such as HT → Haiti for eligibility", () => {
    const eligibility = readFileSync(
      resolve(__dirname, "../lib/marketplaceCountryEligibility.ts"),
      "utf8",
    );
    expect(eligibility).toContain('HT: "Haiti"');
    expect(eligibility).toContain("canonicalizeMarketplaceCountry");
    expect(eligibility).toContain("listingCountryMatchesViewer");
  });

  it("autoparts/beauty/services/restaurants detail enforce country on public ID lookup", () => {
    const autoparts = readFileSync(resolve(__dirname, "../routes/autoparts.ts"), "utf8");
    const beauty = readFileSync(resolve(__dirname, "../routes/beauty.ts"), "utf8");
    const services = readFileSync(resolve(__dirname, "../routes/services.ts"), "utf8");
    const restaurants = readFileSync(resolve(__dirname, "../routes/restaurants.ts"), "utf8");

    for (const [label, src, marker] of [
      ["autoparts", autoparts, 'router.get("/autoparts/listings/:id"'],
      ["beauty", beauty, 'router.get("/beauty/businesses/:id"'],
      ["services", services, 'router.get("/services/businesses/:id"'],
      ["restaurants", restaurants, 'router.get("/restaurants/:id"'],
    ] as const) {
      const idx = src.indexOf(marker);
      expect(idx, label).toBeGreaterThan(-1);
      const slice = src.slice(idx, idx + 1800);
      expect(slice, label).toContain("COUNTRY_REQUIRED");
    }
  });
});
