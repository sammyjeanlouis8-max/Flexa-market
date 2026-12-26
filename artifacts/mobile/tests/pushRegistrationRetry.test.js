"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const source = fs.readFileSync(path.join(__dirname, "../lib/pushPrep.ts"), "utf8");

async function load(modules, http, timers) {
  const ts = require("typescript");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const exports = {};
  new Function("exports", "require", "fetch", "setTimeout", "clearTimeout", js)(
    exports, name => {
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    }, http, timers.setTimeout, timers.clearTimeout,
  );
  return exports;
}

const flush = () => new Promise(resolve => setImmediate(resolve));

async function harness({ permission = "granted", canAskAgain = true, fail = 0, confirmed = true } = {}) {
  let handler;
  let requests = [], pending = new Map(), nextId = 0, foreground, tokenListener;
  let attempts = 0, permissionRequests = 0;
  const appState = { currentState: "active", addEventListener: (_, fn) => { foreground = fn; } };
  const ok = async () => {};
  const timers = {
    setTimeout: (fn, delay) => { const id = ++nextId; pending.set(id, { fn, delay }); return id; },
    clearTimeout: id => { pending.delete(id); },
  };
  const modules = {
    "@react-native-async-storage/async-storage": { multiRemove: ok, getItem: async () => "1", setItem: ok },
    "expo-device": { isDevice: true },
    "react-native": { Platform: { OS: "android" }, AppState: appState, Alert: { alert: (_title, _body, buttons) => buttons?.find(button => button.style !== "cancel")?.onPress?.() } },
    "expo-notifications": {
      setNotificationHandler: value => { handler = value; },
      AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 },
      setNotificationChannelAsync: ok,
      getPermissionsAsync: async () => ({ status: permission, canAskAgain }),
      requestPermissionsAsync: async () => { permissionRequests++; return { status: permission }; },
      getExpoPushTokenAsync: async () => {
        attempts++;
        if (attempts <= fail) throw Error("FCM not ready");
        return { data: "ExpoPushToken[test]" };
      },
      getDevicePushTokenAsync: async () => ({ data: "a".repeat(64) }),
      addPushTokenListener: fn => { tokenListener = fn; },
      dismissAllNotificationsAsync: ok, setBadgeCountAsync: ok,
    },
    "./api": { getApiBase: () => "https://unit.invalid" },
    "./musicFeature": { musicEnabled: () => false },
    "./pushChannels": { ALL_PUSH_CHANNEL_IDS: ["messages"], PUSH_CHANNELS: {
      MESSAGES: "messages", ORDERS: "orders", DEFAULT: "default", ADMIN: "admin", TV: "tv", SYSTEM: "system",
    }},
    "./pushDevice": {
      clearPendingUnregister: ok, getOrCreatePushDeviceId: async () => "device",
      getStoredExpoPushToken: async () => null, storeExpoPushToken: ok,
      markPendingUnregister: ok, getPendingUnregister: async () => null,
    },
  };
  const prep = await load(modules, async (_, req) => {
    requests.push([req.method, req.headers.Authorization]);
    return { ok: true, json: async () => ({ ok: confirmed }) };
  }, timers);
  return {
    prep, requests, pending,
    present: intendedUserId => handler.handleNotification({
      request: { content: { body: "Music lessons", data: { intendedUserId, screen: "messages" } } },
    }),
    attempts: () => attempts, permissionRequests: () => permissionRequests,
    setPermission: status => { permission = status; },
    foreground: async () => {
      appState.currentState = "active";
      assert.equal(typeof foreground, "function");
      foreground("active");
      await flush();
    },
    fireRetry: async () => {
      const entry = [...pending.entries()].find(([, task]) => task.delay !== 30000);
      assert.ok(entry, "retry timer is scheduled");
      pending.delete(entry[0]); entry[1].fn(); await flush();
    },
    tokenChanged: async () => { assert.equal(typeof tokenListener, "function"); tokenListener(); await flush(); },
  };
}

test("Android retries a failed first FCM token automatically and registers once", async () => {
  const h = await harness({ fail: 1 });
  assert.equal(await h.prep.registerExpoPushToken("a", 1), null);
  assert.equal(h.pending.size, 1);
  await h.fireRetry();
  assert.equal(h.prep.getPushPrepStatus().tokenRegistered, true);
  assert.deepEqual(h.requests, [["POST", "Bearer a"]]);
  assert.equal(h.attempts(), 2);
  assert.equal(h.pending.size, 0);
});

test("foreground immediately retries a failed first token without duplicate registration", async () => {
  const h = await harness({ fail: 1 });
  await h.prep.registerExpoPushToken("a", 1);
  await h.foreground();
  assert.equal(h.prep.getPushPrepStatus().tokenRegistered, true);
  assert.equal(h.pending.size, 0);
  assert.deepEqual(h.requests, [["POST", "Bearer a"]]);
});

test("denied permissions do not create a retry or repeatedly show a prompt; Settings grant recovers", async () => {
  const h = await harness({ permission: "denied", canAskAgain: false });
  assert.equal(await h.prep.registerExpoPushToken("a", 1), null);
  await h.foreground();
  assert.equal(h.attempts(), 0);
  assert.equal(h.permissionRequests(), 0);
  assert.equal(h.pending.size, 0);
  h.setPermission("granted");
  await h.foreground();
  assert.deepEqual(h.requests, [["POST", "Bearer a"]]);
});

test("logout cancels retry and prevents stale foreground and token callbacks", async () => {
  const h = await harness({ fail: 1 });
  await h.prep.registerExpoPushToken("old", 1);
  await h.prep.unregisterExpoPushToken("old");
  await h.foreground();
  await h.tokenChanged();
  assert.equal(h.pending.size, 0);
  assert.equal(h.attempts(), 1);
  assert.deepEqual(h.requests, [["DELETE", "Bearer old"]]);
});

test("account change cancels old retry and binds the device only to the new account", async () => {
  const h = await harness({ fail: 1 });
  await h.prep.registerExpoPushToken("old", 1);
  assert.equal(await h.prep.registerExpoPushToken("new", 2), "ExpoPushToken[test]");
  assert.equal(h.pending.size, 0);
  assert.deepEqual(h.requests, [["POST", "Bearer new"]]);
  assert.equal(h.prep.getActivePushUserId(), 2);
});

test("failed token acquisition stops after bounded scheduled retries", async () => {
  const h = await harness({ fail: 9 });
  await h.prep.registerExpoPushToken("a", 1);
  for (let i = 0; i < 3; i++) await h.fireRetry();
  assert.equal(h.pending.size, 0);
  assert.equal(h.attempts(), 4);
  assert.equal(h.requests.length, 0);
});

test("foreground Android alerts appear for the signed-in recipient only", async () => {
  const h = await harness();
  await h.prep.registerExpoPushToken("a", 1);
  for (const id of [1, 2]) {
    const result = await h.present(id);
    for (const key of ["shouldShowAlert", "shouldShowBanner", "shouldPlaySound"]) {
      assert.equal(result[key], id === 1);
    }
  }
});

test("a successful HTTP response without server confirmation schedules recovery", async () => {
  const h = await harness({ confirmed: false });
  assert.equal(await h.prep.registerExpoPushToken("a", 1), null);
  assert.equal(h.prep.getPushPrepStatus().tokenRegistered, false);
  assert.equal(h.pending.size, 1);
});

test("refreshes stale registrations but skips ordinary foreground events", async t => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  const h = await harness();
  await h.prep.registerExpoPushToken("a", 1);
  await h.foreground();
  assert.equal(h.requests.length, 1);
  now += 6 * 60 * 60 * 1000;
  await h.foreground();
  assert.equal(h.requests.length, 2);
});
