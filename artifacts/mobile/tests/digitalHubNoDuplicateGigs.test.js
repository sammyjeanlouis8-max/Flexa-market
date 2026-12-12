const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

test("services hub digital feed dedupes listings when appending pages", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../app/services/index.tsx"),
    "utf8",
  );
  assert.match(src, /seen\.has\(`d-\$\{m\.data\.id\}`\)/);
  assert.match(src, /fetchDigitalListingsPage/);
  assert.doesNotMatch(src, /myDigitalListings\.slice/);
});
