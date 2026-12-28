/**
 * Pour toi / For You must not strand the home grid on zero listings.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("home falls back to discovery when personalized feed is empty", () => {
  const src = read("app/(tabs)/index.tsx");
  assert.match(src, /feedProducts\.length > 0/);
  assert.match(src, /feedLoading/);
  // Old logic kept an empty personalized array whenever feedError was null.
  assert.doesNotMatch(
    src,
    /feedProducts\.length > 0 \|\| !feedError/,
  );
});
