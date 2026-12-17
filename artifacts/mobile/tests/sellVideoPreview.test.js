/**
 * Sell product video preview must use absolute playable + poster URLs.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const mobile = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(mobile, rel), "utf8");

describe("Sell product video preview", () => {
  it("Sell uses toPlayableVideoUrl / toVideoPosterUrl for preview", () => {
    const src = read("app/(tabs)/sell.tsx");
    assert.match(src, /toPlayableVideoUrl/);
    assert.match(src, /toVideoPosterUrl/);
    assert.match(src, /playableVideoUri/);
    assert.match(src, /posterSource=\{videoPosterUri/);
    assert.doesNotMatch(src, /source=\{\{\s*uri:\s*videoRemoteUrl\s*\}\}/);
  });

  it("mediaUrl helpers rewrite wasabi-image videos to video-stream + poster", () => {
    const src = read("lib/mediaUrl.ts");
    assert.match(src, /export function toPlayableVideoUrl/);
    assert.match(src, /export function toVideoPosterUrl/);
    assert.match(src, /video-stream\?key=/);
    assert.match(src, /video-poster\?key=/);
    assert.match(src, /wasabi-image/);
    assert.match(src, /videos/);
  });
});
