import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("global Open Graph share coverage", () => {
  it("exposes OG routes for every major marketplace module", () => {
    const og = read("routes/og.ts");
    for (const route of [
      "/og/:id",
      "/og/music/:id",
      "/og/wholesale/:id",
      "/og/restaurant/:id",
      "/og/beauty/:id",
      "/og/services/digital/:id",
      "/og/services/:id",
      "/og/autoparts/:id",
      "/og/video/:id",
    ]) {
      expect(og).toContain(route);
    }
    // digital must be registered before services/:id
    expect(og.indexOf("/og/services/digital/:id")).toBeLessThan(
      og.indexOf('"/og/services/:id"') >= 0
        ? og.indexOf('"/og/services/:id"')
        : og.indexOf("/og/services/:id"),
    );
  });

  it("nginx bot-proxies module public URLs to OG endpoints", () => {
    const nginx = readFileSync(
      join(__dirname, "../../../marketplace/nginx.seo.conf"),
      "utf8",
    );
    expect(nginx).toMatch(/api\/og\/restaurant\/\$restaurant_id/);
    expect(nginx).toMatch(/api\/og\/beauty\/\$beauty_id/);
    expect(nginx).toMatch(/api\/og\/services\/digital\/\$digital_id/);
    expect(nginx).toMatch(/api\/og\/services\/\$services_id/);
    expect(nginx).toMatch(/api\/og\/autoparts\/\$ap_id/);
    expect(nginx).toMatch(/api\/og\/video\/\$video_id/);
    expect(nginx).toMatch(/api\/og\/\$listing_id/);
  });

  it("native market + video + beauty + digital shares use /api/og/…", () => {
    const listing = readFileSync(
      join(__dirname, "../../../mobile/app/listing/[id].tsx"),
      "utf8",
    );
    // The route delegates both layout and sharing to the premium component.
    expect(listing).toContain('import PremiumListingDetail from "@/components/listing/PremiumListingDetail"');
    expect(listing).toContain("<PremiumListingDetail />");

    const premium = readFileSync(
      join(__dirname, "../../../mobile/components/listing/PremiumListingDetail.tsx"),
      "utf8",
    );
    expect(premium).toMatch(/\/api\/og\/\$\{listingId\}/);

    const home = readFileSync(
      join(__dirname, "../../../mobile/app/(tabs)/index.tsx"),
      "utf8",
    );
    expect(home).toMatch(/\/api\/og\/\$\{item\.id\}/);

    const videos = readFileSync(
      join(__dirname, "../../../mobile/lib/videosApi.ts"),
      "utf8",
    );
    expect(videos).toMatch(/\/api\/og\/video\/\$\{listingId\}/);

    const beauty = readFileSync(
      join(__dirname, "../../../mobile/app/beauty/[id].tsx"),
      "utf8",
    );
    expect(beauty).toMatch(/\/api\/og\/beauty\/\$\{businessId\}/);

    const digital = readFileSync(
      join(__dirname, "../../../mobile/app/services/digital/[id].tsx"),
      "utf8",
    );
    expect(digital).toMatch(/\/api\/og\/services\/digital\/\$\{listing\.id\}/);
  });

  it("web restaurant/beauty/services/wholesale shares use /api/og/…", () => {
    const restaurant = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/restaurant/RestaurantDetail.tsx"),
      "utf8",
    );
    expect(restaurant).toMatch(/\/api\/og\/restaurant\/\$\{id\}/);

    const beauty = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/beauty/BusinessDetail.tsx"),
      "utf8",
    );
    expect(beauty).toMatch(/\/api\/og\/beauty\/\$\{biz!\.id\}/);

    const services = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/services/BusinessDetail.tsx"),
      "utf8",
    );
    expect(services).toMatch(/\/api\/og\/services\/\$\{biz!\.id\}/);

    const wholesale = readFileSync(
      join(__dirname, "../../../marketplace/src/components/wholesale/WholesaleProductActions.tsx"),
      "utf8",
    );
    expect(wholesale).toMatch(/\/api\/og\/wholesale\/\$\{product\.id\}/);
  });
});
