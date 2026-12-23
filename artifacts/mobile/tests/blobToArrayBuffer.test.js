/**
 * RN-safe Blob → ArrayBuffer helper used by listing / Boost video chunk uploads.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const mobile = path.join(__dirname, "..");

describe("blobToArrayBuffer", () => {
  it("upload helpers import RN-safe blob reader (not raw chunk.arrayBuffer)", () => {
    const listing = fs.readFileSync(
      path.join(mobile, "lib/uploadListingProductVideo.ts"),
      "utf8",
    );
    const boost = fs.readFileSync(path.join(mobile, "app/boost-video.tsx"), "utf8");
    const helper = fs.readFileSync(path.join(mobile, "lib/blobToArrayBuffer.ts"), "utf8");
    const source = fs.readFileSync(path.join(mobile, "lib/chunkSource.ts"), "utf8");
    assert.match(listing, /await openChunkSource\(/);
    assert.match(source, /await readLocalUriAsBlob\(/);
    assert.doesNotMatch(listing, /chunk\.arrayBuffer\(\)/);
    assert.match(boost, /await openChunkSource\(/);
    assert.match(source, /await blobToArrayBuffer\(blob\.slice/);
    assert.doesNotMatch(boost, /chunk\.arrayBuffer\(\)/);
    assert.match(helper, /FileReader/);
    assert.match(helper, /readAsArrayBuffer/);
  });

  it("uses FileReader when Blob.arrayBuffer is missing", async () => {
    const expected = new Uint8Array([1, 2, 3, 4, 5]).buffer;
    class FakeFileReader {
      result = null;
      error = null;
      onloadend = null;
      onerror = null;
      readAsArrayBuffer(_blob) {
        queueMicrotask(() => {
          this.result = expected;
          if (typeof this.onloadend === "function") this.onloadend();
        });
      }
    }
    globalThis.FileReader = FakeFileReader;

    const { blobToArrayBuffer } = await import("../lib/blobToArrayBuffer.ts");
    // Hermes-style blob: no arrayBuffer method.
    const hermesBlob = { size: 5, type: "video/mp4" };
    const buf = await blobToArrayBuffer(hermesBlob);
    assert.equal(buf.byteLength, 5);
    assert.deepEqual([...new Uint8Array(buf)], [1, 2, 3, 4, 5]);
  });
});
