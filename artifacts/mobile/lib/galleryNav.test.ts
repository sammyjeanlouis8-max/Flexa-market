import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canStepGallery,
  clampGalleryIndex,
  stepGalleryIndex,
  thumbScrollOffset,
} from "./galleryNav.ts";

describe("galleryNav", () => {
  it("clamps index into range and handles empty galleries", () => {
    assert.equal(clampGalleryIndex(0, 4), 0);
    assert.equal(clampGalleryIndex(3, 4), 3);
    assert.equal(clampGalleryIndex(-2, 4), 0);
    assert.equal(clampGalleryIndex(99, 4), 3);
    assert.equal(clampGalleryIndex(2, 0), 0);
    assert.equal(clampGalleryIndex(Number.NaN, 4), 0);
  });

  it("steps without wrapping at edges", () => {
    assert.equal(stepGalleryIndex(0, -1, 4), 0);
    assert.equal(stepGalleryIndex(0, 1, 4), 1);
    assert.equal(stepGalleryIndex(3, 1, 4), 3);
    assert.equal(stepGalleryIndex(2, 1, 4), 3);
    assert.equal(stepGalleryIndex(1, -1, 1), 0);
  });

  it("reports whether a step is allowed", () => {
    assert.equal(canStepGallery(0, -1, 4), false);
    assert.equal(canStepGallery(0, 1, 4), true);
    assert.equal(canStepGallery(3, 1, 4), false);
    assert.equal(canStepGallery(0, 1, 1), false);
  });

  it("keeps active thumb roughly centered", () => {
    assert.equal(thumbScrollOffset(0, 64, 320), 0);
    assert.equal(thumbScrollOffset(5, 64, 320), 5 * 64 - 160 + 32);
  });
});
