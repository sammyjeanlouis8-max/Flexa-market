/**
 * Optional product video — Sell tab UI + caps + chunk helper (not Boost).
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const mobile = path.join(__dirname, "..");
const api = path.join(__dirname, "../../api-server");
const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("optional product video", () => {
  it("Sell tab exposes Product Video section below Photos", () => {
    const src = read(mobile, "app/(tabs)/sell.tsx");
    assert.match(src, /sell-product-video-section/);
    assert.match(src, /sell_productVideo/);
    assert.match(src, /sell-add-video/);
    assert.match(src, /sell-replace-video/);
    assert.match(src, /sell-remove-video/);
    assert.match(src, /uploadListingProductVideo/);
    assert.match(src, /pickOrRecordProductVideo/);
    assert.match(src, /listingVideoUrl/);
    // Photos still max 5 and video does not share that counter
    assert.match(src, /images\.length < 5/);
    assert.match(src, /selectionLimit: Math\.max\(1, 5 - images\.length\)/);
  });

  it("chunk helper uses purpose listing with 100MB / 120s caps", () => {
    const src = read(mobile, "lib/uploadListingProductVideo.ts");
    assert.match(src, /LISTING_VIDEO_MAX_BYTES = 100 \* 1024 \* 1024/);
    assert.match(src, /LISTING_VIDEO_MAX_SECONDS = 120/);
    assert.match(src, /purpose:\s*"listing"/);
    // Must not call Blob.arrayBuffer directly (missing on Hermes → "undefined is not a function").
    assert.match(src, /await openChunkSource\(/);
    assert.doesNotMatch(src, /chunk\.arrayBuffer\(\)/);
  });

  it("product video uses videos-only library with 9–120s window (crash-safe)", () => {
    const src = read(mobile, "lib/mediaPicker.ts");
    assert.match(src, /pickVideosFromLibrary/);
    assert.match(src, /pickOrRecordProductVideo/);
    assert.match(src, /PRODUCT_VIDEO_MIN_SECONDS = 9/);
    assert.match(src, /PRODUCT_VIDEO_MAX_SECONDS = 120/);
    // Videos-only avoids mixed images+videos picker crashes on some iOS builds.
    assert.match(src, /mediaTypes:\s*\["videos"\]/);
    assert.match(src, /requireVideo:\s*true/);
    assert.match(src, /ActionSheetIOS/);
    assert.doesNotMatch(src, /await import\(["']react-native["']\)/);
    const sell = read(mobile, "app/(tabs)/sell.tsx");
    assert.match(sell, /playableVideoUri \?/);
    assert.match(sell, /toPlayableVideoUrl/);
    assert.match(sell, /onError/);
    const upload = read(mobile, "lib/uploadListingProductVideo.ts");
    assert.match(upload, /LISTING_VIDEO_MIN_SECONDS = 9/);
  });

  it("server caps listing videos at 9–120s and 100MB", () => {
    const src = read(api, "src/routes/storage.ts");
    assert.match(src, /MAX_MARKETPLACE_VIDEO_SECONDS = 120/);
    assert.match(src, /MIN_LISTING_VIDEO_SECONDS = 9/);
    assert.match(src, /MAX_LISTING_VIDEO_BYTES = 100 \* 1024 \* 1024/);
    assert.match(src, /assertVideoDurationInRange/);
  });

  it("chunk-init enforces videoEnabled for listing purpose uploads", () => {
    const src = read(api, "src/routes/storage.ts");
    assert.match(src, /LISTING_VIDEO_PLAN_REQUIRED/);
    assert.match(src, /isListingPurpose/);
    assert.match(src, /entitlement\.videoEnabled/);
  });

  it("listings PUT enforces videoEnabled entitlement when attaching video", () => {
    const src = read(api, "src/routes/listings.ts");
    assert.match(src, /Listing video requires a plan that includes video/);
    assert.match(src, /editorEntitlement\.videoEnabled/);
  });

  it("PDP gallery keeps photos first then listing video (not Boost)", () => {
    const native = read(mobile, "components/listing/PremiumListingDetail.tsx");
    assert.match(native, /listing\.listingVideoUrl/);
    assert.doesNotMatch(native, /boostVideoUrl \|\| listing\.listingVideoUrl/);
    const web = read(path.join(__dirname, "../../marketplace"), "src/pages/ListingDetail.tsx");
    assert.match(web, /listingVideoUrl/);
    assert.match(web, /Paid Boost promo videos stay on the Boost feed/);
  });

  it("i18n extras cover en/fr/ht/es product video keys", () => {
    for (const loc of ["extraEn", "extraFr", "extraHt", "extraEs"]) {
      const src = read(mobile, `locales/${loc}.ts`);
      assert.match(src, /sell_productVideo:/);
      assert.match(src, /sell_addVideo:/);
      assert.match(src, /sell_uploadingVideo:/);
      assert.match(src, /sell_preparingVideo:/);
    }
  });

  it("Sell upload progress uses tx so raw keys never leak", () => {
    const src = read(mobile, "app/(tabs)/sell.tsx");
    assert.match(src, /tx\("sell_uploadingVideo"/);
    assert.match(src, /tx\("sell_preparingVideo"/);
    assert.doesNotMatch(src, /t\("sell_uploadingVideo"\)\s*\|\|/);
  });
});
