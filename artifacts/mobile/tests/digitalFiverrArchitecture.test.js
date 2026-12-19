const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");

test("digital home keeps trend carousel + Flexa theme (no dark explore blocks)", () => {
  const home = fs.readFileSync(path.join(root, "app/services/digital/index.tsx"), "utf8");
  assert.match(home, /digital-fiverr-home/);
  assert.match(home, /GigCarouselCard|digital-trend-/);
  assert.match(home, /servicesTheme/);
  assert.doesNotMatch(home, /DigitalExploreSections/);
  assert.doesNotMatch(home, /DIGITAL_EXPLORE_CANVAS|#0B0D0C/);
});

test("Services hub Accueil is Market-style unified feed (text chips, no category showcase)", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  assert.match(hub, /services-unified-feed/);
  assert.match(hub, /services-category-chips/);
  assert.match(hub, /services-chip-all/);
  assert.match(hub, /ServicesFeedCard/);
  assert.match(hub, /columns/);
  assert.match(hub, /fetchDigitalListingsPage/);
  assert.doesNotMatch(hub, /DigitalExploreSections/);
  assert.doesNotMatch(hub, /ServicesCategoryTile/);
  assert.doesNotMatch(hub, /DIGITAL_EXPLORE_CANVAS/);
  assert.doesNotMatch(hub, /services-sell-service/);
});

test("digital PDP has selectable packages, Order now, and Chat FAB", () => {
  const detail = fs.readFileSync(path.join(root, "app/services/digital/[id].tsx"), "utf8");
  assert.match(detail, /digital-package-tiers/);
  assert.match(detail, /digital-order-now/);
  assert.match(detail, /digital-chat-fab/);
  assert.match(detail, /setSelectedPkgId/);
  assert.match(detail, /await createDigitalOrder\(/);
  assert.match(detail, /packageId: selected.id/);
  assert.match(detail, /digital-confirm-order/);
  assert.match(detail, /onPress=\{submitOrder\}/);
  assert.ok(detail.includes("/services/digital/orders/${order.id}"));
  assert.doesNotMatch(detail, /onOrderBlocked/);
  assert.match(detail, /sellerLevel|levelBadge/);
  assert.match(detail, /T\.accent|T\.green|servicesTheme/);
});

test("Créer gig sends starting price so API seeds Basic/Standard/Premium", () => {
  const sell = fs.readFileSync(path.join(root, "app/services/digital/sell.tsx"), "utf8");
  assert.match(sell, /digital-sell-price/);
  assert.match(sell, /deliveryDays/);
  assert.match(sell, /includes/);
  assert.match(sell, /status:\s*"published"/);
});

test("API client exposes ratings, packages put, order create, and paginated browse", () => {
  const api = fs.readFileSync(path.join(root, "lib/digitalServicesApi.ts"), "utf8");
  assert.match(api, /avgRating/);
  assert.match(api, /sellerLevel/);
  assert.match(api, /putDigitalPackages|createDigitalOrder/);
  assert.match(api, /reviews/);
  assert.match(api, /fetchDigitalListingsPage/);
  assert.match(api, /offset/);
  assert.match(api, /category/);
});
