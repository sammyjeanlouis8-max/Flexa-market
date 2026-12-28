import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("native wallet checkout guard", () => {
  it("rejects store-native UAs on wallet cart checkout", () => {
    const src = read("routes/transactions.ts");
    expect(src).toMatch(/NATIVE_WALLET_CHECKOUT_DISABLED/);
    expect(src).toMatch(/isStoreNativeApp/);
    const cartIdx = src.indexOf('router.post("/cart/checkout"');
    expect(cartIdx).toBeGreaterThan(-1);
    const slice = src.slice(cartIdx, cartIdx + 1200);
    expect(slice).toMatch(/isStoreNativeApp/);
    expect(slice).toMatch(/NATIVE_WALLET_CHECKOUT_DISABLED/);
  });

  it("visual search locks authenticated country via resolveBuyerCountry", () => {
    const src = read("routes/visual-search.ts");
    expect(src).toMatch(/resolveBuyerCountry/);
    expect(src).toMatch(/COUNTRY_REQUIRED/);
    expect(src).not.toMatch(
      /const country = \(req\.body\?\.country \|\| req\.query\?\.country \|\| req\.user\?\.country/,
    );
  });

  it("global search queries autoparts_listings and fails closed without country", () => {
    const src = read("routes/global-search.ts");
    expect(src).toMatch(/autopartsListingsTable/);
    expect(src).toMatch(/autopartsStoresTable/);
    expect(src).toMatch(/COUNTRY_REQUIRED/);
    expect(src).toMatch(/\/autoparts\/product\//);
    expect(src).not.toMatch(/searchMarketAndAutoParts/);
  });
});
