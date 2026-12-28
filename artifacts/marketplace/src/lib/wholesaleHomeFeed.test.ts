import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  partitionWholesaleHomeFeed,
  groupProductsByManufacturer,
} from "./wholesaleHomeFeed";
import type { WholesaleProduct } from "./wholesaleApi";

function product(partial: Partial<WholesaleProduct> & { id: number; sellerId: number }): WholesaleProduct {
  return {
    title: partial.title || `Product ${partial.id}`,
    unitPrice: 25,
    currency: "USD",
    minOrderQty: 12,
    wholesaleUnitType: "bag",
    images: partial.images || [`https://cdn.example.com/${partial.id}.jpg`],
    sellerName: partial.sellerName || `Seller ${partial.sellerId}`,
    country: "Haiti",
    ...partial,
  } as WholesaleProduct;
}

describe("partitionWholesaleHomeFeed", () => {
  it("does not repeat a single product across Featured, Top makers, and feed", () => {
    const list = [
      product({
        id: 101,
        sellerId: 7,
        title: "Riz blanc",
        sellerName: "Chelot goat",
        images: ["https://cdn.example.com/rice.jpg"],
      }),
    ];
    const { featured, topMakers, feedMakers } = partitionWholesaleHomeFeed(list);
    assert.equal(featured.length, 1);
    assert.equal(featured[0].id, 101);
    assert.equal(topMakers.length, 0);
    assert.equal(feedMakers.length, 0);
  });

  it("keeps distinct products/sellers across sections without ID overlap", () => {
    const list = [
      product({ id: 1, sellerId: 10, sellerName: "Alpha" }),
      product({ id: 2, sellerId: 10, sellerName: "Alpha" }),
      product({ id: 3, sellerId: 20, sellerName: "Beta" }),
      product({ id: 4, sellerId: 20, sellerName: "Beta" }),
      product({ id: 5, sellerId: 30, sellerName: "Gamma" }),
      product({ id: 6, sellerId: 30, sellerName: "Gamma" }),
      product({ id: 7, sellerId: 40, sellerName: "Delta" }),
    ];
    const { featured, topMakers, feedMakers } = partitionWholesaleHomeFeed(list, {
      featuredLimit: 2,
      topMakersLimit: 2,
      feedLimit: 4,
    });

    const featuredIds = new Set(featured.map((p) => p.id));
    const topIds = new Set(topMakers.flatMap((m) => m.products.map((p) => p.id)));
    const feedIds = new Set(feedMakers.flatMap((m) => m.products.map((p) => p.id)));

    assert.equal(featured.length, 2);
    for (const id of featuredIds) {
      assert.equal(topIds.has(id), false, `featured id ${id} leaked into top makers`);
      assert.equal(feedIds.has(id), false, `featured id ${id} leaked into feed`);
    }
    for (const id of topIds) {
      assert.equal(feedIds.has(id), false, `top maker product ${id} leaked into feed`);
    }

    const topSellers = new Set(topMakers.map((m) => m.sellerId));
    for (const m of feedMakers) {
      assert.equal(topSellers.has(m.sellerId), false, `seller ${m.sellerId} in both top and feed`);
    }
  });

  it("dedupes duplicate product rows in the source list for featured", () => {
    const list = [
      product({ id: 9, sellerId: 1 }),
      product({ id: 9, sellerId: 1 }),
      product({ id: 10, sellerId: 2 }),
    ];
    const { featured } = partitionWholesaleHomeFeed(list, { featuredLimit: 6 });
    assert.deepEqual(featured.map((p) => p.id), [9, 10]);
  });

  it("groups manufacturers by seller with product tiles", () => {
    const makers = groupProductsByManufacturer([
      product({ id: 1, sellerId: 5, sellerName: "Chelot goat" }),
      product({ id: 2, sellerId: 5, sellerName: "Chelot goat" }),
    ]);
    assert.equal(makers.length, 1);
    assert.equal(makers[0].sellerId, 5);
    assert.equal(makers[0].productCount, 2);
    assert.equal(makers[0].products.length, 2);
  });
});
