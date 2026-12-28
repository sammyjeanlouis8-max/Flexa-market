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

  it("keeps the seller and country-wide candidates in the recent pool", () => {
    expect(listingsSrc).toContain("[...ownRecent, ...recent].map(wrap)");
    expect(listingsSrc).toMatch(/eq\(listingsTable\.sellerId,\s*uid\)/);
    expect(listingsSrc).toMatch(/countryRecent/);
    expect(listingsSrc).toMatch(/coalesce\(\$\{listingsTable\.lifecycleStatus\},\s*'published'\)/);
    expect(listingsSrc).toMatch(/mode === "for_you"/);
  });

  it("keeps fresh discovery separate from the personalized cursor stream", () => {
    const route = listingsSrc.split('router.get("/listings/personalized"')[1].split('router.post(')[0];
    expect(route).toContain("diversifyProducts(countryRecent, countryRecent.length)");
    expect(route).not.toContain("injectFreshExploration(");
    expect(route).toContain("ranked.slice(offset, offset + limit)");
  });
});
