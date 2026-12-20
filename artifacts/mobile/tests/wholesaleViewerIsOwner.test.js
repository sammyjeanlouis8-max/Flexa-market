/**
 * PDP must trust API viewerIsOwner + mine list so owners never see Message/Quote.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const mobileRoot = path.join(__dirname, "..");
const apiRoot = path.join(__dirname, "../../api-server");
const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("wholesale viewerIsOwner ownership", () => {
  it("API product detail returns viewerIsOwner and expands managed sellers", () => {
    const src = read(apiRoot, "src/routes/wholesale.ts");
    assert.match(src, /viewerIsOwner:\s*isOwner/);
    assert.match(src, /viewerOwnsWholesaleProduct/);
    const viewer = read(apiRoot, "src/lib/wholesaleViewer.ts");
    assert.match(viewer, /managedSellerId:\s*usersTable\.managedSellerId/);
    assert.match(viewer, /managed.includes\(productSellerId\)/);
  });

  it("native PDP prefers viewerIsOwner and mineOwned over buyer CTAs", () => {
    const src = read(mobileRoot, "app/wholesale/products/[id].tsx");
    assert.match(src, /product\.viewerIsOwner === true/);
    assert.match(src, /mineOwned/);
    assert.match(src, /fetchWholesaleProducts\(\{ mine: true/);
    assert.match(src, /ownershipPending/);
  });

  it("WholesaleProduct type includes viewerIsOwner", () => {
    const api = read(mobileRoot, "lib/wholesaleApi.ts");
    assert.match(api, /viewerIsOwner\?: boolean/);
  });
});
