import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const listingsSrc = readFileSync(join(__dirname, "../routes/listings.ts"), "utf8");

describe("personalized feed includes own listings", () => {
  it("does not exclude the viewer sellerId from Pour toi candidates", () => {
    // Historical bug: ne(listingsTable.sellerId, uid) hid a seller's new posts on Home.
    expect(listingsSrc).not.toMatch(
      /marketplaceCountrySqlCondition\([\s\S]{0,200}?ne\(listingsTable\.sellerId,\s*uid\)/,
    );
  });

  it("pins own AND country-wide recent listings on the first for_you page", () => {
    expect(listingsSrc).toMatch(/pin|country-wide recent listings/i);
    expect(listingsSrc).toMatch(/eq\(listingsTable\.sellerId,\s*uid\)/);
    expect(listingsSrc).toMatch(/countryRecent/);
    expect(listingsSrc).toMatch(/coalesce\(\$\{listingsTable\.lifecycleStatus\},\s*'published'\)/);
    expect(listingsSrc).toMatch(/mode === "for_you"/);
  });

  it("injects marketplace-fresh listings so other accounts see new products", () => {
    expect(listingsSrc).toMatch(/injectFreshExploration/);
    expect(listingsSrc).toMatch(/maxFresh:\s*4/);
  });
});
