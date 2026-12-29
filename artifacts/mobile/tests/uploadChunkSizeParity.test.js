/**
 * Video upload contract: every client must use the server's chunk size.
 * The server (routes/storage.ts) rejects chunk-init when
 * totalChunks !== ceil(totalBytes / CHUNK_SIZE_BYTES) and requires every
 * chunk PUT except the last to be exactly CHUNK_SIZE_BYTES. A client with a
 * different size fails every video above that size (e.g. 5 MB vs 8 MB).
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const mobile = path.join(__dirname, "..");
const artifacts = path.join(mobile, "..");
const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("video upload chunk size contract (8 MiB)", () => {
  it("server chunk size is 8 MiB", () => {
    const src = read(artifacts, "api-server/src/routes/storage.ts");
    assert.match(src, /const CHUNK_SIZE_BYTES = 8 \* 1024 \* 1024;/);
  });

  it("Expo Boost video screen uses the server chunk size", () => {
    const src = read(mobile, "app/boost-video.tsx");
    assert.match(src, /const chunkSize = 8 \* 1024 \* 1024;/);
  });

  it("Expo listing video uploader uses the server chunk size", () => {
    const src = read(mobile, "lib/uploadListingProductVideo.ts");
    assert.match(src, /const CHUNK_SIZE = 8 \* 1024 \* 1024;/);
  });

  it("web upload queue uses the server chunk size", () => {
    const src = read(artifacts, "marketplace/src/lib/videoUploadQueue.ts");
    assert.match(src, /const CHUNK_BYTES = 8 \* 1024 \* 1024;/);
  });

  it("mobile Boost and listing clients transmit optional advisory duration", () => {
    const boost = read(mobile, "app/boost-video.tsx");
    const listing = read(mobile, "lib/uploadListingProductVideo.ts");
    const sell = read(mobile, "app/(tabs)/sell.tsx");
    const editor = read(mobile, "components/seller/ListingEditor.tsx");
    assert.match(boost, /pickedVideoDuration\.uri === videoUri/);
    assert.match(boost, /durationSeconds: pickedVideoDuration\.seconds/);
    assert.match(listing, /Number\.isFinite\(opts\.durationSeconds\)/);
    assert.match(sell, /durationSeconds: durationSec/);
    assert.match(editor, /durationSeconds,/);
  });

  it("iOS background uploader uses the server chunk size", () => {
    const src = read(artifacts, "ios-native/Sources/BackgroundUploadManager.swift");
    assert.match(src, /chunkSize = 8_388_608/);
  });

  it("Android background uploader uses the server chunk size", () => {
    const src = read(
      mobile,
      "modules/flexa-background-upload/android/src/main/java/expo/modules/flexabackgroundupload/UploadStore.kt",
    );
    assert.match(src, /UPLOAD_CHUNK_BYTES = 8_388_608L/);
  });
});
