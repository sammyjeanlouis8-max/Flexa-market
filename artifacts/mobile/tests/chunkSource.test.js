const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (p) => fs.readFileSync(path.resolve(__dirname, "..", p), "utf8");

describe("video upload streams chunks instead of loading the whole file", () => {
  const src = read("lib/chunkSource.ts");
  it("reads positional ranges via expo-file-system and keeps a Blob fallback", () => {
    assert.match(src, /readAsStringAsync\(uri, \{[^}]*position: start[^}]*length: len/s);
    assert.match(src, /readLocalUriAsBlob\(uri\)/);
  });
  for (const f of ["app/boost-video.tsx", "lib/uploadListingProductVideo.ts"]) {
    it(`${f} uses openChunkSource and no whole-file Blob`, () => {
      const s = read(f);
      assert.match(s, /openChunkSource\(/);
      assert.match(s, /source\.read\(start, /);
      assert.doesNotMatch(s, /readLocalUriAsBlob/);
      assert.doesNotMatch(s, /blob\.slice/);
    });
  }
});
