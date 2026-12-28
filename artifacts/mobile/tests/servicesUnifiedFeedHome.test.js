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
  assert.match(card, /aspectRatio:\s*16\s*\/\s*10/);
  assert.doesNotMatch(card, /servicesCategoryImage|DigitalExplore|photoSlug/);
});

test("hub defaults to digital marketplace feed with Tous chip and no create CTA", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  assert.match(hub, /useState<Mode>\("digital"\)/);
  assert.match(hub, /selectedCategory/);
  assert.match(hub, /services-chip-all/);
  assert.match(hub, /services-bottom-nav|ServicesBottomNav|showBottomNav/);
  assert.doesNotMatch(hub, /services-sell-service/);
  assert.doesNotMatch(hub, /services-open-my-gigs/);
  assert.doesNotMatch(hub, /T\.accent|#F97316|orange/);
});

test("digital feed cards pass seller avatar and open provider profile", () => {
  const hub = fs.readFileSync(path.join(root, "app/services/index.tsx"), "utf8");
  assert.match(hub, /kind === "digital"/);
  assert.match(hub, /DigitalServicesHomeContent/);
  const feed = fs.readFileSync(path.join(root, "components/services/DigitalServicesHomeContent.tsx"), "utf8");
  assert.match(feed, /providerAvatarUrl=\{g\.sellerAvatar\}/);
  assert.match(feed, /\/services\/provider\/\$\{g.sellerId\}/);
  assert.match(feed, /onProvider=/);
});

test("owner profile alone hosts compact create button", () => {
  const profile = fs.readFileSync(path.join(root, "app/services/provider/[id].tsx"), "utf8");
  assert.match(profile, /provider-create-service/);
  assert.match(profile, /canCreateService/);
  assert.match(profile, /Mes services|services_myServicesHeading/);
  assert.match(profile, /digital\/sell/);
});

test("services bottom nav has five destinations", () => {
  const nav = fs.readFileSync(
    path.join(root, "components/services/ServicesBottomNav.tsx"),
    "utf8",
  );
  assert.match(nav, /services-nav-\$\{item\.key\}/);
  assert.match(nav, /key: "home"/);
  assert.match(nav, /key: "bookings"/);
  assert.match(nav, /key: "myservices"/);
  assert.match(nav, /key: "safety"/);
  assert.match(nav, /key: "profile"/);
});
