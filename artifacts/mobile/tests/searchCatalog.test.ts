import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import {
  appendUniqueCatalogRows,
  assertCatalogPage,
  buildCatalogListingParams,
  createCatalogRequestSlot,
  normalizeCatalogCategory,
  type CatalogSelection,
} from "../lib/searchCatalog.ts";

const base: CatalogSelection = {
  country: "Dominican Republic",
  allCountries: false,
  category: null,
  query: "",
  boostedOnly: false,
};

test("All omits the category filter, requests the whole selected country, and never widens access", () => {
  for (const category of [null, "", "ALL", "all"]) {
    const params = buildCatalogListingParams({ ...base, category }, 1);
    assert.equal(params.category, undefined);
    assert.equal(params.country, "Dominican Republic");
    assert.equal(params.allCountries, false);
    assert.equal(params.scope, "country");
    assert.equal(params.catalogBrowse, true);
    assert.equal(params.page, 1);
  }
  assert.equal(normalizeCatalogCategory(" clothing "), "clothing");
  assert.equal(buildCatalogListingParams({ ...base, country: "Haiti", category: "clothing" }, 1).country, "Haiti");
});

test("each category and Boosted filter is sent with the exact selected market, query and page", () => {
  for (const category of ["electronics", "clothing", "vehicles"]) {
    const params = buildCatalogListingParams({ ...base, category, query: " phone ", boostedOnly: true }, 2);
    assert.equal(params.country, base.country);
    assert.equal(params.category, category);
    assert.equal(params.q, "phone");
    assert.equal(params.boosted, true);
    assert.equal(params.page, 2);
  }
  assert.equal(buildCatalogListingParams({ ...base, allCountries: true }, 1).country, undefined);
});

test("category pages retain exact country/filter and deduplicate repeated listing IDs", () => {
  const selected = { ...base, category: "electronics", boostedOnly: true };
  const first = buildCatalogListingParams(selected, 1);
  const second = buildCatalogListingParams(selected, 2);
  assert.deepEqual({ ...first, page: 2 }, second);
  assert.equal(second.catalogBrowse, true);
  assert.deepEqual(appendUniqueCatalogRows([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }, { id: 3 }]), [
    { id: 1 }, { id: 2 }, { id: 3 },
  ]);
});

test("an empty successful page differs from an invalid or failed response", () => {
  assert.equal(assertCatalogPage({ listings: [], page: 1, totalPages: 0 }, 1).listings.length, 0);
  assert.throws(() => assertCatalogPage({ listings: null, page: 1, totalPages: 0 }, 1));
  assert.throws(() => assertCatalogPage({ listings: [], page: 1, totalPages: 1 }, 2));
});

test("rapid category switching cancels the old request even when its transport ignores abort", async () => {
  const slot = createCatalogRequestSlot(1000);
  const old = slot.start();
  let completeOld: (value: string) => void = () => {};
  const oldResult = old.run(() => new Promise<string>((resolve) => { completeOld = resolve; }));
  const oldRejection = assert.rejects(oldResult, /cancelled/);
  await Promise.resolve();
  const latest = slot.start();
  assert.equal(old.signal.aborted, true);
  assert.equal(old.isCurrent(), false);
  assert.equal(await latest.run(async () => "latest category"), "latest category");
  completeOld("wrong category");
  await oldRejection;
  old.finish();
  assert.equal(latest.isCurrent(), true);
  latest.finish();
  assert.equal(slot.isBusy(), false);
});

test("leaving Categories immediately aborts a pending request and returning permits a fresh one", async () => {
  const slot = createCatalogRequestSlot(1000);
  const request = slot.start();
  const pending = request.run(() => new Promise<never>(() => {}));
  const rejection = assert.rejects(pending, /cancelled/);
  slot.cancel();
  await rejection;
  assert.equal(request.signal.aborted, true);
  assert.equal(request.isCurrent(), false);
  const resumed = slot.start();
  assert.deepEqual(await resumed.run(async () => ["home", "categories"]), ["home", "categories"]);
  resumed.finish();
  assert.equal(slot.isBusy(), false);
});

test("hung transport times out, stays current to show a retry, then recovers", async () => {
  const slot = createCatalogRequestSlot(10);
  const slow = slot.start();
  await assert.rejects(slow.run(() => new Promise<never>(() => {})), /Network request failed/);
  assert.equal(slow.signal.aborted, true);
  assert.equal(slow.isCurrent(), true);
  slow.finish();
  const retry = slot.start();
  assert.deepEqual(await retry.run(async () => []), []);
  retry.finish();
});

test("category metadata and product loads are independent; an error does not turn into empty results", async () => {
  const categorySlot = createCatalogRequestSlot(1000);
  const listingSlot = createCatalogRequestSlot(1000);
  const cat = categorySlot.start();
  const products = listingSlot.start();
  await assert.rejects(cat.run(async () => { throw new Error("HTTP 500"); }), /HTTP 500/);
  assert.equal(cat.isCurrent(), true);
  assert.deepEqual(await products.run(async () => [{ id: 44 }]), [{ id: 44 }]);
  assert.equal(products.signal.aborted, false);
  cat.finish();
  products.finish();
});

test("native tab uses a stable focus subscription, cancels both slots on blur, and does not restore filters on every effect", () => {
  const src = readFileSync(resolve(import.meta.dirname, "../app/(tabs)/search.tsx"), "utf8");
  assert.match(src, /useFocusEffect\(useCallback\(\(\) => \{/);
  assert.match(src, /\}, \[categorySlot, listingSlot, persistBrowseState\]\)\);/);
  assert.match(src, /persistBrowseState = useCallback\(\(\) => \{[\s\S]*?latestFilters\.current[\s\S]*?\}, \[\]\);/);
  assert.equal((src.match(/peekSearchBrowseState\(\)/g) ?? []).length, 1);
  assert.match(src, /listingSlot\.cancel\(\);\s*categorySlot\.cancel\(\);/);
  assert.match(src, /browse\?\.selection === selection/);
  assert.match(src, /latestSelection\.current === selection/);
  assert.match(src, /if \(!focused \|\| !isReady\) return/);
  assert.match(src, /setFocusEpoch\(\(n\) => n \+ 1\)/);
  assert.match(src, /\[focused, focusEpoch, isReady, listingSlot, load, publish, selection\]/);
  assert.doesNotMatch(src, /fetchCategories[^;]*catch\(\(\) => \[\]\)/);
  assert.match(src, /testID="search-retry"/);
  assert.match(src, /testID="category-retry"/);
  assert.match(src, /onEndReached=\{\(\) => void loadMore\(\)\}/);
  assert.match(src, /if \(!next\) \{\s*setQuery\(""\);\s*setSearchQuery\(""\);\s*setBoostedOnly\(false\)/);
  assert.match(src, /onPress=\{\(\) => selectCategory\(item\.slug \|\| null\)\}/);
});

test("Home category/All links send fresh navigation intent; API retains server-side country gates", () => {
  const home = readFileSync(resolve(import.meta.dirname, "../app/(tabs)/index.tsx"), "utf8");
  const drawer = readFileSync(resolve(import.meta.dirname, "../components/shell/AppDrawer.tsx"), "utf8");
  const api = readFileSync(resolve(import.meta.dirname, "../lib/api.ts"), "utf8");
  const server = readFileSync(resolve(import.meta.dirname, "../../api-server/src/routes/listings.ts"), "utf8");
  assert.match(home, /router\.navigate\(\{ pathname: "\/search", params: \{ category: "all", browseIntent:/);
  assert.match(home, /router\.navigate\(\{ pathname: "\/search", params: \{ category: cat\.slug, browseIntent:/);
  assert.match(drawer, /href === "\/search" \|\| href === "\/search\?boosted=true"/);
  assert.match(drawer, /boosted: href\.includes\("boosted=true"\) \? "true" : "false"/);
  assert.match(api, /if \(params\.catalogBrowse\) q\.set\("catalogBrowse", "1"\)/);
  assert.match(api, /if \(params\.category\) q\.set\("category", params\.category\)/);
  assert.match(api, /q\.set\("country", params\.country\)/);
  assert.match(server, /if \(category\) baseConditions\.push\(eq\(categoriesTable\.slug, category\)\)/);
  assert.match(server, /marketplaceCountrySqlCondition\(listingsTable\.country, effectiveCountry\)/);
  assert.match(server, /baseConditions\.push\(sql`false` as any\)/);
  assert.match(server, /pinFreshDiscovery = catalogBrowse !== "1"/);
  assert.match(server, /const promaxSnapshot = catalogBrowse === "1"/);
});
