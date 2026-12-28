const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");

test("provider profile screen matches reference structure (tabs, cover, message CTA)", () => {
  const src = fs.readFileSync(path.join(root, "app/services/provider/[id].tsx"), "utf8");
  assert.match(src, /provider-profile-screen/);
  assert.match(src, /provider-tab-\$\{item\.key\}/);
  assert.match(src, /"services"/);
  assert.match(src, /"about"/);
  assert.match(src, /"reviews"/);
  assert.match(src, /"portfolio"/);
  assert.match(src, /provider-message-cta|provider-edit-cta/);
  assert.match(src, /provider-create-service/);
  assert.match(src, /#00583B/);
  assert.match(src, /coverPhotoUrl/);
  assert.match(src, /await startDigitalServicesConversation\(/);
  assert.ok(src.includes("/chat/${convo.id}"));
  assert.doesNotMatch(src, /Chelot goat|NovaCode/);
});

test("gig detail seller row opens provider profile", () => {
  const detail = fs.readFileSync(path.join(root, "app/services/digital/[id].tsx"), "utf8");
  assert.match(detail, /digital-seller-profile-link/);
  assert.match(detail, /\/services\/provider\//);
});

test("digital API client exposes provider profile helpers", () => {
  const api = fs.readFileSync(path.join(root, "lib/digitalServicesApi.ts"), "utf8");
  assert.match(api, /fetchDigitalProviderProfile/);
  assert.match(api, /upsertDigitalProviderProfile/);
  assert.match(api, /fetchDigitalProviderReviews/);
  assert.match(api, /fetchDigitalProviderPortfolio/);
  assert.match(api, /coverPhotoUrl/);
  assert.match(api, /professionalCategory/);
});

test("provider portfolio management screen exists", () => {
  const src = fs.readFileSync(path.join(root, "app/services/provider/portfolio.tsx"), "utf8");
  assert.match(src, /provider-portfolio-screen/);
  assert.match(src, /createDigitalPortfolioProject/);
  assert.match(src, /deleteDigitalPortfolioProject/);
});

test("owner cover camera uses a single cover-only request via native picker", () => {
  const src = fs.readFileSync(path.join(root, "app/services/provider/[id].tsx"), "utf8");
  assert.match(src, /provider-cover-edit/);
  assert.match(src, /presentPhotoSourceMenu/);
  assert.match(src, /uploadPickedPhoto/);
  assert.match(src, /updateDigitalProviderCover\(uploaded\.url, \{ token \}\)/);
  assert.match(src, /coverUploadLock\.current = true/);
  assert.match(src, /coverUploadLock\.current = false/);
  assert.doesNotMatch(src, /upsertDigitalProviderProfile/);
  const edit = fs.readFileSync(path.join(root, "app/services/provider/edit.tsx"), "utf8");
  assert.match(edit, /aspect=\{\[16,\s*9\]\}/);
});
