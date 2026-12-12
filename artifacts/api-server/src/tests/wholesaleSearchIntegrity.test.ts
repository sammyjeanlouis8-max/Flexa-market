import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  parseWholesaleTiers,
  priceForWholesaleQty,
  validateWholesaleQuantity,
} from "../lib/wholesalePackaging";
import { calculateWholesaleQuoteTotals } from "../lib/wholesalePricing";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("wholesale search integrity — quantity (group A)", () => {
  const moq = 10;
  const increment = 5;
  const stock = 20;

  const cases: Array<[number | typeof NaN, boolean]> = [
    [9, false],
    [10, true],
    [12, false],
    [15, true],
    [15.2, false],
    [20, true],
    [25, false],
    [-1, false],
    [0, false],
    [NaN, false],
  ];

  for (const [qty, ok] of cases) {
    it(`quantity ${String(qty)} => ${ok ? "ACCEPT" : "REJECT"}`, () => {
      expect(validateWholesaleQuantity(qty as number, moq, increment, stock)).toBe(ok);
    });
  }
});

describe("wholesale search integrity — price tiers (group B)", () => {
  const product = {
    unitPrice: 10,
    tiers: [
      { minQuantity: 20, maxQuantity: 49, unitPrice: 8 },
      { minQuantity: 50, maxQuantity: null, unitPrice: 6 },
    ],
  };

  it("applies tier pricing at MOQ and higher volumes", () => {
    expect(priceForWholesaleQty(product, 10) * 10).toBe(100);
    expect(priceForWholesaleQty(product, 20) * 20).toBe(160);
    expect(priceForWholesaleQty(product, 30) * 30).toBe(240);
    expect(priceForWholesaleQty(product, 50) * 50).toBe(300);
    expect(priceForWholesaleQty(product, 100) * 100).toBe(600);
  });

  it("keeps negotiated quotation unit prices unchanged", () => {
    const negotiated = calculateWholesaleQuoteTotals({
      lines: [{ quantity: 20, unitPrice: 7.5, minOrderQty: 20 }],
    });
    expect(negotiated.lines[0]?.unitPrice).toBe(7.5);
    expect(negotiated.subtotal).toBe(150);
    expect(priceForWholesaleQty(product, 20)).toBe(8);
  });
});

describe("wholesale search integrity — tiers validation", () => {
  it("accepts valid tiers and empty arrays", () => {
    expect(parseWholesaleTiers([])).toEqual([]);
    expect(
      parseWholesaleTiers([{ minQuantity: 20, maxQuantity: 49, unitPrice: 8 }]),
    ).toEqual([{ minQuantity: 20, maxQuantity: 49, unitPrice: 8 }]);
  });

  it("rejects invalid tiers before writes", () => {
    expect(parseWholesaleTiers(null)).toBeNull();
    expect(parseWholesaleTiers([{ minQuantity: 0, unitPrice: 5 }])).toBeNull();
    expect(parseWholesaleTiers([{ minQuantity: 10, maxQuantity: 5, unitPrice: 5 }])).toBeNull();
    expect(parseWholesaleTiers([{ minQuantity: 10, unitPrice: -1 }])).toBeNull();
    expect(parseWholesaleTiers([{ minQuantity: 10, unitPrice: "x" }])).toBeNull();
  });
});

describe("wholesale search integrity — wiring", () => {
  it("moves filters to the API and keeps pagination enabled", () => {
    const search = read("../../../mobile/app/wholesale/search.tsx");
    const api = read("../../../mobile/lib/wholesaleApi.ts");
    const routes = read("../routes/wholesale.ts");
    const quotes = read("../routes/wholesaleQuotes.ts");
    const card = read("../../../mobile/components/wholesale/WholesaleProductCard.tsx");

    expect(search).toContain("hasMore={hasMore}");
    expect(search).not.toContain("!minPrice && !maxPrice && !maxMoq && !inStockOnly");
    expect(search).toContain("AbortController");
    expect(search).toContain("page.pagination.offset + page.pagination.limit");
    expect(search).toContain("inStockOnly");
    expect(search).toContain("minPrice");

    expect(api).toContain('qs.set("inStockOnly", "1")');
    expect(api).toContain("minPrice");
    expect(api).toContain("maxMoq");

    expect(routes).toContain("INVALID_WHOLESALE_FILTERS");
    expect(routes).toContain("inStockOnly");
    expect(routes).toContain("desc(wholesaleProductsTable.createdAt), desc(wholesaleProductsTable.id)");
    expect(routes).toContain("INVALID_WHOLESALE_TIERS");
    expect(routes).toContain("db.transaction(async (tx)");
    expect(routes).toContain("parseWholesaleTiers");

    expect(quotes).toContain("INVALID_WHOLESALE_QUANTITY");
    expect(quotes).toContain("INSUFFICIENT_WHOLESALE_STOCK");
    expect(quotes).toContain("validateWholesaleQuantity");
    expect(quotes).not.toContain("quantity = Math.max(quantity, minOrderQty)");

    expect(card).toContain("priceForQty");
    expect(card).toContain("effectiveUnitPrice");
  });

  it("keeps payment stock reservation atomic and guarded", () => {
    const stripe = read("../lib/wholesaleStripe.ts");
    expect(stripe).toContain("for(\"update\")");
    expect(stripe).toContain("stockQuantity} >= ${item.quantity}");
    expect(stripe).toContain("wholesaleInventoryTable.stockQuantity} - ${item.quantity}");
  });
});
