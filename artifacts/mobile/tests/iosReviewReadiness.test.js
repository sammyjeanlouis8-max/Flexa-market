const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const ts = require("typescript");
const source = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

function load(file, modules = {}, http = () => assert.fail("unexpected network")) {
  const js = ts.transpileModule(source(file), {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const exports = {};
  new Function("exports", "require", "fetch", "setTimeout", js)(exports, name => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  }, http, (fn, ms) => setTimeout(fn, ms).unref());
  return exports;
}

test("Expo disables only Music capabilities when the native music flag is off", () => {
  const configure = require("../app.config.js");
  const config = require("../app.json").expo;
  const before = process.env.FLEXA_MUSIC_NATIVE;
  try {
    delete process.env.FLEXA_MUSIC_NATIVE;
    const disabled = configure({config});
    const plist = disabled.ios.infoPlist;
    assert.ok(!plist.UIBackgroundModes.includes("audio"));
    assert.ok(plist.UIBackgroundModes.includes("remote-notification"));
    assert.equal(plist.NSSupportsLiveActivities, undefined);
    assert.ok(!disabled.plugins.includes("@bacons/apple-targets"));
    assert.ok(disabled.plugins.includes("./plugins/withConditionalMusicNative.js"));
    process.env.FLEXA_MUSIC_NATIVE = "true";
    const enabled = configure({config});
    assert.ok(enabled.plugins.includes("@bacons/apple-targets"));
    assert.ok(enabled.ios.infoPlist.UIBackgroundModes.includes("audio"));
    assert.equal(enabled.ios.infoPlist.NSSupportsLiveActivities, true);
  } finally {
    if (before === undefined) delete process.env.FLEXA_MUSIC_NATIVE;
    else process.env.FLEXA_MUSIC_NATIVE = before;
  }
});

test("the iOS purchase screen and license page expose Apple's standard agreement", () => {
  const { APPLE_STANDARD_EULA, resolveLegalSlug } = load("constants/legalContent.ts");
  assert.equal(APPLE_STANDARD_EULA, "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/");
  for (const file of ["components/seller/SubscriptionDisclosure.tsx", "app/legal/[slug].tsx"]) {
    assert.match(source(file), /Linking\.openURL\(APPLE_STANDARD_EULA\)/);
  }
  const terms = JSON.stringify(resolveLegalSlug("terms"));
  assert.match(terms, /Video Boost/);
  assert.doesNotMatch(terms, /blocked or unavailable/);
  assert.match(terms, /Professional/);
  assert.match(JSON.stringify(resolveLegalSlug("privacy")), /RevenueCat/);
});

test("all four languages have city, address, billing and audience labels", () => {
  for (const [lang,city] of Object.entries({ En:"City", Es:"Ciudad", Fr:"Ville", Ht:"Vil" })) {
    const locale = load("locales/extra" + lang + ".ts")["EXTRA_" + lang.toUpperCase()];
    assert.equal(locale.market_city, city);
    for (const key of ["market_confirmPayment","market_postal","boost_audience","market_deliveryMethod","subscriptionTitle"]) {
      assert.ok(locale[key]?.trim() && locale[key] !== key, lang + " " + key);
    }
  }
});

function pushHarness({ holdApnsPost = false } = {}) {
  const requests = [];
  let resolve, started;
  let handler;
  let releaseApns, apnsStarted;
  const apnsGate = new Promise(done => { releaseApns = done; });
  const apnsPending = new Promise(done => { apnsStarted = done; });
  const gate = new Promise(done => { resolve = done; });
  const pending = new Promise(done => { started = done; });
  const ok = async () => {};
  const prep = load("lib/pushPrep.ts", {
    "@react-native-async-storage/async-storage": {},
    "expo-device": { isDevice: true },
    "expo-notifications": {
      setNotificationHandler: h => { handler = h; },
      getPermissionsAsync: async () => ({status:"granted"}),
      getExpoPushTokenAsync: async () => { started(); await gate; return {data:"ExpoPushToken[test]"}; },
      getDevicePushTokenAsync: async () => ({ data: "b".repeat(64) }),
      addPushTokenListener: ok, dismissAllNotificationsAsync: ok, setBadgeCountAsync: ok,
    },
    "react-native": { Platform: {OS:"ios"}, AppState: {addEventListener: ok} },
    "./api": {getApiBase: () => "https://unit.invalid"},
    "./musicFeature": {musicEnabled: () => false},
    "./pushChannels": {},
    "./pushDevice": {
      clearPendingUnregister:ok, getOrCreatePushDeviceId: async () => "phone",
      getStoredExpoPushToken:async () => null, storeExpoPushToken:ok,
    },
  }, async (url, req) => {
    requests.push([req.method,req.headers.Authorization]);
    if (holdApnsPost && req.method === "POST" && url.endsWith("/push/apns-token")) {
      apnsStarted();
      await apnsGate;
    }
    return { ok: true, json: async () => ({ ok: true }) };
  });
  return { prep, requests, pending, resolve, apnsPending, releaseApns, handle: id => handler.handleNotification({
    request:{content:{data:{intendedUserId:id}}}
  }) };
}

test("a login during a pending push registration binds the new account only", async () => {
  const h = pushHarness();
  const first = h.prep.registerExpoPushToken("old", 1);
  await h.pending;
  const second = h.prep.registerExpoPushToken("new", 2);
  h.resolve();
  assert.equal(await first, null);
  assert.equal(await second, "ExpoPushToken[test]");
  assert.deepEqual(h.requests,[["POST","Bearer new"],["POST","Bearer new"]]);
  assert.equal((await h.handle(1)).shouldShowBanner,false);
  assert.equal((await h.handle(2)).shouldShowBanner,true);
  await h.prep.unregisterExpoPushToken("old");
  assert.equal(h.prep.getActivePushUserId(),2);
});

test("logout during token acquisition cancels the stale registration", async () => {
  const h = pushHarness();
  const pending = h.prep.registerExpoPushToken("old", 1);
  await h.pending;
  await h.prep.unregisterExpoPushToken("old");
  h.resolve();
  assert.equal(await pending,null);
  assert.deepEqual(h.requests,[["DELETE","Bearer old"]]);
  assert.equal((await h.handle(1)).shouldShowBanner,false);
});

test("logout waits for the already dispatched APNs registration before deleting tokens", async () => {
  const h = pushHarness({ holdApnsPost: true });
  const registering = h.prep.registerExpoPushToken("old", 1);
  await h.pending;
  h.resolve();
  await h.apnsPending;
  // PushBootstrap can observe logout before AuthContext starts unregistering.
  h.prep.setActivePushUser(null);
  const logout = h.prep.unregisterExpoPushToken("old");
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(h.requests, [["POST", "Bearer old"], ["POST", "Bearer old"]]);
  } finally {
    h.releaseApns();
    await Promise.all([registering, logout]);
  }
  assert.deepEqual(h.requests, [["POST", "Bearer old"], ["POST", "Bearer old"], ["DELETE", "Bearer old"]]);
  assert.equal(h.prep.getActivePushUserId(), null);
});

test("an interrupted sandbox activation retries without another charge or a public success message", async () => {
  const store = new Map();
  const storage = {
    async setItem(k,v) { store.set(k,v); },
    async removeItem(k) { store.delete(k); },
    async getItem(k) { return store.get(k) ?? null; },
  };
  const { checkoutVideoBoost } = load("lib/videoBoostCheckout.ts");
  let charges = 0;
  const prepare = async () => ({ boostId: 77, productId: "sku", buy: async () => {
    charges++;
    return {transactionId:"tx"};
  } });
  await assert.rejects(checkoutVideoBoost(storage, 1, prepare, async () => { throw Error("offline"); }));
  const result = await checkoutVideoBoost(storage, 1, prepare, async record => {
    assert.equal(record.transactionId, "tx");
    return {status:"sandbox"};
  });
  assert.equal(result.sandbox, true);
  assert.equal(charges, 1);
  assert.equal(store.size, 0);
});
