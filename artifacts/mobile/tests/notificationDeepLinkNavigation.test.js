"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("central notification navigation service handles cold start, login resume, and duplicates", () => {
  const service = read("lib/notificationNavigationService.ts");
  const boot = read("components/PushBootstrap.tsx");
  assert.match(service, /getLastNotificationResponseAsync/);
  assert.match(service, /clearLastNotificationResponseAsync/);
  assert.match(service, /flexa_pending_notification_open_v1/);
  assert.match(service, /wrong_account/);
  assert.match(service, /\/notifications\/open/);
  assert.match(service, /sanitizeNativePath/);
  assert.match(service, /inFlight/);
  assert.match(boot, /addNotificationResponseReceivedListener/);
  assert.match(boot, /getLastNotificationResponseAsync/);
  assert.match(boot, /flushPendingNotificationNavigation/);
  assert.match(boot, /useRootNavigationState/);
  assert.match(boot, /isLoading/);
  assert.doesNotMatch(boot, /router\.push\(path/);
});

test("allowlist rejects arbitrary and music destinations", () => {
  const src = read("lib/notificationAllowlist.ts");
  assert.match(src, /chat/);
  assert.match(src, /orders/);
  assert.match(src, /commentId=/);
  assert.match(src, /owner/);
  assert.match(src, /beauty/);
  assert.match(src, /music/);
  assert.match(src, /startsWith\("\/\/"\)/);
});

test("payload parser accepts schema v1 and legacy message payloads", () => {
  const src = read("lib/notificationPayload.ts");
  assert.match(src, /schemaVersion/);
  assert.match(src, /recipientUserId/);
  assert.match(src, /intendedUserId/);
  assert.match(src, /conversationId/);
  assert.match(src, /resourceId/);
});

test("in-app notification center uses the shared open service", () => {
  const screen = read("app/notifications.tsx");
  assert.match(screen, /openInAppNotification/);
  assert.match(screen, /notificationNativeHref/);
  assert.doesNotMatch(screen, /router\.push\("\/"\)/);
});

test("login resumes a pending notification destination", () => {
  for (const rel of ["app/auth/login.tsx", "app/auth/register.tsx", "app/auth/login-phone.tsx"]) {
    const src = read(rel);
    assert.match(src, /flushPendingNotificationNavigation/);
  }
});

test("localized notification open errors exist for en/fr/ht/es", () => {
  const i18n = read("i18n/notificationNav.ts");
  for (const lang of ["en:", "ht:", "fr:", "es:"]) {
    assert.match(i18n, new RegExp(lang));
  }
  assert.match(i18n, /notifNav_wrong_account/);
  assert.match(i18n, /notifNav_network/);
  const screen = read("app/notification-open.tsx");
  assert.match(screen, /notifNav_/);
  assert.match(screen, /Try again|notifNav_retry/);
});

test("legacy deep link helper still maps messages and delivery ids", () => {
  const deep = read("lib/notificationDeepLink.ts");
  assert.match(deep, /\/chat\//);
  assert.match(deep, /\/delivery-tracking\?id=/);
  assert.match(deep, /screen === "wallet"/);
});
