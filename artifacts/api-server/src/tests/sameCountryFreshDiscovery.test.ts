import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const listingsSrc = readFileSync(join(__dirname, "../routes/listings.ts"), "utf8");

describe("same-country fresh discovery pin", () => {
  it("weaves brand-new same-country listings into the first discovery page", () => {
    expect(listingsSrc).toMatch(/pinSameCountryFreshOnDiscoveryPage/);
    expect(listingsSrc).toMatch(/injectFreshExploration/);
    expect(listingsSrc).toMatch(/freshPinCountry/);
    expect(listingsSrc).toMatch(/7 \* 86_400_000/);
    expect(listingsSrc).toMatch(/pinFreshDiscovery/);
    expect(listingsSrc).toMatch(/if \(pinFreshDiscovery\) listings = await pinSameCountryFreshOnDiscoveryPage/);
    expect(listingsSrc).toMatch(/scopePromaxSnapshotGroups\(snapshot\.groups, eligibleListingIds\)/);
  });

  it("does not weave fresh listings into catalog browse, filtered category or search pages", () => {
    expect(listingsSrc).toMatch(/const promaxSnapshot = catalogBrowse === "1"/);
    expect(listingsSrc).toMatch(
      /const pinFreshDiscovery = catalogBrowse !== "1" && !\(\s*q \|\| category \|\| subcategory \|\| minPrice \|\| maxPrice \|\| condition \|\| location \|\| city \|\| boosted === "true"\s*\)/,
    );
  });
});
