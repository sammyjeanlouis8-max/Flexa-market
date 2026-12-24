"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const test = require("node:test");
const root = path.resolve(__dirname, "../..");
const read = p => fs.readFileSync(path.join(root,p), "utf8");
test("public store, listing and fitment lookup resolve optional authentication", () => {
  const api = read("api-server/src/routes/autoparts.ts");
  for (const route of ["/autoparts/stores/:idOrSlug", "/autoparts/listings/:id", "/autoparts/listings/:id/fitment"]) {
    assert.ok(api.includes(`router.get("${route}", optionalAuth, requireAutopartsAccess`));
  }
  assert.match(api, /selectedCatalogCountries\(req\.user, req\.query\.country\)/);
  assert.match(api, /matchesCatalogCountry\(allowed, store\.country\)/);
  assert.match(api, /req\.userId \? req\.user\?\.country : trustedAutopartsCountry\(req\)/);
});
test("store detail sends a selected browse country in web and native", () => {
  assert.match(read("mobile/app/autoparts/[id].tsx"), /fetchAutopartsStoreDetail\(id, \{ token, country: browseCountry \}\)/);
  assert.match(read("marketplace/src/pages/autoparts/StoreDetail.tsx"), /fetchAutopartsStoreDetail\(id, browseCountry\)/);
  assert.match(read("mobile/lib/autopartsApi.ts"), /opts\.country \? `\?country=\$\{encodeURIComponent\(opts\.country\)\}`/);
  assert.match(read("marketplace/src/lib/autopartsApi.ts"), /country \? `\?country=\$\{encodeURIComponent\(country\)\}`/);
});
test("new orders and chat do not bypass public catalog visibility and buyer country", () => {
  const api = read("api-server/src/routes/autoparts.ts");
  assert.match(api, /!isStaff && !isPublicAutopartsListing\(listing, store\)/);
  assert.match(api, /!buyerCountry \|\| !listingCountry \|\| !matchesCatalogCountry/);
  assert.match(api, /!accountCountry \|\| !matchesCatalogCountry\(\[accountCountry\], listingCountry\)/);
  const paidReceipt = api.indexOf("if (receipt)");
  assert.ok(paidReceipt >= 0);
  assert.ok(api.indexOf("const accountCountry = storeCountry(req.user?.country)", paidReceipt) > paidReceipt);
});
