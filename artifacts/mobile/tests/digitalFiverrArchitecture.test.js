const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");

test("digital home uses Fiverr-style explore groups + trend carousel with Flexa theme", () => {
  const home = fs.readFileSync(path.join(root, "app/services/digital/index.tsx"), "utf8");
  const groups = fs.readFileSync(path.join(root, "lib/servicesDigitalHomeGroups.ts"), "utf8");
  assert.match(home, /digital-fiverr-home/);
  assert.match(home, /DIGITAL_EXPLORE_GROUPS/);
  assert.match(home, /GigCarouselCard|digital-trend-/);
  assert.match(home, /servicesTheme/);
  assert.match(groups, /Build a brand identity|Créer|brand/);
  assert.doesNotMatch(home, /#000000|#000\b/);
});

test("digital PDP has selectable packages, Order now, and Chat FAB", () => {
  const detail = fs.readFileSync(path.join(root, "app/services/digital/[id].tsx"), "utf8");
  assert.match(detail, /digital-package-tiers/);
  assert.match(detail, /digital-order-now/);
  assert.match(detail, /digital-chat-fab/);
  assert.match(detail, /setSelectedPkgId/);
  assert.match(detail, /T\.accent|T\.green|servicesTheme/);
});
