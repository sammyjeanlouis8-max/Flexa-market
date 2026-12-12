const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

test("services hub digital marketplace excludes My gigs ids (no duplicate cards)", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../app/services/index.tsx"),
    "utf8",
  );
  assert.match(src, /mineIds/);
  assert.match(src, /!mineIds\.has\(item\.id\)/);
});
