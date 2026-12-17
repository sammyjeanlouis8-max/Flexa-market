import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonicalizeMarketplaceCountry,
  getMarketplaceCountryAliases,
  listingCountryMatchesViewer,
  marketplaceCountryIsoCode,
} from "../lib/marketplaceCountryEligibility";

const apiSrcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(apiSrcRoot, "../../..");

describe("P0 single country source of truth & storefront switching", () => {
  it("normalizes ISO-2, ISO-3, and multilingual aliases without cross-country leakage", () => {
    expect(canonicalizeMarketplaceCountry("HT")).toBe("Haiti");
    expect(canonicalizeMarketplaceCountry("HTI")).toBe("Haiti");
    expect(canonicalizeMarketplaceCountry("Ayiti")).toBe("Haiti");
    expect(canonicalizeMarketplaceCountry("DO")).toBe("Dominican Republic");
    expect(canonicalizeMarketplaceCountry("DOM")).toBe("Dominican Republic");
    expect(canonicalizeMarketplaceCountry("République dominicaine")).toBe("Dominican Republic");
    expect(canonicalizeMarketplaceCountry("República Dominicana")).toBe("Dominican Republic");
    expect(canonicalizeMarketplaceCountry("US")).toBe("USA");
    expect(canonicalizeMarketplaceCountry("United States")).toBe("USA");
    expect(canonicalizeMarketplaceCountry("Etazini")).toBe("USA");

    expect(marketplaceCountryIsoCode("Haiti")).toBe("HT");
    expect(marketplaceCountryIsoCode("Dominican Republic")).toBe("DO");
    expect(marketplaceCountryIsoCode("USA")).toBe("US");

    expect(getMarketplaceCountryAliases("DO")).toContain("republique dominicaine");
    expect(getMarketplaceCountryAliases("DOM")).toContain("dominican republic");
    expect(listingCountryMatchesViewer("DO", "République dominicaine")).toBe(true);
    expect(listingCountryMatchesViewer("HT", "Dominican Republic")).toBe(false);
  });

  it("prioritizes explicit storefront ?country= on Home, Personalized, Stats, Search, and Detail APIs", () => {
    const listings = readFileSync(path.join(apiSrcRoot, "routes/listings.ts"), "utf8");
    expect(listings).toContain("resolveStorefrontQueryCountry");
    expect(listings).toContain("buildSameCountryGeoUser");
    expect(listings).toContain("marketplaceCountrySqlCondition");
    const persIdx = listings.indexOf('"/listings/personalized"');
    const persSlice = listings.slice(persIdx, persIdx + 1200);
    expect(persSlice).toMatch(/requestedMarket\s*\?\?\s*profileMarket/);

    const stats = readFileSync(path.join(apiSrcRoot, "routes/stats.ts"), "utf8");
    expect(stats).toContain("canonicalizeMarketplaceCountry");
    expect(stats).toContain("marketplaceCountrySqlCondition");

    const globalSearch = readFileSync(path.join(apiSrcRoot, "routes/global-search.ts"), "utf8");
    expect(globalSearch).toContain("marketplaceCountrySqlCondition");
    expect(globalSearch).toMatch(/requestedCountry\s*\?\?\s*\(isAdmin\s*\?\s*null\s*:\s*profileCountry\)/);
  });

  it("keeps storefront browsing country independent of registration country on Web & Mobile", () => {
    const home = readFileSync(path.join(repoRoot, "artifacts/marketplace/src/pages/Home.tsx"), "utf8");
    expect(home).toContain("shoppingCountry ?? user?.country");
    expect(home).not.toContain('hidden md:block bg-violet-50');
    expect(home).toContain('allCountries={isAdmin && !effectiveAdminCountry}');
    expect(home).toContain('home-feed-error');

    const shopCtx = readFileSync(path.join(repoRoot, "artifacts/marketplace/src/contexts/shopping-location.tsx"), "utf8");
    expect(shopCtx).toContain("guestLocation?.manual");

    const mobileCtx = readFileSync(path.join(repoRoot, "artifacts/mobile/context/MarketplaceContext.tsx"), "utf8");
    expect(mobileCtx).toContain("canonicalizeMobileCountry");
    expect(mobileCtx).toContain("COUNTRY_MANUAL_KEY");

    const mobileSettings = readFileSync(path.join(repoRoot, "artifacts/mobile/app/settings.tsx"), "utf8");
    expect(mobileSettings).toContain("const canSwitchMarket = true");

    const mobileHome = readFileSync(path.join(repoRoot, "artifacts/mobile/app/(tabs)/index.tsx"), "utf8");
    expect(mobileHome).toContain("homeActiveRequest");
    expect(mobileHome).toContain("home-empty-retry");
  });
});
