import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.join(here, "..");
const read = (rel: string) => fs.readFileSync(path.join(srcRoot, rel), "utf8");

test("owner panel includes Hide/Unhide + Stats + Delete", () => {
  const src = read("pages/ListingDetail.tsx");
  assert.match(src, /button-hide-listing/);
  assert.match(src, /button-delete-listing/);
  assert.match(src, /button-owner-stats/);
  assert.match(src, /listing-owner-panel/);
  assert.match(src, /status: makeVisible \? "available" : "removed"/);
});

test("contact-only and out-of-stock block cart/buy on sticky bar", () => {
  const src = read("pages/ListingDetail.tsx");
  assert.match(src, /button-contact-only-chat/);
  assert.match(src, /pdp-out-of-stock-mobile-bar/);
  assert.match(src, /pdp-out-of-stock-desktop/);
  assert.match(src, /isContactOnlyListing/);
});

test("boost badge uses Sponsored (not a fake price discount)", () => {
  const card = read("components/ListingCard.tsx");
  assert.match(card, /listing\.sponsored/);
  assert.equal(/> Featured</.test(card), false);
  const pdp = read("pages/ListingDetail.tsx");
  assert.match(pdp, /pdp-boost-sponsored-badge/);
  assert.match(pdp, /listing\.sponsored/);
  assert.equal(/listing\.featured/.test(pdp), false);
});

test("desktop header exposes Sell + Messages + Cart shortcuts", () => {
  const layout = read("components/Layout.tsx");
  assert.match(layout, /header-sell-shortcut/);
  assert.match(layout, /header-messages-shortcut/);
  assert.match(layout, /cart-icon-button/);
});

test("ht/fr/es/en expose outOfStock + hide/unhide strings", () => {
  for (const [file, outKey] of [
    ["i18n/locales/en.ts", "Out of stock"],
    ["i18n/locales/ht.ts", "Pa gen nan stock"],
    ["i18n/locales/fr.ts", "Rupture de stock"],
    ["i18n/locales/es.ts", "Sin stock"],
  ] as const) {
    const src = read(file);
    assert.ok(src.includes(`outOfStock: "${outKey}"`), file);
    assert.match(src, /hide:\s*"/);
    assert.match(src, /unhide:\s*"/);
  }
});
