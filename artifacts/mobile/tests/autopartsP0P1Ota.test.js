"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Hub never hardcodes Haiti country fallback", () => {
  const hub = read("app/autoparts/index.tsx");
  assert.doesNotMatch(hub, /\|\|\s*"Haiti"/);
  assert.match(hub, /useMarketplace/);
  assert.match(hub, /needsCountry|autoparts-hub-country-required/);
  assert.match(hub, /countryRequired/);
});

test("Native Autoparts PDP has gallery, buy-now checkout, fitment, report/block", () => {
  const pdp = read("app/autoparts/product/[id].tsx");
  assert.match(pdp, /autoparts-buy-now/);
  assert.match(pdp, /createAutopartsOrder/);
  assert.match(pdp, /presentAutopartsPayment/);
  assert.match(pdp, /fetchAutopartsListingFitment/);
  assert.match(pdp, /autoparts-report-listing/);
  assert.match(pdp, /autoparts-block-seller/);
  assert.match(pdp, /reportListing/);
  assert.match(pdp, /blockUser/);
  assert.doesNotMatch(pdp, /useCart/);
  assert.doesNotMatch(pdp, /autoparts-add-to-cart/);
  assert.doesNotMatch(pdp, /VIN decode awaits the next native build/);
});

test("Seller center is honest about deferred Store billing", () => {
  const center = read("app/autoparts/center.tsx");
  assert.match(center, /autoparts-billing-deferred/);
  assert.match(center, /subscriptionStatus|autoparts_subscriptionStatus/);
  assert.doesNotMatch(center, /autoparts_analytics/);
  assert.match(center, /StoreKit|Play Billing|native store build/i);
});

test("Garage uses curated selectors + VIN decode + delete; offers accept seller quotes", () => {
  const garage = read("app/autoparts/garage.tsx");
  assert.match(garage, /AUTOPARTS_VEHICLE_MAKES/);
  assert.match(garage, /deleteAutopartsGarageVehicle/);
  assert.match(garage, /decodeAutopartsVin/);
  assert.match(garage, /autoparts-garage-decode-vin/);
  assert.match(garage, /Decode VIN|autoparts_decodeVin/);
  assert.doesNotMatch(garage, /ships with the next native build/);

  const offers = read("app/autoparts/offers.tsx");
  assert.match(offers, /fetchAutopartsRequestOffers/);
  assert.match(offers, /autoparts-offer-/);
  assert.match(offers, /acceptAutopartsOffer/);
  assert.doesNotMatch(offers, /native build/i);

  const req = read("app/autoparts/request.tsx");
  assert.match(req, /make:\s*form\.make/);
  assert.doesNotMatch(req, /vehicleMake:/);
});

test("API client exposes fitment + offers + garage delete + VIN decode helpers", () => {
  const api = read("lib/autopartsApi.ts");
  assert.match(api, /fetchAutopartsListingFitment/);
  assert.match(api, /fetchAutopartsRequestOffers/);
  assert.match(api, /deleteAutopartsGarageVehicle/);
  assert.match(api, /decodeAutopartsVin/);
  assert.match(api, /acceptAutopartsOffer/);
  assert.match(api, /createAutopartsOrder/);
});

test("OTA scope: no new native modules / plugins introduced", () => {
  const pkg = read("package.json");
  const app = read("app.json");
  assert.doesNotMatch(pkg, /react-native-vision-camera/);
  assert.doesNotMatch(pkg, /react-native-maps/);
  assert.doesNotMatch(app, /flexa-autoparts-vin/i);
});

/**
 * BUILD BACKLOG (wait for native binary — do not fake in OTA):
 * - StoreKit 2 / Play Billing for Auto Parts subscription after trial
 * - Paid external barcode provider integrations
 */
test("documents native-build backlog markers for deferred Autoparts work", () => {
  const src = fs.readFileSync(__filename, "utf8");
  assert.match(src, /StoreKit 2 \/ Play Billing/);
  assert.match(src, /Paid external barcode provider/);
  assert.doesNotMatch(src, /VIN decode \/ OEM/);
  assert.doesNotMatch(src, /Offer accept \+ paid checkout/);
});
