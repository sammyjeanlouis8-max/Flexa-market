"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("expired boost videos show a poster thumbnail and a flexible renew action", () => {
  const list = read("../api-server/src/routes/boosterPro.ts");
  const screen = read("app/my-videos.tsx");
  const renew = read("app/boost-renew.tsx");
  const api = read("lib/boostApi.ts");

  assert.match(list, /wasabiVideoPosterPath/);
  assert.match(list, /\/booster\/campaigns\/:id\/renew/);
  assert.match(list, /audienceMode/);
  assert.match(list, /"keep"/);
  assert.match(list, /"modify"/);
  assert.match(screen, /renew-boost-campaign-/);
  assert.match(screen, /item\.posterUrl/);
  assert.match(screen, /\/boost-renew/);
  assert.match(renew, /Keep same audience/);
  assert.match(renew, /Modify audience/);
  assert.match(renew, /BoostAudienceTargeting/);
  assert.match(api, /\/booster\/campaigns\/\$\{boostId\}\/renew/);
});
