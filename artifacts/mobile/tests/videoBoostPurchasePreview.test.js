"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("purchase step previews a product photo or a playable promotional video", () => {
  const src = read("app/boost-video.tsx");
  const start = src.indexOf('step === "purchase" ?');
  const purchaseBlock = src.slice(start, src.indexOf("promoDraftTitle", start));
  assert.match(purchaseBlock, /boost-purchase-preview/);
  assert.match(purchaseBlock, /boost-purchase-video/);
  assert.match(purchaseBlock, /useNativeControls/);
  assert.match(purchaseBlock, /boost-purchase-photo/);
  assert.match(purchaseBlock, /previewVideo \?/);
  assert.match(purchaseBlock, /previewPhoto \?/);
  assert.match(src, /resolveMediaUrl\(r\.images\?\.\[0\]\)/);
  assert.match(src, /boost-configure-video/);
  assert.match(src, /boost-configure-photo/);
  assert.match(src, /listingThumb/);
});

test("purchase preview labels exist in every boost language", () => {
  for (const language of ["En", "Fr", "Ht", "Es"]) {
    const source = read("locales/boost" + language + ".ts");
    assert.match(source, /videoDraft_photoPreview:/);
    assert.match(source, /videoDraft_videoPreview:/);
  }
});

test("unavailable store prices name the missing plan and never enable a blank-price choice", async () => {
  const src = read("app/boost-video.tsx");
  const body = src.match(/const loadPurchaseProducts = useCallback\((async \(\) => \{[\s\S]*?\n  \}), \[user\?\.id, t\]\);/)[1];
  for (const [products, expected] of [
    [{}, "videoDraft_noProducts"],
    [{"1day": {priceString: "  "}, "7day": {priceString: "$15"}}, "videoDraft_day"],
    [{"1day": {priceString: "$5"}}, "videoDraft_week"],
    [{"1day": {priceString: "$5"}, "7day": {priceString: "$15"}}, null],
  ]) {
    let error = "stale";
    const load = require("node:vm").runInNewContext("(" + body + ")", {
      loadId: {current: 0}, user: {id: 1}, setStoreProducts() {}, setProductsLoading() {},
      setProductsError(v) { error = v; }, purchasesAvailability: () => ({ok: true}),
      loadVideoBoostProducts: async () => ({products}), t: k => k,
    });
    await load();
    if (expected === null) assert.equal(error, null);
    else assert.ok(error.includes(expected), error);
  }
  assert.match(src, /disabled=\{purchaseBusy \|\| productsLoading \|\| !store\?\.priceString\?\.trim\(\)\}/);
  assert.match(src, /paddingBottom: Math\.max\(40, insets\.bottom \+ 24\)/);
});
