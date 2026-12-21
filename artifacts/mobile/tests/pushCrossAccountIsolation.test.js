"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const apiRoot = path.join(root, "..", "api-server");
const marketplaceRoot = path.join(root, "..", "marketplace");

test("push channels are aligned between mobile and api-server", () => {
  const mobile = read("lib/pushChannels.ts");
  const server = fs.readFileSync(path.join(apiRoot, "src/lib/pushChannels.ts"), "utf8");
  for (const id of [
    "default",
    "flexa-messages",
    "orders",
    "admin-broadcast",
    "flexa-tv",
    "system",
  ]) {
    assert.match(mobile, new RegExp(`"${id}"`));
    assert.match(server, new RegExp(`"${id}"`));
  }
  assert.match(read("lib/pushPrep.ts"), /ALL_PUSH_CHANNEL_IDS|PUSH_CHANNELS/);
  assert.match(
    fs.readFileSync(path.join(apiRoot, "src/routes/messages.ts"), "utf8"),
    /channelId:\s*"flexa-messages"/,
  );
});

test("logout and account switch unregister Expo push tokens", () => {
  const auth = read("context/AuthContext.tsx");
  assert.match(auth, /unregisterExpoPushToken/);
  assert.match(auth, /unregisterExpoPushToken\(previous\)/);
  assert.match(auth, /unregisterExpoPushToken\(current\)/);
  assert.match(auth, /clearLocalPushState/);
  const prep = read("lib/pushPrep.ts");
  assert.match(prep, /export async function unregisterExpoPushToken/);
  assert.match(prep, /method:\s*"DELETE"/);
  assert.match(prep, /deviceId/);
  assert.match(prep, /RETRY_DELAYS_MS|withRetries/);
  assert.match(prep, /markPendingUnregister|PENDING_UNREGISTER|pending_unregister/);
  assert.match(prep, /dismissAllNotificationsAsync|setBadgeCountAsync/);
});

test("device id is stable UUID storage without sensitive identifiers", () => {
  const device = read("lib/pushDevice.ts");
  assert.match(device, /flexa_push_device_id_v1/);
  assert.doesNotMatch(device, /AdvertisingId|getPhoneNumber|Settings\.Secure|getImei\(/i);
  assert.match(device, /randomUUID|fm-/);
  assert.match(device, /pending_unregister|PendingUnregister/);
});

test("backend deleteExpoPushToken enforces user ownership", () => {
  const src = fs.readFileSync(path.join(apiRoot, "src/lib/expo-push.ts"), "utf8");
  assert.match(src, /eq\(expoPushTokensTable\.userId,\s*userId\)/);
  assert.match(src, /eq\(expoPushTokensTable\.token/);
  assert.match(src, /ne\(expoPushTokensTable\.userId,\s*opts\.userId\)/);
  assert.match(src, /stampNotificationPushData/);
  const payloadSrc = fs.readFileSync(path.join(apiRoot, "src/lib/notificationPayload.ts"), "utf8");
  assert.match(payloadSrc, /intendedUserId:\s*userId/);
  const route = fs.readFileSync(path.join(apiRoot, "src/routes/push.ts"), "utf8");
  assert.match(route, /token or deviceId required/);
  assert.match(route, /deleted/);
});

test("PushBootstrap blocks unauthorized and cross-account deep links", () => {
  const boot = read("components/PushBootstrap.tsx");
  assert.match(boot, /addNotificationReceivedListener/);
  assert.match(boot, /addNotificationResponseReceivedListener/);
  assert.match(boot, /getLastNotificationResponseAsync/);
  assert.match(boot, /recipientMatches|recipientUserId|intendedUserId/);
  assert.match(boot, /openNotificationPayload|flushPendingNotificationNavigation/);
  assert.match(boot, /parseNotificationPayload/);
  assert.match(boot, /clearLocalPushState/);
  assert.doesNotMatch(boot, /insertNotification|fabricat/i);
});

test("notification deep links expose notificationId helper", () => {
  const src = read("lib/notificationDeepLink.ts");
  assert.match(src, /notificationIdFromPushData/);
  assert.match(src, /intendedUserId|authenticated/);
});

test("WebView shell registers with deviceId (not null)", () => {
  const app = read("App.tsx");
  assert.match(app, /getOrCreatePushDeviceId/);
  assert.doesNotMatch(app, /deviceId:\s*null/);
});

test("marketplace logout unregisters Expo/APNs and web push", () => {
  const auth = fs.readFileSync(
    path.join(marketplaceRoot, "src/contexts/auth.tsx"),
    "utf8",
  );
  assert.match(auth, /disablePush/);
  assert.match(auth, /unregisterMarketplacePush/);
  const hook = fs.readFileSync(
    path.join(marketplaceRoot, "src/hooks/useExpoPushToken.ts"),
    "utf8",
  );
  assert.match(hook, /export async function unregisterMarketplacePush/);
  assert.match(hook, /flexa_push_device_id_v1/);
  assert.match(hook, /method:\s*"DELETE"/);
  assert.match(hook, /deviceId/);
});

test("EAS project id remains stable", () => {
  const app = JSON.parse(read("app.json"));
  assert.equal(app.expo.extra.eas.projectId, "45ba4fe9-5e46-42cc-aea4-7a15d9b45f7e");
  const prep = read("lib/pushPrep.ts");
  assert.match(prep, /45ba4fe9-5e46-42cc-aea4-7a15d9b45f7e/);
});
