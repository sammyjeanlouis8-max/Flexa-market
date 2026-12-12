const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");

test("ServicesFeedCard uses provider cover only (no category stock art)", () => {
  const card = fs.readFileSync(
    path.join(root, "components/services/ServicesFeedCard.tsx"),
    "utf8",
  );
  assert.match(card, /imageUrl/);
  assert.match(card, /formattedPrice/);
  assert.match(card, /providerName/);
  assert.match(card, /digitalFavoriteId/);
  assert.doesNotMatch(card, /servicesCategoryImage|DigitalExplore|photoSlug/);
});

test("hub defaults to digital marketplace feed with Tous chip", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  assert.match(hub, /useState<Mode>\("digital"\)/);
  assert.match(hub, /selectedCategory/);
  assert.match(hub, /services-chip-all/);
  assert.match(hub, /backgroundColor:\s*"#EEEEEE"/);
});

test("digital feed cards hide country (worldwide gigs)", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  assert.match(hub, /kind === "digital"/);
  assert.match(hub, /location=\{null\}/);
  assert.doesNotMatch(hub, /location=\{g\.country/);
});
