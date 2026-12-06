/**
 * Ensure Music locale packs stay in key parity (EN is source of truth).
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "locales");

function keysFrom(file) {
  const src = fs.readFileSync(path.join(root, file), "utf8");
  const keys = [];
  const re = /^\s{2}([A-Za-z0-9_]+):\s/gm;
  let m;
  while ((m = re.exec(src))) keys.push(m[1]);
  return keys;
}

const en = keysFrom("musicEn.ts");
assert.ok(en.length > 80, `expected rich EN music pack, got ${en.length}`);

for (const pack of ["musicHt.ts", "musicFr.ts", "musicEs.ts"]) {
  const keys = keysFrom(pack);
  const missing = en.filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !en.includes(k));
  assert.deepStrictEqual(missing, [], `${pack} missing keys: ${missing.join(", ")}`);
  assert.deepStrictEqual(extra, [], `${pack} extra keys: ${extra.join(", ")}`);
}

assert.ok(en.includes("music_backNested"));
assert.ok(en.includes("music_purchaseUnavailable"));
assert.ok(en.includes("music_reportTrack"));
assert.ok(en.includes("music_librarySaved"));

console.log("musicLocaleParity.test.js PASS");
