"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

// Exercise the actual TypeScript clients without booting React Native or contacting production.
function harness() {
  const requests = [];
  const modules = new Map([
    ["../context/AuthContext", { getBaseUrl: () => "https://example.invalid/api" }],
    ["./nativeStoreUa", { withNativeStoreHeaders: (h) => h }],
    ["@react-native-async-storage/async-storage", {}],
    ["react-native", { Dimensions: { get: () => ({ width: 320 }) } }],
  ]);
  function load(name) {
    if (name === "@/lib/adminAccess") return load("./adminAccess");
    if (name === "@/context/MarketplaceContext") return {
      MARKETPLACE_ALL_COUNTRIES: "__ALL__", isMarketplaceAllCountries: (c) => c === "__ALL__",
    };
    if (modules.has(name)) return modules.get(name);
    const { outputText } = ts.transpileModule(read("lib/" + name + ".ts"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    const fetch = async (url) => {
      requests.push(new URL(url));
      return Response.json({});
    };
    new Function("exports", "require", "fetch", outputText)(exports, load, fetch);
    modules.set(name, exports);
    return exports;
  }
  return { load, requests };
}

test("Market and Beauty grids fit small and large phones and tablets", () => {
  const { load } = harness();
  for (const width of [320, 360, 390, 430, 768, 1024]) {
    const { columns, tileWidth, tileHeight } = load("./beautyGrid").beautyGrid(width);
    assert.equal(columns, width >= 768 ? 4 : 2);
    assert.ok(columns * tileWidth + 10 * (columns - 1) + 28 <= width);
    assert.equal(tileHeight, Math.round(tileWidth * 0.8));
    const grid = load("./getGridMetrics").getGridMetrics(width);
    assert.equal(grid.columns, width >= 768 ? 5 : 3);
    assert.ok(grid.cardWidth * grid.columns + grid.gap * (grid.columns - 1) <= width);
  }
});

test("Beauty and Services tile destinations match category filters, assets and languages", async () => {
  const { load, requests } = harness();
  const locales = ["En", "Fr", "Es", "Ht"].map((lang) => read("locales/extra" + lang + ".ts"));
  const beauty = load("./beautyCategoriesCatalog").BEAUTY_PRIMARY_CATEGORIES;
  const services = load("./servicesCategoriesCatalog").SERVICES_PRIMARY_CATEGORIES;
  const country = "Haiti";
  for (const tile of [...beauty, ...services]) {
    const url = new URL(tile.href, "https://example.invalid");
    for (const locale of locales) assert.ok(locale.includes(tile.labelKey + ":"), tile.labelKey);
    const asset = tile.domain
      ? "services/categories/" + tile.photoSlug + ".webp"
      : "beauty/categories/" + tile.slug + ".jpg";
    assert.ok(fs.statSync(path.join(__dirname, "../assets", asset)).size > 1000, asset);
    if (tile.domain === "digital") {
      assert.equal(url.pathname, "/services/digital");
      await load("./digitalServicesApi").fetchDigitalListings({
        category: url.searchParams.get("category"), q: "sample",
      });
      const query = requests.pop().searchParams;
      assert.equal(query.get("category"), tile.slug);
      assert.equal(query.get("q"), "sample");
      assert.equal(query.has("country"), false);
    } else {
      const categorySlug = url.pathname.split("/").pop();
      if (tile.domain === "local") {
        assert.equal(url.pathname, "/services/c/" + tile.slug);
        await load("./servicesApi").fetchServicesBusinesses({ categorySlug, country, domain: "local" }, {});
      } else {
        assert.equal(url.pathname, "/beauty/c/" + tile.slug);
        await load("./beautyApi").fetchBeautyBusinesses({ categorySlug, country }, {});
      }
      const query = requests.pop().searchParams;
      assert.equal(query.get("categorySlug"), tile.slug);
      assert.equal(query.get("country"), country);
    }
  }
});

test("Market, Auto Parts, Restaurant and Wholesale clients preserve category and country", async () => {
  const { load, requests } = harness();
  const country = "Dominican Republic";
  const check = (key, slug) => {
    const query = requests.pop().searchParams;
    assert.equal(query.get(key), slug);
    assert.equal(query.get("country"), country);
  };
  await load("./api").fetchListings({ category: "electronics", q: "phone", country });
  assert.equal(requests.at(-1).searchParams.get("q"), "phone");
  check("category", "electronics");
  for (const { slug } of load("./autopartsCategoriesCatalog").AUTOPARTS_CATEGORY_VISUALS) {
    assert.ok(read("lib/autopartsCategoryImages.ts").includes("/" + slug + ".jpg"), slug);
    await load("./autopartsApi").fetchAutopartsSearch({ category: slug, country });
    check("category", slug);
  }
  for (const businessType of ["traditional", "food_truck", "home_kitchen", "bakery", "catering"]) {
    await load("./restaurantApi").fetchRestaurants({ businessType, country }, {});
    check("businessType", businessType);
  }
  const taxonomy = load("./wholesaleTaxonomy");
  for (const { slug, name } of taxonomy.WHOLESALE_CATEGORIES) {
    assert.equal(taxonomy.findWholesaleCategory(name).slug, slug);
    await load("./wholesaleApi").fetchWholesaleProducts({ category: slug, country }, {});
    check("category", slug);
  }
});

test("shopper country, staff selection and worldwide browsing remain distinct", () => {
  const { resolveStaffBrowseCountry } = harness().load("./staffBrowseCountry");
  const user = { country: "Haiti", role: "user" };
  for (const marketCountry of ["Canada", "__ALL__"]) {
    const shopper = resolveStaffBrowseCountry({ user, marketCountry });
    assert.equal(shopper.country, "Haiti");
    assert.equal(shopper.allCountries, false);
  }
  const admin = { ...user, role: "superadmin" };
  assert.equal(resolveStaffBrowseCountry({ user: admin, marketCountry: "Canada" }).country, "Canada");
  const worldwide = resolveStaffBrowseCountry({ user: admin, marketCountry: "__ALL__" });
  assert.equal(worldwide.country, undefined);
  assert.equal(worldwide.allCountries, true);
});

test("Market translates category slugs while retaining API labels for unknown categories", () => {
  const { marketCategoryLabel } = harness().load("./marketCategoryLabels");
  const category = { name: "Vehicles", slug: "vehicles" };
  assert.deepEqual(["en", "fr", "es", "ht"].map((lang) => marketCategoryLabel(category, lang)),
    ["Vehicles", "Véhicules", "Vehículos", "Machin"]);
  assert.equal(marketCategoryLabel({ name: "Future", slug: "future" }, "fr"), "Future");
});
