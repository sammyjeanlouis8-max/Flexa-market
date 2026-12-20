import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("Flexa Wholesale share Open Graph + native open", () => {
  it("OG wholesale route builds product title + image card", () => {
    const og = read("routes/og.ts");
    expect(og).toMatch(/\/og\/wholesale\/:id/);
    expect(og).toMatch(/wholesaleProductsTable/);
    expect(og).toMatch(/og:image/);
    expect(og).toMatch(/\/wholesale\/products\/\$\{id\}/);
  });

  it("native shares the /api/og/wholesale/:id card URL", () => {
    const pdp = readFileSync(
      join(__dirname, "../../../mobile/app/wholesale/products/[id].tsx"),
      "utf8",
    );
    expect(pdp).toMatch(/\/api\/og\/wholesale\/\$\{product\.id\}/);
    expect(pdp).not.toMatch(
      /Share\.share\(\{[\s\S]*flexamarket\.com\/wholesale\/products\/\$\{product\.id\}/,
    );

    const social = readFileSync(
      join(__dirname, "../../../mobile/components/wholesale/ProductSocial.tsx"),
      "utf8",
    );
    expect(social).toMatch(/\/api\/og\/wholesale\/\$\{productId\}/);
  });

  it("nginx wholesale product location proxies bots to OG", () => {
    const nginx = readFileSync(
      join(__dirname, "../../../marketplace/nginx.seo.conf"),
      "utf8",
    );
    expect(nginx).toMatch(/location ~ \^\/wholesale\/products\//);
    expect(nginx).toMatch(/api\/og\/wholesale\/\$product_id/);
    expect(nginx).toMatch(/Vary "User-Agent"/);
    // Must not use ^~ catch-all that would swallow product regex
    expect(nginx).not.toMatch(/location \^~ \/wholesale\//);
  });

  it("web PDP can open native app or App Store / Play", () => {
    const helper = readFileSync(
      join(__dirname, "../../../marketplace/src/lib/openNativeApp.ts"),
      "utf8",
    );
    expect(helper).toMatch(/wholesaleNativeDeepLink/);
    expect(helper).toMatch(/openWholesaleInNativeApp/);
    expect(helper).toMatch(/wholesale\/products\/\$\{/);

    const pdp = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/WholesaleProduct.tsx"),
      "utf8",
    );
    expect(pdp).toMatch(/openWholesaleInNativeApp/);
    expect(pdp).toContain("href={storeUrl}");
    expect(pdp).toMatch(/platform\s*===\s*"ios"\s*\?\s*"App Store"\s*:\s*"Google Play"/);
  });
});
