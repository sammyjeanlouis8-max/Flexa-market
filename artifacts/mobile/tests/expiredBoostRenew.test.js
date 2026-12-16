"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("expired boost videos show renew CTA and management without a mobile Wallet action", () => {
  const list = read("../api-server/src/routes/boosterPro.ts");
  const screen = read("app/my-videos.tsx");
  const renew = read("app/boost-renew.tsx");
  const api = read("lib/boostApi.ts");
  const analytics = read("app/boost-analytics.tsx");

  assert.match(list, /wasabiVideoPosterPath/);
  assert.match(list, /\/booster\/campaigns\/:id\/renew/);
  assert.match(list, /audienceMode/);
  assert.match(list, /"keep"/);
  assert.match(list, /"modify"/);
  assert.match(screen, /view-boost-campaign-/);
  assert.match(screen, /renew-boost-campaign-/);
  assert.match(screen, /\/boost-renew/);
  assert.match(screen, /pvRenewBoost/);
  assert.match(screen, /item\.posterUrl/);
  assert.match(renew, /boost-renew-screen/);
  assert.match(renew, /boost-renew-pay-blocked|boost_payBlockedTitle/);
  assert.match(renew, /renew-keep-audience/);
  assert.match(renew, /renew-modify-audience/);
  assert.doesNotMatch(renew, /Redirect href="\/my-boosts"/);
  assert.doesNotMatch(renew, /renewBoost\(/);
  assert.doesNotMatch(api, /\/renew|renewBoost/);
  assert.match(list, /webBoostCheckout/);
  assert.match(list, /confirmedUsd !== budget/);
  assert.match(analytics, /analytics-renew-/);
  assert.match(analytics, /\/boost-renew/);
});

test("mobile campaign management has analytics and drafts without Wallet redirects", () => {
  const screen = read("app/my-boosts.tsx");
  assert.doesNotMatch(screen, /onRecharge|\/wallet|Linking\.openURL|impressions \* 0\.62/);
  assert.match(screen, /promoVideoViews/);
  assert.match(screen, /boost-budget-analytics/);
  assert.match(screen, /flexa-boost-renew-/);
  assert.match(screen, /\/boost-renew/);
  const draft = read("app/boost-video.tsx");
  assert.match(draft, /mode: "draft"/);
  assert.doesNotMatch(draft, /renew-confirm|renewBoostId|\/wallet/);
});
