import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isValidProductVideoUrl,
  resolveListingProductVideoUrl,
  resolveValidProductVideoUrl,
  toPlayableProductVideoUrl,
} from "./boostedDealVideo";

describe("isValidProductVideoUrl", () => {
  it("accepts http(s) and storage paths", () => {
    assert.equal(isValidProductVideoUrl("https://cdn.example/v.mp4"), true);
    assert.equal(isValidProductVideoUrl("http://cdn.example/v.mp4"), true);
    assert.equal(isValidProductVideoUrl("/api/storage/video-stream?key=a"), true);
    assert.equal(isValidProductVideoUrl("/api/storage/objects/x"), true);
    assert.equal(isValidProductVideoUrl("/objects/foo"), true);
  });

  it("rejects empty / non-url values", () => {
    assert.equal(isValidProductVideoUrl(null), false);
    assert.equal(isValidProductVideoUrl(undefined), false);
    assert.equal(isValidProductVideoUrl(""), false);
    assert.equal(isValidProductVideoUrl("   "), false);
    assert.equal(isValidProductVideoUrl("not-a-url"), false);
  });
});

describe("resolveValidProductVideoUrl", () => {
  it("prefers boostVideoUrl over listingVideoUrl", () => {
    assert.equal(
      resolveValidProductVideoUrl({
        boostVideoUrl: "https://cdn.example/boost.mp4",
        listingVideoUrl: "https://cdn.example/listing.mp4",
      }),
      "https://cdn.example/boost.mp4",
    );
  });

  it("falls back to listingVideoUrl", () => {
    assert.equal(
      resolveValidProductVideoUrl({
        boostVideoUrl: null,
        listingVideoUrl: "/api/storage/objects/v.mp4",
      }),
      "/api/storage/objects/v.mp4",
    );
  });

  it("returns null when neither is valid", () => {
    assert.equal(resolveValidProductVideoUrl({ boostVideoUrl: "bad", listingVideoUrl: "" }), null);
  });
});

describe("resolveListingProductVideoUrl", () => {
  it("uses listing video only (not boost promo)", () => {
    assert.equal(
      resolveListingProductVideoUrl({
        listingVideoUrl: "/api/storage/wasabi-image?key=uploads/videos/a.mp4",
      }),
      "/api/storage/wasabi-image?key=uploads/videos/a.mp4",
    );
  });
});

describe("toPlayableProductVideoUrl", () => {
  it("rewrites wasabi-image video keys to video-stream", () => {
    assert.equal(
      toPlayableProductVideoUrl("/api/storage/wasabi-image?key=uploads/videos/demo.mp4"),
      "/api/storage/video-stream?key=uploads%2Fvideos%2Fdemo.mp4",
    );
  });

  it("leaves already-streamable URLs alone", () => {
    assert.equal(
      toPlayableProductVideoUrl("/api/storage/video-stream?key=a"),
      "/api/storage/video-stream?key=a",
    );
  });
});
