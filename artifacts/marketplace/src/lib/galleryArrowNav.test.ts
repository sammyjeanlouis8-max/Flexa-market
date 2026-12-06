import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const listingDetail = readFileSync(join(root, "pages/ListingDetail.tsx"), "utf8");

describe("web PDP gallery arrow navigation", () => {
  it("exposes prev/next controls with edge disable and high z-index", () => {
    assert.match(listingDetail, /data-testid="button-img-prev"/);
    assert.match(listingDetail, /data-testid="button-img-next"/);
    assert.match(listingDetail, /stepGallery\(-1\)/);
    assert.match(listingDetail, /stepGallery\(1\)/);
    assert.match(listingDetail, /disabled=\{!canGoPrev\}/);
    assert.match(listingDetail, /disabled=\{!canGoNext\}/);
    assert.match(listingDetail, /z-30/);
    assert.match(listingDetail, /data-testid="gallery-counter"/);
    assert.match(listingDetail, /thumbRailRef/);
    // No wrap-around modulo for gallery stepping
    assert.doesNotMatch(
      listingDetail,
      /stepGallery[\s\S]{0,80}% totalMedia/,
    );
    assert.doesNotMatch(
      listingDetail,
      /setImgIndex\(i => \(i \+ 1\) % totalMedia\)/,
    );
  });
});
