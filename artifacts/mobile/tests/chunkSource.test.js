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

// Exercise the adapter with a provider that can lose random access after probing.
const { runInNewContext } = require("node:vm");
const ts = require("typescript");
const compiled = ts.transpileModule(read("lib/chunkSource.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

async function fixture(failure, blobSize = 5133) {
  const bytes = Buffer.from(Array.from({ length: 5133 }, (_, i) => i % 251));
  const counts = { blobs: 0, positions: [] };
  const modules = {
    "expo-file-system/legacy": {
      EncodingType: { Base64: "base64" },
      getInfoAsync: async () => ({ exists: true, size: bytes.length }),
      async readAsStringAsync(_uri, { position, length }) {
        counts.positions.push(position);
        if (position === 2048 && failure === "throw") throw new Error("seek failed");
        if (position === 2048 && failure === "short") length -= 1;
        return bytes.subarray(position, position + length).toString("base64");
      },
    },
    "./blobToArrayBuffer": {
      async readLocalUriAsBlob() {
        counts.blobs++;
        return new Blob([bytes.subarray(0, blobSize)], { type: "video/mp4" });
      },
      blobToArrayBuffer: blob => blob.arrayBuffer(),
    },
  };
  const exports = {};
  runInNewContext(compiled, { exports, atob, require: name => modules[name] });
  const source = await exports.openChunkSource("content://gallery/video/123");
  return { bytes, counts, source };
}

for (const mode of ["normal", "throw", "short"]) {
  it("reads the exact bytes through the last partial chunk with provider mode " + mode, async () => {
    const { source, bytes, counts } = await fixture(mode);
    const parts = [];
    for (let pos = 0; pos < source.size; pos += 2048) {
      parts.push(Buffer.from(await source.read(pos, 2048)));
    }
    assert.deepEqual(Buffer.concat(parts), bytes);
    assert.equal(counts.blobs, mode === "normal" ? 0 : 1);
    assert.deepEqual(counts.positions, mode === "normal" ? [0, 0, 2048, 4096] : [0, 0, 2048]);
  });
}

it("rejects a fallback file with a different size before sending more bytes", async () => {
  const { source } = await fixture("throw", 5132);
  await source.read(0, 2048);
  await assert.rejects(source.read(2048, 2048), /size changed/i);
});
