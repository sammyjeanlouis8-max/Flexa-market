"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("digital chat uses services/digital/conversations not market createConversation", () => {
  const provider = read("app/services/provider/[id].tsx");
  const detail = read("app/services/digital/[id].tsx");
  const api = read("lib/digitalServicesApi.ts");
  assert.match(api, /startDigitalServicesConversation/);
  assert.match(api, /\/services\/digital\/conversations/);
  assert.match(provider, /startDigitalServicesConversation/);
  assert.doesNotMatch(provider, /createConversation/);
  assert.match(detail, /startDigitalServicesConversation/);
  assert.match(detail, /digital-chat-fab/);
});

test("gig sell supports edit via id query", () => {
  const sell = read("app/services/digital/sell.tsx");
  assert.match(sell, /useLocalSearchParams/);
  assert.match(sell, /fetchDigitalListing/);
  assert.match(sell, /updateDigitalListing/);
  assert.match(sell, /putDigitalPackages/);
  assert.match(sell, /isEdit/);
});

test("my-gigs menu includes edit", () => {
  const src = read("app/services/digital/my-gigs.tsx");
  assert.match(src, /services\/digital\/sell\?id=/);
  assert.match(src, /common_edit|editLabel/);
});

test("mobile digital orders screens exist", () => {
  assert.ok(fs.existsSync(path.join(root, "app/services/digital/orders/index.tsx")));
  assert.ok(fs.existsSync(path.join(root, "app/services/digital/orders/[id].tsx")));
  const list = read("app/services/digital/orders/index.tsx");
  const detail = read("app/services/digital/orders/[id].tsx");
  assert.match(list, /fetchDigitalOrders/);
  assert.match(detail, /postDigitalOrderFile|patchDigitalOrder/);
});

test("home CTAs: create, discover, orders/center", () => {
  const home = read("app/services/index.tsx");
  assert.match(home, /services-home-ctas/);
  assert.match(home, /services-home-create/);
  assert.match(home, /services-home-discover/);
  assert.match(home, /digital\/sell|onboarding/);
  assert.match(home, /services_noLocalBusinesses/);
});

test("digital PDP has requirements field", () => {
  const detail = read("app/services/digital/[id].tsx");
  assert.match(detail, /digital-order-requirements/);
  assert.match(detail, /requirements\.trim/);
});
