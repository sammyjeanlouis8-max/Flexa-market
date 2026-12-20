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
    "./videoBoostStoreProducts": adapter("lib/videoBoostStoreProducts.ts"),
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
