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
    // Buyer Message CTA must sit in the non-owner branch after isOwner ternary.
    const afterOwnerGate = src.split(/\) : isOwner \? \(/)[1] || "";
    const buyerBranch = afterOwnerGate.split(/\) : \(/)[1] || "";
    assert.match(buyerBranch, /testID="wholesale-chat-seller"/);
    assert.match(buyerBranch, /testID="wholesale-request-quote"/);
    const ownerBranch = afterOwnerGate.split(/\) : \(/)[0] || "";
    assert.doesNotMatch(ownerBranch, /testID="wholesale-chat-seller"/);
    assert.doesNotMatch(ownerBranch, /testID="wholesale-request-quote"/);
  });

  it("Auth User type exposes managedSellerId for store managers", () => {
    const auth = read("context/AuthContext.tsx");
    assert.match(auth, /managedSellerId\?:/);
  });
});
