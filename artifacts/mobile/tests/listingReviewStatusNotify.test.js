/**
 * My Listings review chip + Message System notify wiring (source checks).
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const mobile = path.join(__dirname, "..");
const api = path.join(__dirname, "../../api-server");
const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("listing review status + Message System", () => {
  it("My Listings shows localized Under review chip", () => {
    const src = read(mobile, "app/my-listings.tsx");
    assert.match(src, /listings_statusUnderReview/);
    assert.match(src, /moderationStatus === "pending"/);
    assert.match(src, /useLanguage/);
  });

  it("i18n extras cover under-review labels en/fr/ht/es", () => {
    for (const loc of ["extraEn", "extraFr", "extraHt", "extraEs"]) {
      const src = read(mobile, `locales/${loc}.ts`);
      assert.match(src, /listings_statusUnderReview:/);
    }
  });

  it("API posts Message System notify on create moderation paths", () => {
    const src = read(api, "src/routes/listings.ts");
    assert.match(src, /notifySellerListingModeration/);
  });
});
