import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { wholesaleStoreColumns, wholesaleStoreCardWidth, wholesaleStockState } from "../lib/wholesaleHomeLayout.ts";

describe("wholesale storefront column math", () => {
  it("keeps a single listing the same width as a pair card", () => {
    const available = 343;
    const cols = wholesaleStoreColumns(available, 1, 1);
    assert.equal(cols, 2);
    assert.equal(wholesaleStoreCardWidth(available, cols),
      Math.floor((available - 12) / 2),
    );
  });

  it("uses two columns on standard mobile widths", () => {
    for (const w of [320, 375, 390, 430]) {
      const available = w - 32;
      for (const count of [1, 2, 3, 5, 12]) {
        assert.equal(wholesaleStoreColumns(available, count, 1), 2);
      }
      const cols = wholesaleStoreColumns(available, 6, 1);
      assert.equal(cols, 2);
      const card = wholesaleStoreCardWidth(available, cols);
      assert.ok(card * cols + 12 * (cols - 1) <= available);
    }
  });

  it("fits tablets, split screens and enlarged text without overflow", () => {
    assert.equal(wholesaleStoreColumns(736, 8), 3);
    assert.equal(wholesaleStoreColumns(992, 8), 4);
    assert.equal(wholesaleStoreColumns(343, 6, 1.6), 1);
    for (const width of [215, 280, 343, 568, 736, 992, 1200]) {
      for (const scale of [1, 1.3, 1.6, 2]) {
        const cols = wholesaleStoreColumns(width, 8, scale);
        const cardWidth = wholesaleStoreCardWidth(width, cols);
        assert.ok(cardWidth * cols + 12 * (cols - 1) <= width);
      }
    }
  });

  it("distinguishes hidden, unknown, sold out and below-minimum stock", () => {
    assert.equal(wholesaleStockState(15, 12, false), null);
    assert.equal(wholesaleStockState(null, 12), null);
    assert.equal(wholesaleStockState(NaN, 12), null);
    assert.equal(wholesaleStockState(0, 12)?.key, "wholesale_outOfStock");
    assert.equal(wholesaleStockState(11, 12)?.key, "wholesale_belowMinimum");
    assert.equal(wholesaleStockState(12, 12)?.key, "wholesale_inStock");
  });
});
