/**
 * Owner / store-manager must never see Message Supplier or Request Quote on PDP.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("wholesale owner PDP hides self-message CTAs", () => {
  it("native PDP gates buyer Message/Quote behind ownershipPending + isOwner", () => {
    const src = read("app/wholesale/products/[id].tsx");
    assert.match(src, /const ownershipPending =/);
    assert.match(src, /managedSellerId/);
    assert.match(src, /warehouseSellerId/);
    assert.match(src, /viewerIsOwner/);
    assert.match(src, /mineOwned/);
    assert.match(src, /ownershipPending \? \(/);
    assert.match(src, /\) : isOwner \? \(/);
    assert.match(src, /testID="wholesale-pdp-ownership-pending"/);
    assert.match(src, /testID="wholesale-pdp-edit"/);
    assert.match(src, /testID="wholesale-request-quote"/);
    assert.match(src, /testID="wholesale-chat-seller"/);
    // Both actions live together above the separate owner toolbar.
    const buyerGate = src.match(/\{!ownershipPending && !isOwner \? \(([\s\S]*?)\) : null\}/);
    assert.ok(buyerGate, "Buyer actions must wait for ownership and exclude the owner");
    for (const id of ["wholesale-chat-seller", "wholesale-request-quote"]) {
      const marker = 'testID="' + id + '"';
      assert.ok(buyerGate[1].includes(marker), id + " must be inside the buyer gate");
      assert.equal(src.split(marker).length - 1, 1, id + " must not be duplicated elsewhere");
    }
  });

  it("Auth User type exposes managedSellerId for store managers", () => {
    const auth = read("context/AuthContext.tsx");
    assert.match(auth, /managedSellerId\?:/);
  });
});
