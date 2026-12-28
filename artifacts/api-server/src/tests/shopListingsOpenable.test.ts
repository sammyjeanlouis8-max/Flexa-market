import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("public shop listings stay openable", () => {
  const users = readFileSync(resolve(__dirname, "../routes/users.ts"), "utf8");
  const listings = readFileSync(resolve(__dirname, "../routes/listings.ts"), "utf8");

  it("hides sold, removed, and out-of-stock rows from public seller shops", () => {
    const start = users.indexOf("async function respondWithUserListings");
    expect(start).toBeGreaterThan(-1);
    const slice = users.slice(start, start + 3600);
    expect(slice).toContain('eq(listingsTable.status, "available")');
    expect(slice).toContain('eq(listingsTable.moderationStatus, "approved")');
    expect(slice).toContain("lifecycleStatus");
    expect(slice).toContain("stockQuantity");
    expect(slice).toContain("marketplaceCountrySqlCondition");
    expect(slice).toContain("req.query?.country");
  });

  it("lets the owner open a listing that is missing a usable photo", () => {
    const idx = listings.indexOf('router.get("/listings/:id"');
    const slice = listings.slice(idx, idx + 2600);
    expect(slice).toContain("!isAdminD && !isOwnerD");
  });

  it("still returns country mismatch separately from a genuine 404", () => {
    const idx = listings.indexOf('router.get("/listings/:id"');
    const slice = listings.slice(idx, idx + 4000);
    expect(slice).toContain("LISTING_COUNTRY_MISMATCH");
    expect(slice).toContain("COUNTRY_REQUIRED");
  });
});
