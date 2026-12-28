"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("WHOLESALE_PUBLIC_LAUNCH is true on mobile (public browse)", () => {
  const src = read("lib/wholesaleAccess.ts");
  assert.match(src, /export const WHOLESALE_PUBLIC_LAUNCH = true/);
  assert.match(src, /if \(WHOLESALE_PUBLIC_LAUNCH\) return true/);
});

test("WholesaleGate allows guests when public launch is on", () => {
  const gate = read("components/wholesale/WholesaleGate.tsx");
  assert.match(gate, /WHOLESALE_PUBLIC_LAUNCH/);
  assert.match(gate, /needsAuth/);
  assert.doesNotMatch(
    gate,
    /if \(!token\) \{\s*router\.replace\("\/auth\/login"\);\s*\}/,
  );
  // Seller/admin still force auth
  assert.match(gate, /\/wholesale\/seller/);
  assert.match(gate, /\/wholesale\/admin/);
});

test("drawer HOME & DISCOVER includes Flexa Wholesale for public access", () => {
  const drawer = read("components/shell/AppDrawer.tsx");
  const discover = drawer.slice(drawer.indexOf('id: "discover"'), drawer.indexOf("const out"));
  assert.match(discover, /drawer-home/);
  assert.match(discover, /drawer-flexa-wholesale/);
  assert.match(discover, /drawer-flexa-restaurant/);
  assert.match(discover, /drawer-seduire-beauty/);
  assert.match(discover, /drawer-flexa-services/);
  assert.match(discover, /drawer-flexa-autoparts/);
  assert.match(discover, /drawer-categories/);
  assert.match(discover, /drawer-offers/);
  assert.match(discover, /drawer-flexa-picks/);
  assert.match(discover, /drawer-promo-videos/);

  const home = discover.indexOf("drawer-home");
  const wholesale = discover.indexOf("drawer-flexa-wholesale");
  const restaurant = discover.indexOf("drawer-flexa-restaurant");
  const beauty = discover.indexOf("drawer-seduire-beauty");
  const services = discover.indexOf("drawer-flexa-services");
  const autoparts = discover.indexOf("drawer-flexa-autoparts");
  const categories = discover.indexOf("drawer-categories");
  assert.ok(home < wholesale && wholesale < restaurant);
  assert.ok(restaurant < beauty && beauty < services);
  assert.ok(services < autoparts && autoparts < categories);
});

test("wholesale hub loads catalog without requiring a token", () => {
  const hub = read("app/wholesale/index.tsx");
  assert.match(hub, /useMarketplace/);
  assert.doesNotMatch(hub, /if \(!token\) return;/);
  assert.match(hub, /fetchWholesaleProductsPage/);
});
