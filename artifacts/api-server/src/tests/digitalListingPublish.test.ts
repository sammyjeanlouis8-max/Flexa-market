import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("digital listing create publish policy", () => {
  const src = readFileSync(join(process.cwd(), "src/routes/digitalServices.ts"), "utf8");

  it("publishes for discovery when cover + title present unless draft requested", () => {
    expect(src).toMatch(/coverImage && title\.length >= 3/);
    expect(src).toMatch(/status = "published"/);
    expect(src).toMatch(/requested === "draft"/);
  });

  it("keeps public browse filtered to published while mine=1 returns owner rows", () => {
    expect(src).toMatch(/mine\s*\?\s*sql`l\.seller_id = \$\{req\.userId!\}(?: AND COALESCE\(l\.status, ''\) <> 'deleted')?`\s*:\s*sql`l\.status = 'published'`/);
  });

  it("exposes starting package price on list for Fiverr-style cards", () => {
    expect(src).toMatch(/starting_price_cents/);
    expect(src).toMatch(/startingPriceCents/);
  });

  it("supports category filter + offset pagination on digital listings browse", () => {
    expect(src).toMatch(/req\.query\.category/);
    expect(src).toMatch(/req\.query\.offset/);
    expect(src).toMatch(/hasMore/);
    expect(src).toMatch(/OFFSET \$\{offset\}/);
  });

  it("aggregates ratings and seller level for discovery cards", () => {
    expect(src).toMatch(/avg_rating/);
    expect(src).toMatch(/sellerLevelFromOrders/);
    expect(src).toMatch(/defaultPackagesFromBody/);
  });

  it("does not invent packages or prices when a customer views a listing", () => {
    const detail = src.split('router.get("/services/digital/listings/:id",')[1].split('router.post(')[0];
    expect(detail).toContain("digital_service_packages");
    expect(detail).not.toContain("upsertListingPackages");
    expect(detail).not.toContain("defaultPackagesFromBody");
  });

  it("exposes digital provider profile with cover + aggregated reviews + favorites", () => {
    expect(src).toMatch(/cover_photo_url|coverPhotoUrl/);
    expect(src).toMatch(/profiles\/:userId\/reviews/);
    expect(src).toMatch(/digital_provider_favorites/);
    expect(src).toMatch(/Username already taken/);
  });

  it("supports username profile lookup and portfolio project CRUD", () => {
    expect(src).toMatch(/resolveDigitalProviderUserId/);
    expect(src).toMatch(/digital_portfolio_projects/);
    expect(src).toMatch(/professional_category|professionalCategory/);
    expect(src).toMatch(/profiles\/:userId\/portfolio/);
  });
});
