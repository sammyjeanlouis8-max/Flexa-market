"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("expired boost videos show a poster thumbnail and management without a mobile Wallet action", () => {
  const list = read("../api-server/src/routes/boosterPro.ts");
  const screen = read("app/my-videos.tsx");
  const renew = read("app/boost-renew.tsx");
  const api = read("lib/boostApi.ts");

  assert.match(list, /wasabiVideoPosterPath/);
  assert.match(list, /\/booster\/campaigns\/:id\/renew/);
  assert.match(list, /audienceMode/);
  assert.match(list, /"keep"/);
  assert.match(list, /"modify"/);
  assert.match(screen, /view-boost-campaign-/);
  assert.match(screen, /item\.posterUrl/);
  assert.doesNotMatch(screen, /\/boost-renew|renew-boost-campaign-/);
  assert.match(renew, /Redirect href="\/my-boosts"/);
  assert.doesNotMatch(api, /\/renew|renewBoost/);
  assert.match(list, /webBoostCheckout/);
  assert.match(list, /confirmedUsd !== budget/);
});

test("mobile campaign management has analytics and drafts without Wallet redirects", () => {
  const screen = read("app/my-boosts.tsx");
  assert.doesNotMatch(screen, /onRecharge|\/wallet|Linking\.openURL|impressions \* 0\.62/);
  assert.match(screen, /promoVideoViews/);
  assert.match(screen, /boost-budget-analytics/);
  const draft = read("app/boost-video.tsx");
  assert.match(draft, /mode: "draft"/);
  assert.doesNotMatch(draft, /renew-confirm|renewBoostId|\/wallet/);
});
