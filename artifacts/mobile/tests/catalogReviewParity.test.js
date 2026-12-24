"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "../..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");

test("all five native modules expose role-gated catalog moderation, including direct wholesale actions", () => {
  const screen = read("mobile/components/admin/AdminActionList.tsx");
  assert.match(screen, /isAdmin && \(kind === "wholesale" \|\| kind === "beauty" \|\| kind === "services" \|\| kind === "autoparts" \|\| kind === "restaurants"\)/);
  assert.match(screen, /CatalogReviewButton module=\{kind === "restaurants" \? "restaurant" : kind\} country=\{effectiveCountry\}/);
  assert.match(read("mobile/app/admin/restaurants.tsx"), /CatalogReviewButton module="restaurant"/);
  assert.match(read("mobile/app/wholesale/admin/products.tsx"), /CatalogReviewActions module="wholesale" entityTable="wholesale_products"/);
});
test("native requires a reason and explicit confirmation and refreshes after scoped moderation", () => {
  const panel = read("mobile/components/admin/CatalogReview.tsx");
  assert.match(panel, /!reason\.trim\(\) \|\| locked\.current/);
  assert.match(panel, /body: \{ reason: reason\.trim\(\), country: country \|\| undefined \}/);
  assert.match(panel, /onChanged\(\)/);
  assert.match(panel, /qs\.set\("country", country\)/);
  assert.match(panel, /admin\/module-reviews/);
});
test("server intersects country scope on both list and individual decisions", () => {
  const route = read("api-server/src/routes/modulePublicationReviews.ts");
  const scope = read("api-server/src/lib/catalogScope.ts");
  assert.match(route, /countries: selectedCatalogCountries\(req\.user!, req\.query\.country\)/);
  assert.equal((route.match(/mayManageCatalog\(req\.user!, module, entityTable, entityId, req\.body\?\.country\)/g) || []).length, 2);
  assert.match(scope, /selectedCatalogCountries\(user, requestedCountry\)/);
  assert.match(scope, /if \(countries && !countries\.length\) return false/);
});
test("web sends the selected country and hides worldwide bulk controls in a specific country", () => {
  const panel = read("marketplace/src/components/admin/AdminModuleModelsPanel.tsx");
  const api = read("marketplace/src/lib/modulePublicationReviewApi.ts");
  assert.match(panel, /fetchModuleCatalogItems\(module, filter \|\| undefined, scope, catalog \|\| undefined\)/);
  assert.match(panel, /isSa && !scope/);
  assert.match(api, /params\.set\("country", country\)/);
  assert.match(api, /JSON\.stringify\(\{ reason, country: country \|\| undefined \}\)/);
});

test("digital services use the same scoped review interface and explicit approval", () => {
  const native = read("mobile/components/admin/CatalogReview.tsx");
  const web = read("marketplace/src/components/admin/AdminModuleModelsPanel.tsx");
  const route = read("api-server/src/routes/modulePublicationReviews.ts");
  assert.match(native, /digital_service_listings" && status === "rejected"/);
  assert.match(native, /qs\.set\("catalog", catalog\)/);
  assert.match(web, /approveDigitalCatalogItem\(row\.entityId, reason, scope\)/);
  assert.match(route, /digital_service_listings\/:entityId\/approve/);
});
