const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");

test("Mes gigs screen has filters, 2-col cards, create CTA (Flexa green)", () => {
  const src = fs.readFileSync(path.join(root, "app/services/digital/my-gigs.tsx"), "utf8");
  const card = fs.readFileSync(path.join(root, "components/services/GigCard.tsx"), "utf8");
  const fav = fs.readFileSync(path.join(root, "components/services/GigFavorites.tsx"), "utf8");
  assert.match(src, /my-gigs-screen/);
  assert.match(src, /my-gigs-filter-\$\{item\.key\}/);
  assert.match(src, /"all".*"published".*"draft".*"paused"|FilterKey = "all"/);
  assert.match(src, /numColumns=\{2\}/);
  assert.match(src, /from "@\/components\/services\/GigCard"/);
  assert.match(src, /my-gigs-create/);
  assert.match(src, /T\.green|servicesTheme/);
  assert.doesNotMatch(src, /#7C3AED|#8B5CF6/);
  assert.match(card, /StatusBadge/);
  assert.match(card, /GigFavoriteButton/);
  assert.match(card, /my-gig-fav-\$\{id\}/);
  assert.match(fav, /GigFavoritesProvider/);
  assert.match(fav, /user\?\.id \?\? "guest"/);
});

test("create entry lives on owner profile; digital home can still open Mes gigs", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  const home = fs.readFileSync(path.join(root, "app/services/digital/index.tsx"), "utf8");
  const profile = fs.readFileSync(path.join(root, "app/services/provider/[id].tsx"), "utf8");
  assert.doesNotMatch(hub, /\/services\/digital\/my-gigs/);
  assert.doesNotMatch(hub, /services-sell-service/);
  assert.match(home, /\/services\/digital\/my-gigs/);
  assert.match(profile, /provider-create-service/);
  assert.match(profile, /\/services\/digital\/sell/);
});

test("services layout wraps digital gigs with GigFavoritesProvider", () => {
  const layout = fs.readFileSync(path.join(root, "app/services/_layout.tsx"), "utf8");
  assert.match(layout, /GigFavoritesProvider/);
});

test("digital home wires GigFavoriteButton on trend and list cards", () => {
  const home = fs.readFileSync(path.join(root, "app/services/digital/index.tsx"), "utf8");
  assert.match(home, /GigFavoriteButton/);
  assert.match(home, /gigCoverWrap/);
  assert.match(home, /listCoverWrap/);
});
