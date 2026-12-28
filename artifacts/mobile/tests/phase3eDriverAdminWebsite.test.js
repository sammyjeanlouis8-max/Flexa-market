"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const SCREENS = [
  "app/driver-apply.tsx",
  "app/driver-dashboard.tsx",
  "app/admin/index.tsx",
  "app/website.tsx",
];

test("driver/admin/website screens are native (no WebView / no NativePlaceholder)", () => {
  for (const rel of SCREENS) {
    const source = read(rel);
    assert.equal(source.includes("NativePlaceholder"), false, rel);
    assert.equal(
      /from\s+["']react-native-webview["']|<\s*WebView\b/.test(source),
      false,
      rel,
    );
  }
});

test("driver APIs hit delivery endpoints", () => {
  const api = read("lib/driverApi.ts");
  assert.match(api, /\/delivery\/application/);
  assert.match(api, /\/delivery\/apply/);
  assert.match(api, /\/delivery\/driver\/stats/);
  assert.match(api, /\/delivery\/driver\/location/);
  assert.match(api, /\/delivery\/browse/);
  assert.match(api, /\/delivery\/\$\{deliveryId\}\/accept|\/delivery\/.*\/accept/);
  assert.match(api, /\/delivery\/my/);
  const apply = read("app/driver-apply.tsx");
  assert.ok(apply.includes('"/delivery/application/draft"'));
  assert.ok(apply.includes('"/delivery/apply"'));
  assert.match(apply, /onPress=\{\(\) => void submit\(\)/);
  const dash = read("app/driver-dashboard.tsx");
  for (const path of ["/delivery/driver/stats", "/delivery/available", "/delivery/my", "/delivery/deliveries"]) {
    assert.ok(dash.includes(path), path);
  }
});

test("admin hub loads /admin/stats without WebView", () => {
  const api = read("lib/adminApi.ts");
  const screen = read("app/admin/index.tsx");
  assert.match(api, /\/admin\/stats/);
  assert.match(screen, /<CommandCenterDashboard/);
  assert.match(screen, /FlexaControlShell activeTab="dashboard"/);
  assert.match(read("components/admin/CommandCenterDashboard.tsx"), /\/admin\/stats/);
  assert.equal(screen.includes("SafeWebView"), false);
});

test("website entry stays informational native CTA to Home", () => {
  const screen = read("app/website.tsx");
  assert.match(screen, /website_cta|useLanguage/);
  assert.match(screen, /website_title|website_heroSub|no longer embeds/i);
  assert.equal(screen.includes("react-native-webview"), false);
});
