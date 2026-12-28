import { describe, expect, it } from "vitest";
import {
  canonicalizeMarketplaceCountry,
  listingCountryMatchesViewer,
} from "../lib/marketplaceCountryEligibility";

describe("canonicalizeMarketplaceCountry", () => {
  it("maps ISO codes and aliases to listing country labels", () => {
    expect(canonicalizeMarketplaceCountry("HT")).toBe("Haiti");
    expect(canonicalizeMarketplaceCountry("ht")).toBe("Haiti");
    expect(canonicalizeMarketplaceCountry("Haiti")).toBe("Haiti");
    expect(canonicalizeMarketplaceCountry("ayiti")).toBe("Haiti");
    expect(canonicalizeMarketplaceCountry("US")).toBe("USA");
    expect(canonicalizeMarketplaceCountry("United States")).toBe("USA");
    expect(canonicalizeMarketplaceCountry("")).toBeNull();
  });

  it("matches Haiti listings against HT viewer country", () => {
    expect(listingCountryMatchesViewer("Haiti", "HT")).toBe(true);
    expect(listingCountryMatchesViewer("Haiti", "USA")).toBe(false);
    expect(listingCountryMatchesViewer("USA", "US")).toBe(true);
  });
});
