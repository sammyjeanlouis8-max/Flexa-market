"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("shop listings request the selected marketplace country", () => {
  const shopApi = read("lib/shopApi.ts");
  const shop = read("app/shop/[id].tsx");
  assert.match(shopApi, /users\/\$\{userId\}\/listings\$\{qs\}/);
  assert.match(shopApi, /country/);
  assert.match(shop, /listingDetailCountryParam/);
  assert.match(shop, /fetchShopListings\(id, \{ token, country: shopCountry \}\)/);
});

test("PDP never sends the All Countries sentinel as a listing country", () => {
  const helper = read("lib/listingDetailCountry.ts");
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(helper, /isMarketplaceAllCountries/);
  assert.match(pdp, /listingDetailCountryParam\(country, user\?\.country\)/);
  assert.doesNotMatch(pdp, /country \|\| user\?\.country \|\| "Haiti"/);
});

test("PDP keeps country mismatch distinct from a removed listing", () => {
  const api = read("lib/api.ts");
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(api, /body\.code/);
  assert.match(api, /listingCountry/);
  assert.match(pdp, /LISTING_COUNTRY_MISMATCH/);
  assert.match(pdp, /This product is unavailable or was removed/);
  assert.match(pdp, /tr\("View in"\)\} \{mismatchCountry\}/);
  assert.match(pdp, /setReloadNonce/);
});
