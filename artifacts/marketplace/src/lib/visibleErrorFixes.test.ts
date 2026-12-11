import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("visible web error fixes", () => {
  it("sends the guest shopping country on wholesale browse requests", () => {
    const api = read("lib/wholesaleApi.ts");
    assert.match(api, /guestShoppingCountry/);
    assert.match(api, /flexamarket_shopping_location/);
    assert.match(api, /products\/\$\{id\}\$\{qs\}/);
  });

  it("does not keep the hero banner images that return 404", () => {
    const banners = read("lib/marketHeroBanners.ts");
    assert.doesNotMatch(banners, /imageUrl:\s*\n\s*"https:\/\/images\.unsplash\.com\/photo-1556911220-bff31c812dce/);
    assert.match(banners, /photo-1556910103-1c02745aae4d/);
    assert.match(banners, /photo-1556740738-b6a63e27c4df/);
    assert.match(banners, /photo-1441986300917-64674bd600d8/);
    assert.match(banners, /repairHeroImageUrl/);
    assert.match(read("pages/Home.tsx"), /repairHeroImageUrl\(banner\.imageUrl\)/);
  });
});
