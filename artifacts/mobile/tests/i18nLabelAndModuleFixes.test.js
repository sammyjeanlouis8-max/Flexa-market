/**
 * Module CRUD audit fixes: form label fallbacks, ServicesGate auth, Add FABs.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("i18nLabel helper exists with humanize + translateOr + formLabel", () => {
  const src = read("lib/i18nLabel.ts");
  assert.match(src, /export function humanizeKey/);
  assert.match(src, /export function translateOr/);
  assert.match(src, /export function formLabel/);
  assert.match(src, /export function fillI18n/);
  assert.match(src, /value === key/);
  assert.match(src, /replace\(\/_\/g,\s*" "\)/);
});

test("Services and Marketplace dynamic forms use formLabel helpers", () => {
  const services = read("components/services/ServicesDynamicForm.tsx");
  const market = read("components/marketplace/MarketplaceDynamicForm.tsx");
  assert.match(services, /formLabel/);
  assert.match(services, /formOptionLabel/);
  assert.doesNotMatch(services, /t\(labelKey\) \|\| field\.key/);
  assert.match(market, /formLabel/);
  assert.doesNotMatch(market, /t\(labelKey\) \|\| field\.key/);
});

test("LanguageContext exposes tx that guards key echo", () => {
  const src = read("context/LanguageContext.tsx");
  assert.match(src, /tx:\s*\(key:\s*string,\s*fallback:\s*string\)/);
  assert.match(src, /value === key \? fallback/);
});

test("ServicesGate requires auth for sell, provider edit, digital orders", () => {
  const src = read("components/services/ServicesGate.tsx");
  assert.match(src, /\/digital\/sell/);
  assert.match(src, /\/digital\/orders/);
  assert.match(src, /\/provider\/edit/);
});

test("Admin module queues append countryQs via join()", () => {
  const src = read("components/admin/AdminActionList.tsx");
  assert.match(src, /join\("\/wholesale\/admin\/overview"\)/);
  assert.match(src, /join\("\/beauty\/admin\/businesses\?limit=50"\)/);
  assert.match(src, /join\("\/services\/admin\/overview"\)/);
  assert.match(src, /join\("\/admin\/restaurants"\)/);
  assert.match(src, /join\("\/autoparts\/admin\/stores\?limit=50"\)/);
  assert.match(src, /disabled=\{!isAdmin \|\| busyId === `wh-verify-/);
});

test("Restaurant owner Super Admin uses getCanonicalRole", () => {
  const src = read("app/restaurant/owner.tsx");
  assert.match(src, /getCanonicalRole/);
  assert.doesNotMatch(src, /role \|\| ""\)\.toLowerCase\(\) === "super_admin"/);
});

test("Beauty center link titles use tx with body fallbacks", () => {
  const src = read("app/beauty/center.tsx");
  assert.match(src, /tx\(link\.titleKey/);
  assert.match(src, /tx\(link\.bodyKey,\s*link\.fallbackBody\)/);
  assert.match(src, /fallbackBody:\s*"Manage services/);
});

test("Seller Add access remains available; Auto Parts uses the approved-store account", () => {
  assert.match(read("app/wholesale/categories/[slug].tsx"), /wholesale-category-add/);
  assert.match(read("app/restaurant/category/[type].tsx"), /restaurant-category-add/);
  assert.match(read("app/services/categories.tsx"), /services-categories-add/);
  assert.doesNotMatch(read("app/autoparts/categories.tsx"), /autoparts-categories-add/);
  const center = read("app/autoparts/center.tsx");
  assert.match(center, /const approved = store\?\.status === "approved"/);
  assert.match(center, /!approved \? \(/);
  assert.match(center, /\/autoparts\/add-product/);
});

test("Autoparts shell includes the account tab with seller registration/status access", () => {
  const src = read("components/autoparts/AutopartsShell.tsx");
  assert.match(src, /key: "account".*href: "\/autoparts\/center"/);
  const center = read("app/autoparts/center.tsx");
  assert.match(center, /\/autoparts\/status/);
  assert.match(center, /autoparts-center-register/);
});

test("Critical beauty/restaurant/wholesale keys exist in extraEn", () => {
  const src = read("locales/extraEn.ts");
  for (const key of [
    "beauty_myServices",
    "beauty_appointments",
    "beauty_settingsSubtitle",
    "restaurant_emptyTitle",
    "restaurant_addCta",
    "wholesale_addProductCta",
    "autoparts_tabCenter",
    "autoparts_listingHiddenBody",
  ]) {
    assert.match(src, new RegExp(`${key}:`));
  }
});

test("Autoparts delete treats 409 soft-hide as success", () => {
  const api = read("lib/autopartsApi.ts");
  assert.match(api, /res\.status === 409/);
  assert.match(api, /hidden:\s*true/);
  const inv = read("app/autoparts/inventory.tsx");
  assert.doesNotMatch(inv, /key:\s*published \? "deactivate"/);
  assert.match(inv, /result\?\.hidden/);
});

test("Wholesale edit uses taxonomy category chips", () => {
  const src = read("app/wholesale/seller/products/[id]/edit.tsx");
  assert.match(src, /WHOLESALE_CATEGORIES/);
  assert.match(src, /wholesale-edit-category-/);
  assert.doesNotMatch(src, /Field label="Category"/);
});

test("Wholesale seller Mes produits header is not duplicated", () => {
  const src = read("app/wholesale/seller/index.tsx");
  const hits = src.match(/wholesale_myProducts/g) || [];
  assert.ok(hits.length <= 2, `expected at most 2 wholesale_myProducts refs, got ${hits.length}`);
  assert.doesNotMatch(src, /wholesale-seller-quick-product/);
});

test("Mes services OwnerManageBar has no duplicate edit/publish actions", () => {
  const src = read("app/services/center-services.tsx");
  assert.doesNotMatch(src, /key:\s*"photos",\s*onPress:\s*\(\)\s*=>\s*startEdit\(svc\)/);
  assert.doesNotMatch(src, /publishServicesOffering/);
  assert.doesNotMatch(src, /unpublishServicesOffering/);
  assert.match(src, /key:\s*svc\.status === "active" \? "deactivate" : "activate"/);
});
