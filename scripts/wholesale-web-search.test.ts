import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchWholesaleProducts,
  fetchWholesaleProductsPage,
  fetchVisibleWholesaleProductsPage,
} from "../artifacts/marketplace/src/lib/wholesaleApi.ts";

const oldFetch = globalThis.fetch;
const oldStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const requestUrls: URL[] = [];
function mockPages(...pages: Array<{ products: Array<{ id: number }>; pagination?: object }>) {
  globalThis.fetch = async (input) => {
    requestUrls.push(new URL(String(input), "https://example.test"));
    const page = pages.shift();
    assert.ok(page, "unexpected extra request");
    return Response.json(page);
  };
}
beforeEach(() => {
  requestUrls.length = 0;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key: string) => key === "flexamarket_shopping_location" ? '{"country":"Haiti"}' : null },
  });
});
afterEach(() => {
  globalThis.fetch = oldFetch;
  if (oldStorage) Object.defineProperty(globalThis, "localStorage", oldStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

describe("Wholesale web server-side search", () => {
  it("forwards every filter before server pagination, including zero price", async () => {
    mockPages({ products: [], pagination: { offset: 40, limit: 40, total: 80, hasMore: false } });
    await fetchWholesaleProductsPage({
      country: "USA", q: "rice", city: "Miami", category: "food-beverages",
      supplier: "A & B", warehouse: "Main_100%", minPrice: 0, maxPrice: 50,
      maxMoq: 12, inStockOnly: true, limit: 40, offset: 40,
    });
    assert.deepEqual(Object.fromEntries(requestUrls[0].searchParams), {
      country: "USA", q: "rice", city: "Miami", category: "food-beverages",
      supplier: "A & B", warehouse: "Main_100%", minPrice: "0", maxPrice: "50",
      maxMoq: "12", inStockOnly: "1", limit: "40", offset: "40",
    });
  });

  it("continues past empty intermediate pages without losing the server cursor", async () => {
    mockPages(
      { products: [], pagination: { offset: 0, limit: 40, total: 122, hasMore: true } },
      { products: [], pagination: { offset: 40, limit: 40, total: 122, hasMore: true } },
      { products: [{ id: 91 }], pagination: { offset: 80, limit: 40, total: 122, hasMore: true } },
    );
    const page = await fetchVisibleWholesaleProductsPage({ limit: 40 });
    assert.deepEqual(page.products.map(p => p.id), [91]);
    assert.equal(page.pagination.offset, 80);
    assert.deepEqual(requestUrls.map(url => url.searchParams.get("offset")), ["0", "40", "80"]);
    assert.ok(requestUrls.every(url => url.searchParams.get("country") === "Haiti"));
  });

  it("rejects a non-advancing cursor rather than looping forever", async () => {
    mockPages({ products: [], pagination: { offset: 0, limit: 0, total: 50, hasMore: true } });
    await assert.rejects(fetchVisibleWholesaleProductsPage({ limit: 40 }), /Invalid wholesale pagination/);
    assert.equal(requestUrls.length, 1);
  });

  it("does not interpret a malformed successful response as an empty catalog", async () => {
    globalThis.fetch = async () => Response.json({ error: "bad response" });
    await assert.rejects(fetchWholesaleProductsPage(), /Invalid wholesale catalog response/);
  });

  it("keeps owner inventory multi-country and the legacy list result compatible", async () => {
    mockPages({ products: [{ id: 5 }] });
    assert.deepEqual(await fetchWholesaleProducts({ mine: true }), [{ id: 5 }]);
    assert.equal(requestUrls[0].searchParams.has("country"), false);
    assert.equal(requestUrls[0].searchParams.get("mine"), "1");
  });
});
