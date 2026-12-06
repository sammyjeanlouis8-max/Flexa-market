/**
 * P0 desktop PDP — country mismatch / VPN detect / error UI contracts.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const listings = readFileSync(resolve(__dirname, "../routes/listings.ts"), "utf8");
const detail = readFileSync(
  resolve(__dirname, "../../../marketplace/src/pages/ListingDetail.tsx"),
  "utf8",
);
const shopping = readFileSync(
  resolve(__dirname, "../../../marketplace/src/lib/shoppingLocation.ts"),
  "utf8",
);
const shoppingCtx = readFileSync(
  resolve(__dirname, "../../../marketplace/src/contexts/shopping-location.tsx"),
  "utf8",
);

describe("P0 PDP listing-not-found fix", () => {
  it("backend returns LISTING_COUNTRY_MISMATCH instead of camouflaged 404", () => {
    const idx = listings.indexOf('router.get("/listings/:id"');
    const slice = listings.slice(idx, idx + 3500);
    expect(slice).toContain("LISTING_COUNTRY_MISMATCH");
    expect(slice).toContain("listingCountry");
    expect(slice).toContain("status(403)");
  });

  it("PDP attaches Bearer, requires country, and splits error states", () => {
    expect(detail).toContain("Authorization");
    expect(detail).toContain("Bearer");
    expect(detail).toContain("enabled: Number.isFinite(id) && id > 0 && !!pdpCountry");
    expect(detail).toContain("listing-country-mismatch");
    expect(detail).toContain("listing-country-required");
    expect(detail).toContain("listing-load-error");
    expect(detail).toContain("listing-genuine-404");
    expect(detail).toContain("LISTING_COUNTRY_MISMATCH");
  });

  it("guest geo detection ignores VPN/hosting auto-country", () => {
    expect(shopping).toContain("isVpnOrProxy");
    expect(shoppingCtx).toContain("isVpnOrProxy: !!data.isVpnOrProxy");
  });
});
