import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogText } from "../lib/wholesale/catalog.ts";
import { WHOLESALE_CATEGORIES as native, findWholesaleCategory as resolveNative } from "../artifacts/mobile/lib/wholesaleTaxonomy.ts";
import { WHOLESALE_CATEGORIES as web } from "../artifacts/marketplace/src/lib/wholesaleTaxonomy.ts";
import { WHOLESALE_CATEGORIES as api, wholesaleCategoryMatchKeys } from "../artifacts/api-server/src/lib/wholesaleTaxonomy.ts";
import { fetchVisibleWholesaleProductsPage } from "../artifacts/marketplace/src/lib/wholesaleApi.ts";
import { getWholesaleCardWidth, wholesaleHomeColumns, wholesaleStockState } from "../artifacts/mobile/lib/wholesaleHomeLayout.ts";

test("all clients send existing B2B taxonomy slugs; aliases resolve to the same categories", () => {
  assert.equal(native.length, 13);
  assert.deepEqual(native.map(c => c.slug), web.map(c => c.slug));
  assert.deepEqual(native.map(c => c.slug), api.map(c => c.slug));
  for (const c of api) {
    assert.ok(wholesaleCategoryMatchKeys(c.slug).includes(c.name));
    assert.equal(resolveNative(c.name)?.slug, c.slug);
    for (const language of ["en","ht","fr","es"]) {
      assert.notEqual(catalogText(language)(c.slug), c.slug);
    }
  }
});
test("compact grid is two equal-width cards on phones and doesn't expose hidden inventory", () => {
  for (const width of [320, 375, 393, 430]) {
    assert.equal(wholesaleHomeColumns(width), 2);
    assert.ok(getWholesaleCardWidth(width, 2) > 0);
    assert.ok(getWholesaleCardWidth(width, 2) * 2 < width);
  }
  assert.equal(wholesaleStockState(100, 12, false), null);
  assert.equal(wholesaleStockState(0, 12, true)?.key, "wholesale_outOfStock");
  assert.equal(wholesaleStockState(5, 12, true)?.key, "wholesale_belowMinimum");
  assert.equal(wholesaleStockState(100, 12, true)?.key, "wholesale_inStock");
});
test("catalog pagination forwards country, canonical category, search and abort signal; all omits category", async () => {
  const oldFetch = globalThis.fetch;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null } });
  const calls: URL[] = [];
  const controller = new AbortController();
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input), "https://flexamarket.test");
    assert.equal(init?.signal, controller.signal);
    assert.equal(url.pathname, "/api/wholesale/products");
    calls.push(url);
    const offset = Number(url.searchParams.get("offset"));
    return new Response(JSON.stringify({
      products: offset === 0 ? [] : [{ id: 14 }],
      pagination: { offset, limit: 24, hasMore: offset === 0, total: 25 }
    }), { status: 200 });
  };
  try {
    const result = await fetchVisibleWholesaleProductsPage({ q: "rice", country: "Haiti", category: "food-beverages", limit: 24 }, controller.signal);
    assert.deepEqual(result.products.map(p => p.id), [14]);
    assert.equal(calls.length, 2);
    for (const url of calls) {
      assert.equal(url.searchParams.get("country"), "Haiti");
      assert.equal(url.searchParams.get("category"), "food-beverages");
      assert.equal(url.searchParams.get("q"), "rice");
    }
    assert.equal(calls[1].searchParams.get("offset"), "24");
    calls.length = 0;
    await fetchVisibleWholesaleProductsPage({ country: "Haiti", limit: 24 }, controller.signal);
    assert.ok(calls.every(url => !url.searchParams.has("category")));
  } finally {
    globalThis.fetch = oldFetch;
    if (oldStorage) Object.defineProperty(globalThis, "localStorage", oldStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
