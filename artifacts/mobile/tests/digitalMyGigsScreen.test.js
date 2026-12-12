const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");

test("Mes gigs screen has filters, 2-col cards, create CTA (Flexa green)", () => {
  const src = fs.readFileSync(path.join(root, "app/services/digital/my-gigs.tsx"), "utf8");
  assert.match(src, /my-gigs-screen/);
  assert.match(src, /my-gigs-filter-\$\{item\.key\}/);
  assert.match(src, /"all".*"published".*"draft".*"paused"|FilterKey = "all"/);
  assert.match(src, /numColumns=\{2\}/);
  assert.match(src, /StatusBadge/);
  assert.match(src, /formatDigitalStartingPrice/);
  assert.match(src, /my-gigs-create/);
  assert.match(src, /T\.green|servicesTheme/);
  assert.doesNotMatch(src, /#7C3AED|#8B5CF6/);
});

test("hub and digital home link to Mes gigs screen", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  const home = fs.readFileSync(path.join(root, "app/services/digital/index.tsx"), "utf8");
  assert.match(hub, /\/services\/digital\/my-gigs/);
  assert.match(home, /\/services\/digital\/my-gigs/);
});
