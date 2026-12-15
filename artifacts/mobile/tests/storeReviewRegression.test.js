const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const read = (file) => fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");

// Run the real TypeScript adapters with isolated device and store dependencies.
function adapter(file, deps = {}, fetch = () => assert.fail("Unexpected request")) {
  const exports = {};
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const load = (id) => {
    assert.ok(Object.hasOwn(deps, id), id);
    return deps[id];
  };
  const env = { EXPO_PUBLIC_REVENUECAT_API_KEY: "test" };
  new Function("exports", "require", "fetch", "process", outputText)(exports, load, fetch, { env });
  return exports;
}

test("store products accept only known plan IDs and nonempty localized prices", async () => {
  const plans = adapter("lib/sellerPlanIds.ts");
  let identifiers;
  const sdk = {
    configure() {},
    async getOfferings() {
      const availablePackages = identifiers.map(([identifier, priceString]) => ({
        product: { identifier, priceString },
      }));
      return { current: { availablePackages } };
    },
  };
  const rc = adapter("lib/revenueCat.ts", {
    "./sellerPlanIds": plans,
    "react-native": { Platform: { OS: "android" } },
    "react-native-purchases": sdk,
  });
  for (const [plan, ids] of Object.entries(plans.NATIVE_PLAN_STORE_PRODUCTS)) {
    for (const id of [ids.ios, ids.androidProductId, ids.androidProductId + ":monthly"]) {
      identifiers = [[id, "7,99 €"]];
      const result = await rc.loadStoreProducts(42);
      assert.equal(result.products[plan].priceString, "7,99 €");
      assert.equal(result.packages[plan].product.identifier, id);
    }
    identifiers = [[ids.androidProductId + ":yearly", "$99"], [ids.ios, " "], ["constructor", "$1"]];
    assert.deepEqual(await rc.loadStoreProducts(42), { products: {}, packages: {} });
  }
});

test("confirmation requires the requested active plan and handles failed polls", async () => {
  const responses = [null, { active: true, plan: "native_business" },
    { active: "false", plan: "native_basic" }, { active: true, plan: "native_basic" }];
  const api = adapter("lib/subscriptionApi.ts", { "./api": { getApiBase: () => "https://example.invalid" } },
    async () => {
      const data = responses.shift();
      if (!data) throw new Error("offline");
      return Response.json(data);
    });
  const opts = { token: "test", plan: "native_basic", intervalMs: 1 };
  assert.equal(await api.waitForNativePurchaseSync({ ...opts, attempts: 3 }), "timeout");
  assert.equal(await api.waitForNativePurchaseSync({ ...opts, attempts: 1 }), "synced");
  assert.match(read("app/sell.tsx"), /if \(sync === "timeout"\)[\s\S]*?return;\s*}\s*setPaywall\(false\)/);
});

test("Android picker and iOS image selection work without broad library permission", async () => {
  for (const OS of ["android", "ios"]) {
    let requests = 0;
    const picker = adapter("lib/mediaPicker.ts", {
      "react-native": { Platform: { OS } },
      "expo-image-picker": {
        requestMediaLibraryPermissionsAsync: async () => { requests++; return { granted: true }; },
        launchImageLibraryAsync: async () => ({ assets: [{ uri: "file:///selected" }] }),
      },
    });
    assert.equal((await picker.pickFromLibrary({ mediaTypes: ["images"] })).length, 1);
    assert.equal(requests, 0);
    await picker.pickVideosFromLibrary();
    assert.equal(requests, OS === "ios" ? 1 : 0);
  }
});

test("both subscription surfaces show terms and only store-supplied prices", () => {
  for (const file of ["app/subscription.tsx", "components/seller/SellerPaywall.tsx"]) {
    assert.match(read(file), /<SubscriptionDisclosure/);
    assert.doesNotMatch(read(file), /\$\{(?:plan|meta)\.targetUsd\}/);
  }
  const strings = adapter("i18n/nativeScreens.ts").NATIVE_SCREEN_I18N;
  for (const locale of ["ht", "en", "es", "fr"]) {
    for (const key of ["sub_renewal", "sub_privacy", "sub_terms", "sub_license"]) {
      assert.ok(strings[locale][key]?.trim());
    }
  }
});

test("support and offer notifications open the correct native screens", () => {
  const bell = adapter("lib/notificationsApi.ts", { "./api": {} });
  const push = adapter("lib/notificationDeepLink.ts", { "./nativePath": adapter("lib/nativePath.ts") });
  const route = push.pathFromNotificationData;
  assert.equal(route({ screen: "support", params: { threadId: 27 } }), "/support/27");
  assert.equal(route({ screen: "support", url: "/support/29" }), "/support/29");
  assert.equal(route({ screen: "support", threadId: "../orders" }), "/support");
  assert.equal(route({ screen: "offers" }), "/offers");
  assert.equal(route({ screen: "sales" }), "/sales");
  assert.equal(bell.notificationNativeHref({ type: "support_reply", referenceId: 31 }), "/support/31");
  assert.equal(bell.notificationNativeHref({ type: "support_ticket" }), "/support");
  assert.equal(bell.notificationNativeHref({ type: "offer_counter", listingId: 7 }), "/offers");
  assert.equal(bell.notificationNativeHref({ type: "like", listingId: 7 }), "/listing/7");
});

test("offer checkout sends the same offer to quote, PaymentSheet and hosted checkout", async () => {
  const calls = [];
  const api = adapter("lib/stripeCheckoutApi.ts", { "./api": { getApiBase: () => "https://example.invalid" } },
    async (url, options) => {
      const request = JSON.parse(options.body);
      calls.push([new URL(url).pathname, request.listingId, request.offerId, request.quantity]);
      return Response.json({ listingId: 5, quantity: 1, offerId: 17, originalUnitPrice: 23,
        sessionId: "session", clientSecret: "pi_test", total: 23 });
    });
  const opts = { token: "test" };
  const body = { listingId: 5, offerId: 17, quantity: 1 };
  assert.equal((await api.fetchMarketCheckoutQuote(body, opts)).originalUnitPrice, 23);
  await api.createMarketPaymentIntent(body, opts);
  await api.createStripeCheckoutSession(body, opts);
  assert.deepEqual(calls, ["/stripe/checkout/quote", "/stripe/payment-intent", "/stripe/checkout"]
    .map(path => [path, 5, 17, 1]));
  await assert.rejects(api.fetchMarketCheckoutQuote({ ...body, offerId: 99 }, opts), /could not be confirmed/);
});

test("video feed excludes expired, malformed and future campaigns without hiding ordinary clips", async () => {
  const api = adapter("lib/videosApi.ts", {
    "./api": { getApiBase: () => "https://example.invalid" },
    "./mediaUrl": { resolveMediaUrl: uri => uri },
  }, async () => Response.json({ videos: [
    { id: 1, boostEndAt: "2001-02-01T00:00:00Z" },
    { id: 2, boostStartAt: "2099-01-01T00:00:00Z" },
    { id: 3, boostEndAt: "invalid" },
    { id: 4, boostStartAt: "2001-02-01T00:00:00Z", boostEndAt: "2099-01-01T00:00:00Z" },
    { id: 5 },
  ] }));
  const result = await api.fetchVideosFeed();
  assert.deepEqual(result.videos.map(v => v.id), [4, 5]);
});

test("local Services isolate shoppers by country and reserve worldwide browse for staff", () => {
  const { resolveStaffBrowseCountry: browse } = adapter("lib/staffBrowseCountry.ts", {
    "@/context/MarketplaceContext": { MARKETPLACE_ALL_COUNTRIES: "__ALL__", isMarketplaceAllCountries: c => c === "__ALL__" },
    "@/lib/adminAccess": { hasMinRole: u => u?.role === "moderator" },
  });
  assert.equal(browse({ user: { country: "Haiti" }, marketCountry: "USA" }).country, "Haiti");
  assert.equal(browse({ user: null, marketCountry: "USA" }).country, "USA");
  assert.equal(browse({ user: null, marketCountry: "__ALL__" }).allCountries, false);
  assert.equal(browse({ user: { role: "moderator" }, marketCountry: "__ALL__" }).allCountries, true);
});
