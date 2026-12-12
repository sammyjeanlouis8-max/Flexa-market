const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");

test("digital home uses Fiverr-style explore groups + trend carousel with Flexa theme", () => {
  const home = fs.readFileSync(path.join(root, "app/services/digital/index.tsx"), "utf8");
  const groups = fs.readFileSync(path.join(root, "lib/servicesDigitalHomeGroups.ts"), "utf8");
  const explore = fs.readFileSync(
    path.join(root, "components/services/DigitalExploreSections.tsx"),
    "utf8",
  );
  assert.match(home, /digital-fiverr-home/);
  assert.match(home, /DigitalExploreSections/);
  assert.match(home, /GigCarouselCard|digital-trend-/);
  assert.match(home, /servicesTheme/);
  assert.match(groups, /Build a brand identity|Créer|brand/);
  assert.match(groups, /DIGITAL_EXPLORE_TILE_FOOTER/);
  assert.match(explore, /DIGITAL_EXPLORE_GROUPS/);
  assert.match(explore, /LinearGradient/);
  // Explore canvas may be near-black (Fiverr Accueil parity); Flexa green stays in ServicesShell.
  assert.doesNotMatch(home, /backgroundColor:\s*["']#000000["']/);
});

test("Services hub digital Accueil embeds Fiverr explore sections", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  assert.match(hub, /DigitalExploreSections/);
  assert.match(hub, /services-hub-digital-explore/);
  assert.match(hub, /mode === "digital"/);
});

test("digital PDP has selectable packages, Order now, and Chat FAB", () => {
  const detail = fs.readFileSync(path.join(root, "app/services/digital/[id].tsx"), "utf8");
  assert.match(detail, /digital-package-tiers/);
  assert.match(detail, /digital-order-now/);
  assert.match(detail, /digital-chat-fab/);
  assert.match(detail, /setSelectedPkgId/);
  assert.match(detail, /createDigitalOrder/);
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

test("API client exposes ratings, packages put, and order create", () => {
  const api = fs.readFileSync(path.join(root, "lib/digitalServicesApi.ts"), "utf8");
  assert.match(api, /avgRating/);
  assert.match(api, /sellerLevel/);
  assert.match(api, /putDigitalPackages|createDigitalOrder/);
  assert.match(api, /reviews/);
});
