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

test("Play uses the current app, matching monthly IDs and localized prices", async () => {
  const plans = adapter("lib/sellerPlanIds.ts");
  let identifiers;
  let configured;
  const sdk = {
    configure(config) { configured = config; },
    async getOfferings() {
      const availablePackages = identifiers.map(([identifier, priceString]) => ({
        product: { identifier, priceString },
      }));
      return { current: { availablePackages } };
    },
  };
  const rc = adapter("lib/revenueCat.ts", {
    "./sellerPlanIds": plans,
    "./videoBoostStoreProducts": adapter("lib/videoBoostStoreProducts.ts"),
    "react-native": { Platform: { OS: "android" } },
    "react-native-purchases": sdk,
  });
  for (const [plan, ids] of Object.entries(plans.NATIVE_PLAN_STORE_PRODUCTS)) {
    for (const id of [ids.androidProductId, ids.androidProductId + ":monthly"]) {
      identifiers = [[id, "7,99 €"]];
      const result = await rc.loadStoreProducts(42);
      assert.equal(result.products[plan].priceString, "7,99 €");
      assert.equal(result.packages[plan].product.identifier, id);
    }
    identifiers = [[ids.androidProductId + ":yearly", "$99"], [ids.ios, "$5"],
      [ids.androidProductId, " "], ["constructor", "$1"]];
    assert.deepEqual(await rc.loadStoreProducts(42), { products: {}, packages: {} });
    await assert.rejects(rc.purchaseNativePlan(42, plan, {
      [plan]: { product: { identifier: ids.ios, priceString: "$5" } },
    }), /unavailable/);
  }
  assert.deepEqual(configured, { apiKey: "goog_LDBmezxnxQTEhrlQOCYknGfJNoR", appUserID: "42" });
});

test("Android requests only the two Play Video Boost consumables", async () => {
  const ids = ["com.flexamarket.mobile.boost.video.1day", "com.flexamarket.mobile.boost.video.7day"];
  const rc = adapter("lib/revenueCat.ts", {
    "./sellerPlanIds": adapter("lib/sellerPlanIds.ts"),
    "./videoBoostStoreProducts": adapter("lib/videoBoostStoreProducts.ts"),
    "react-native": { Platform: { OS: "android" } },
    "react-native-purchases": {
      configure() {},
      async getProducts(requested, category) {
        assert.deepEqual(requested, ids);
        assert.equal(category, "NON_SUBSCRIPTION");
        return ids.map((identifier, i) => ({
          identifier, priceString: ["$5.00", "$15.00"][i], productCategory: category,
        }));
      },
    },
  });
  const { products } = await rc.loadVideoBoostProducts(42);
  assert.equal(products["1day"].productId, ids[0]);
  assert.equal(products["7day"].productId, ids[1]);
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
  assert.equal(route({ url: "/admin/deliveries?reviewId=81" }), "/admin/deliveries?reviewId=81");
  assert.equal(bell.notificationNativeHref({ type: "admin_delivery_force_review", referenceId: 81 }), "/admin/deliveries?reviewId=81");
  assert.equal(route({ screen: "support", url: "/support/29" }), "/support/29");
  assert.equal(route({ screen: "support", threadId: "../orders" }), "/support");
  assert.equal(route({ screen: "offers" }), "/offers");
  assert.equal(route({ screen: "sales" }), "/sales");
  assert.equal(bell.notificationNativeHref({ type: "support_reply", referenceId: 31 }), "/support/31");
  assert.equal(bell.notificationNativeHref({ type: "support_ticket" }), "/support");
  assert.equal(bell.notificationNativeHref({ type: "offer_counter", listingId: 7 }), "/offers");
  assert.equal(bell.notificationNativeHref({ type: "like", listingId: 7 }), "/listing/7");
});

test("Music shutdown unloads the sound, clears remote controls and prevents restart", async () => {
  let enabled = false;
  const events = [];
  const record = name => () => { events.push(name); };
  const instance = {
    setOnPlaybackStatusUpdate() {}, stopAsync: record("stop"), unloadAsync: record("unload"),
    setIsLoopingAsync() {}, playAsync: record("play"),
  };
  const player = adapter("lib/musicPlayer.ts", {
    "./musicFeature": { musicEnabled: () => enabled },
    "./musicApi": { absoluteMusicUrl: value => value, fetchMusicStreamUrl: async () => "/api/music/stream/test" },
    "./musicAdBreak": { resetAdCounter() {} },
    "@react-native-async-storage/async-storage": { default: { removeItem: record("clear"), setItem() {} } },
    "react-native": { AppState: { addEventListener: () => ({ remove: record("unsubscribe") }) } },
    "expo-av": {
      Audio: { setAudioModeAsync: record("focus"), Sound: { createAsync: async () => {
        events.push("create");
        return { sound: instance };
      } } },
      InterruptionModeIOS: {}, InterruptionModeAndroid: {},
    },
    "flexa-music-now-playing": {
      clearNowPlaying: record("clearRemote"), subscribeRemoteCommands: () => record("detach"),
      updateNowPlaying() {}, updatePlaybackState() {},
    },
  });
  const tracks = [{ id: 1, title: "Test", audio_url: "/api/music/stream/test" }];
  await player.setQueue(tracks);
  assert.deepEqual(events, []);
  enabled = true;
  await player.setQueue(tracks);
  assert.equal(player.getPlayerState().isPlaying, true);
  enabled = false;
  await player.shutdownMusic();
  await player.play();
  await player.resumeAfterInterruption("voice");
  assert.deepEqual(player.getPlayerState().queue, []);
  assert.equal(player.getPlayerState().isPlaying, false);
  for (const event of ["stop", "unload", "detach", "clearRemote", "unsubscribe", "clear"]) {
    assert.ok(events.includes(event), event);
  }
  assert.equal(events.filter(e => e === "create").length, 1);
  assert.ok(!events.includes("play"));
});

test("admin catalog and deep links use the same role, permission and store restrictions", () => {
  const access = adapter("lib/adminAccess.ts");
  const { adminPathAllowed, MORE_MODULES, moduleVisible } = adapter("lib/adminModules.ts", {
    "./adminAccess": access,
    "@/lib/flexaTvLaunch": { isFlexaTvEnabled: () => false },
  });
  for (const role of ["support", "moderator", "admin", "superadmin"]) {
    const allowed = path => adminPathAllowed("/admin/" + path, role, () => true);
    for (const mod of MORE_MODULES) {
      assert.equal(adminPathAllowed(mod.href,role,()=>true),
        moduleVisible(mod,role,()=>true,role === "superadmin"), mod.href);
    }
    for (const key of ["transactions","loans","moncash-transactions","flex-card","agent-applications"]) {
      assert.equal(allowed(key), false, key);
    }
    for (const key of ["refunds","stripe-transactions","ai","team","restaurants"]) {
      assert.equal(allowed(key), role === "superadmin", key);
    }
    assert.equal(allowed("orders"), ["admin","superadmin"].includes(role));
    assert.equal(allowed("payments"), ["admin","superadmin"].includes(role));
    assert.equal(allowed("unknown"), false);
  }
  assert.equal(adminPathAllowed("/admin/payments","admin",()=>false), false);
});

test("accepted offer quotes and both payment transports carry the same offer and quantity", async () => {
  const requests = [];
  let quote = { listingId: 25, quantity: 1, offerId: 9, originalUnitPrice: 80, total: 82.40, deliveryFee: 0 };
  const api = adapter("lib/stripeCheckoutApi.ts", {
    "./api": { getApiBase: () => "https://example.invalid/api" },
    "./nativeStoreUa": adapter("lib/nativeStoreUa.ts", { "react-native": { Platform: { OS: "ios" } } }),
  }, async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return { ok: true, json: async () => ({ ...quote, clientSecret: "pi_test_secret_dummy" }) };
  });
  const input = { listingId: 25, quantity: 1, offerId: 9 };
  const auth = { token: "fixture" };
  const result = await api.fetchMarketCheckoutQuote(input, auth);
  assert.equal(result.originalUnitPrice, 80);
  await api.createMarketPaymentIntent(input, auth);
  await api.createStripeCheckoutSession(input, auth);
  assert.equal(requests.length, 3);
  for (const { body, headers } of requests) {
    assert.equal(body.offerId, 9);
    assert.equal(body.quantity, 1);
    assert.equal(body.listingId, 25);
    assert.match(headers["User-Agent"], /FlexaMarketiOS/);
  }
  const valid = quote;
  for (const change of [{ offerId: undefined }, { offerId: 8 }, { listingId: 6 }, { quantity: 2 },
    { total: "invalid" }, { deliveryFee: null }, { originalUnitPrice: undefined }]) {
    quote = { ...valid, ...change };
    await assert.rejects(api.fetchMarketCheckoutQuote(input, auth), /offer|quote/);
  }
  quote = { ...valid, offerId: null };
  assert.equal((await api.fetchMarketCheckoutQuote({ listingId: 25 }, auth)).total, 82.40);
});

function iosBilling(overrides = {}) {
  const config = [];
  const calls = [];
  const sdk = {
    configure(opts) { config.push(opts); },
    async getOfferings() { return { current: null }; },
    async purchasePackage(pkg) { calls.push(["package", pkg.product.identifier]); },
    async purchaseStoreProduct(product) {
      calls.push(["product", product.identifier]);
      return { transaction: { transactionIdentifier: "tx-1" } };
    },
    ...overrides,
  };
  const plans = adapter("lib/sellerPlanIds.ts");
  const boost = adapter("lib/videoBoostStoreProducts.ts");
  const rc = adapter("lib/revenueCat.ts", {
    "./sellerPlanIds": plans, "./videoBoostStoreProducts": boost,
    "react-native": { Platform: { OS: "ios" } },
    "react-native-purchases": sdk,
  });
  return { rc, config, calls, plans: plans.NATIVE_PLAN_STORE_PRODUCTS, ids: boost.VIDEO_BOOST_PRODUCT_IDS };
}

test("iOS requests only the two video consumables and returns real store transaction IDs", async () => {
  const { rc, config, calls, ids } = iosBilling({
    async getProducts(requested, category) {
      assert.deepEqual(requested, ids);
      assert.equal(category, "NON_SUBSCRIPTION");
      return requested.map((identifier, index) => ({
        identifier, priceString: ["4,99 €", "14,99 €"][index], productCategory: category,
      }));
    },
  });
  const { products } = await rc.loadVideoBoostProducts(42);
  assert.equal(config.length, 1);
  assert.match(config[0].apiKey, /^appl_[A-Za-z0-9]+$/);
  assert.equal(config[0].appUserID, "42");
  for (const [idx, plan] of ["1day", "7day"].entries()) {
    assert.equal(products[plan].priceString, ["4,99 €", "14,99 €"][idx]);
    assert.deepEqual(await rc.purchaseVideoBoostProduct(42, products[plan]), { transactionId: "tx-1" });
    assert.deepEqual(calls[idx], ["product", ids[idx]]);
  }
  await assert.rejects(rc.purchaseVideoBoostProduct(42, { ...products["1day"], planId: "7day" }));
  assert.equal(calls.length, 2);
});

test("bad prices, subscriptions and unrequested IDs cannot be sold as boosts", async () => {
  const { rc } = iosBilling({
    async getProducts(ids) {
      return [
        { identifier: ids[0], priceString: " " },
        { identifier: ids[1], priceString: "20", productCategory: "SUBSCRIPTION" },
        { identifier: "com.flexamarket.boost.video.1day", priceString: "12" },
        { identifier: "com.flexamarket.mobile.boost.video.3day", priceString: "5" },
      ];
    },
  });
  assert.deepEqual((await rc.loadVideoBoostProducts(123)).products, {});
  await assert.rejects(rc.loadVideoBoostProducts(0));
});

test("iOS maps the three monthly plans across current, default and missing products", async () => {
  const pkg = (identifier, priceString) => ({ product: { identifier, priceString } });
  const { rc, plans, calls } = iosBilling({
    async getOfferings() {
      return {
        current: { availablePackages: [pkg(plans.native_basic.ios, "$5.00"), pkg("flexa_business_monthly", "$1")] },
        all: { default: { availablePackages: [pkg(plans.native_business.ios, "$7.99")] } },
      };
    },
    async getProducts(missing, category) {
      assert.deepEqual(missing, [plans.native_professional.ios]);
      assert.equal(category, "SUBSCRIPTION");
      return [{ identifier: missing[0], priceString: "$14.99", productCategory: category }];
    },
  });
  const { products, packages } = await rc.loadStoreProducts(11);
  for (const plan of Object.keys(plans)) {
    assert.equal(products[plan].productId, plans[plan].ios);
    assert.equal(await rc.purchaseNativePlan(11, plan, packages), "purchased");
  }
  assert.deepEqual(calls, [
    ["package", plans.native_basic.ios], ["package", plans.native_business.ios],
    ["product", plans.native_professional.ios],
  ]);
  await assert.rejects(rc.purchaseNativePlan(11, "native_basic", { native_basic: packages.native_business }));
  assert.equal(calls.length, 3);
});

test("iOS resolves monthly plans without an offering and respects purchase cancellations", async () => {
  const { rc, plans } = iosBilling({
    async getOfferings() { throw Error("unavailable"); },
    async getProducts(ids, category) {
      return ids.map(identifier => ({ identifier, productCategory: category, priceString: "9,00 €" }));
    },
    async purchaseStoreProduct() { throw { userCancelled: true }; },
  });
  const result = await rc.loadStoreProducts(1);
  assert.deepEqual(Object.keys(result.products), Object.keys(plans));
  assert.equal(await rc.purchaseNativePlan(1, "native_professional", result.packages), "cancelled");
  const { products } = await rc.loadVideoBoostProducts(1);
  assert.equal(await rc.purchaseVideoBoostProduct(1, products["1day"]), "cancelled");
});

test("native Boost shares a single store selection for photo and video and links to seller subscriptions", () => {
  assert.match(read("app/boost.tsx"), /BoostVideoScreen productFirst/);
  const page = read("app/boost-video.tsx");
  assert.doesNotMatch(page, /Budget from API|day campaign window|boost_payBlockedTitle|estimateDisclaimer/);
  assert.match(page, /loadVideoBoostProducts/);
  assert.equal(page.match(/setPlan\(/g)?.length, 1);
  assert.match(page, /activeOnly: true/);
  assert.match(page, /estimate\.activeReach/);
  assert.doesNotMatch(page, /estimate\.estimatedReach/);
  assert.match(page, /boost-3day-unavailable/);
  assert.match(page, /router.push\("\/subscription"\)/);
  assert.match(page, /priceString/);
  assert.match(page, /boost-configure-photo/);
  assert.match(page, /boost_optionalVideo/);
  assert.match(page, /includeListingVideo: true/);
  assert.match(page, /selectedListing\?\.listingVideoUrl/);
  assert.match(page, /toPlayableVideoUrl\(listingVideo\)/);
  assert.match(page, /listingVideo \|\| await uploadLocalVideo\(\)/);
  assert.match(page, /reuseListingVideo: true/);
  assert.match(page, /previewVideo && !listingVideo/);
  const menu = read("components/listing/PremiumListingDetail.tsx");
  for (const lang of ["En", "Ht", "Fr", "Es"]) {
    const source = read("locales/boost" + lang + ".ts") + read("i18n/nativeScreens.ts");
    for (const key of new Set((page + menu + read("app/subscription.tsx")).match(/\bboost_\w+/g))) {
      assert.ok(source.includes(key + ":"), lang + " " + key);
    }
  }
});

test("Play falls back to seller_plans and receipt recovery refuses ambiguous history", async () => {
  const plans = adapter("lib/sellerPlanIds.ts");
  const availablePackages = Object.values(plans.NATIVE_PLAN_STORE_PRODUCTS).map(p => ({
    product: {identifier: p.androidProductId + ":monthly", priceString:"7,99 €"},
  }));
  const productId = "com.flexamarket.mobile.boost.video.1day";
  const now = Date.now();
  const tx = {productIdentifier: productId, transactionIdentifier:"tx", purchaseDate:new Date(now).toISOString()};
  const rows = [{...tx, purchaseDate:new Date(now-60_000).toISOString()}, {...tx, productIdentifier:"other"}];
  const rc = adapter("lib/revenueCat.ts", {
    "./sellerPlanIds": plans, "./videoBoostStoreProducts": adapter("lib/videoBoostStoreProducts.ts"),
    "react-native": { Platform: { OS: "android" } },
    "react-native-purchases": {
      configure() {},
      async getOfferings() { return {current:null, all:{seller_plans:{availablePackages}}}; },
      async getCustomerInfo() { return {nonSubscriptionTransactions:rows}; },
    },
  });
  assert.equal(Object.keys((await rc.loadStoreProducts(42)).products).length, 3);
  assert.equal(await rc.recoverBoostReceipt(42, productId, now), null);
  rows.push(tx);
  assert.equal(await rc.recoverBoostReceipt(42, productId, now), "tx");
  rows.push({...tx, transactionIdentifier:"another"});
  assert.equal(await rc.recoverBoostReceipt(42, productId, now), null);
});

test("AI sharing is opt-in and module inbox links resolve", async () => {
  const consent = adapter("lib/aiConsent.ts", {"react-native": { Alert: {
    alert(title, body, actions) {
      assert.match(body, /Gemini/);
      actions[0].onPress();
    },
  }}});
  for (const locale of ["ht","fr","es","en"]) for (const purpose of ["chat","translation","photo"])
    assert.equal(await consent.confirmAiSharing(locale,purpose),false);
  for (const file of ["app/autoparts/center.tsx","components/beauty/BeautyShell.tsx"]) {
    assert.match(read(file), /"\/inbox"/);
    assert.doesNotMatch(read(file), /"\/messages"/);
  }
  assert.ok(read("app/(tabs)/inbox.tsx"));
});

test("Play can recover monthly products directly with no usable offering", async () => {
  const plans = adapter("lib/sellerPlanIds.ts");
  const purchased = [];
  const rc = adapter("lib/revenueCat.ts", {
    "./sellerPlanIds": plans, "./videoBoostStoreProducts": adapter("lib/videoBoostStoreProducts.ts"),
    "react-native": { Platform: { OS: "android" } },
    "react-native-purchases": {
      configure() {},
      async getOfferings() { throw new Error("no offering"); },
      async getProducts(ids, category) {
        assert.equal(category, "SUBSCRIPTION");
        assert.deepEqual(ids, Object.values(plans.NATIVE_PLAN_STORE_PRODUCTS).map(p => p.androidProductId));
        return ids.flatMap(id => ["", ":yearly", ":monthly"].map(suffix => ({
          identifier: id + suffix, productCategory: category, priceString: suffix === ":monthly" ? "7,99 €" : "99 €",
        })));
      },
      async purchaseStoreProduct(row) { purchased.push(row.identifier); },
    },
  });
  const { products, packages } = await rc.loadStoreProducts(42);
  assert.equal(Object.keys(products).length, 3);
  assert.equal(products.native_business.priceString, "7,99 €");
  assert.equal(await rc.purchaseNativePlan(42, "native_business", packages), "purchased");
  assert.deepEqual(purchased, ["flexa_business_monthly:monthly"]);
});

test("a preflight error never leaves an uncharged Boost waiting for a receipt", async () => {
  const rc = adapter("lib/revenueCat.ts", {
    "./sellerPlanIds": adapter("lib/sellerPlanIds.ts"),
    "./videoBoostStoreProducts": adapter("lib/videoBoostStoreProducts.ts"),
    "react-native": { Platform: { OS: "ios" } },
    "react-native-purchases": { configure() { throw Error("no store"); } },
  });
  const productId = "com.flexamarket.mobile.boost.video.1day";
  assert.equal(await rc.purchaseVideoBoostProduct(3, {
    productId, planId: "1day", priceString: "$5",
    storeProduct: { identifier: productId, priceString: "$5" },
  }), "unavailable");
});
