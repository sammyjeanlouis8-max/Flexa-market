import { wholesaleFormLabel } from "../../../../lib/wholesale/formLabels";
import { MARKETPLACE_MODULE_SCHEMAS } from "../lib/marketplaceFormSchemas";
import * as webForms from "../../../marketplace/src/lib/marketplaceFormSchemas";
import * as nativeForms from "../../../mobile/lib/marketplaceFormSchemas";
import { describe, expect, it } from "vitest";
import { validCount, validListingCounts } from "../lib/wholesaleInput";
import { clampWholesaleQty, validateWholesaleQuantity } from "../lib/wholesalePackaging";
import {
  catalogText,
  discountBands,
  matchesListing,
  sellerListings,
} from "../../../../lib/wholesale/catalog";

describe("Wholesale catalog and quotation boundaries", () => {
  it.each([1.5, -1, null, true, [], "1e2", "", Infinity, 2147483648])(
    "rejects malformed counts %j",
    (value) => {
      expect(validCount(value)).toBe(false);
      expect(validListingCounts({ stockQuantity: value })).toBe(false);
    },
  );
  it("distinguishes depleted stock from invalid order quantities", () => {
    expect(validListingCounts({ stockQuantity: 0, minOrderQty: 2, itemsPerPackage: 1 })).toBe(true);
    expect(validListingCounts({ minOrderQty: 1 })).toBe(false);
    expect(validListingCounts({ quantityIncrement: 0 })).toBe(false);
  });
  it("caps oversized inputs at the last valid package step", () => {
    const opts = { minOrderQty: 12, quantityIncrement: 5, stockQuantity: 24 };
    for (const [input, expected] of [
      [0, 12],
      [13, 17],
      [22, 22],
      [24, 22],
      [1e30, 22],
    ]) {
      const qty = clampWholesaleQty(input, opts);
      expect(qty).toBe(expected);
      expect(validateWholesaleQuantity(qty, 12, 5, 24)).toBe(true);
    }
    expect(validateWholesaleQuantity(12, 12, 5, 11)).toBe(false);
  });
  it("shows only reachable discounts and never infers a private upper bound", () => {
    const product = {
      minOrderQty: 12,
      quantityIncrement: 5,
      unitPrice: 20,
      stockQuantity: 26,
      tiers: [
        { minQuantity: 1, maxQuantity: 10, unitPrice: 19 },
        { minQuantity: 12, maxQuantity: 13, unitPrice: 20 },
        { minQuantity: 15, maxQuantity: null, unitPrice: 18 },
      ],
    };
    expect(discountBands(product)).toEqual([{ minQuantity: 17, maxQuantity: 22, unitPrice: 18 }]);
    expect(discountBands({ ...product, stockVisible: false })[0].maxQuantity).toBeNull();
    expect(discountBands({ ...product, tiers: [] })).toEqual([]);
  });
  it("keeps drafts, hidden and rejected products distinct", () => {
    const row = { title: "Riz", status: "hidden", stockQuantity: 0 };
    expect(matchesListing(row, "ri", "hidden")).toBe(true);
    expect(matchesListing(row, "", "draft")).toBe(false);
    expect(matchesListing(row, "", "empty")).toBe(true);
    expect(matchesListing({ ...row, reviewStatus: "rejected" }, "", "rejected")).toBe(true);
    expect(matchesListing({ ...row, status: "archived" }, "", "all")).toBe(false);
  });
  it("deduplicates seller pages and removes archived rows", async () => {
    const rows = await sellerListings(async ({ offset }) =>
      offset
        ? [
            { id: 49, status: "active" },
            { id: 50, status: "archived" },
          ]
        : Array.from({ length: 50 }, (_, id) => ({ id, status: "active" })),
    );
    expect(rows).toHaveLength(50);
  });
  it("localizes the primary action in all four locales", () => {
    expect(new Set(["en-US", "ht", "fr", "es"].map((lang) => catalogText(lang)("quote"))).size).toBe(4);
  });
});

describe("Wholesale dynamic form labels", () => {
  it.each(["en", "ht", "fr", "es"])("covers the web and native form keys in %s", (language) => {
    const schemas = MARKETPLACE_MODULE_SCHEMAS.filter((s) => s.module === "wholesale");
    expect(schemas).toHaveLength(13);
    for (const schema of schemas) {
      for (const client of [webForms, nativeForms]) {
        const mirror = client.getMarketplaceFormSchema(schema);
        expect(mirror?.fields.map((field) => field.key)).toEqual(schema.fields.map((field) => field.key));
      }
      expect(wholesaleFormLabel(language, schema.titleKey)).toBe(catalogText(language)(schema.categorySlug));
      for (const field of schema.fields) {
        if (webForms.MARKETPLACE_COMMON_FIELD_KEYS.has(field.key) && nativeForms.MARKETPLACE_COMMON_FIELD_KEYS.has(field.key)) continue;
        const keys = [field.labelKey, ...(field.options ?? []).map((o) => o.labelKey)];
        for (const key of keys) {
          const label = wholesaleFormLabel(language, key);
          expect(wholesaleFormLabel(language, key.replaceAll(".", "_"))).toBe(label);
          expect(label, key).toBeTruthy();
        }
      }
    }
  });
});
