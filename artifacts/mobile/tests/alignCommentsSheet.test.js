"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("listing comments sheet centers empty state and aligns composer", () => {
  const sheet = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(sheet, /listEmpty/);
  assert.match(sheet, /emptyWrap/);
  assert.match(sheet, /justifyContent:\s*[\"']center[\"']/);
  assert.match(sheet, /composerListing/);
  assert.match(sheet, /alignItems:\s*[\"']center[\"']/);
  assert.match(sheet, /#F97316/);
  assert.match(sheet, /name=\"send\"/);
});

test("promo variant keeps green send; listing uses orange icon send", () => {
  const sheet = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(sheet, /colors\.flexaGreen/);
  assert.match(sheet, /sendIcon/);
  assert.match(sheet, /listing \? styles\.sendIcon : styles\.send/);
});

test("promo FlatList does not use flex:1 (avoids collapsed sheet)", () => {
  const sheet = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(sheet, /style=\{listing \? styles\.listFlex : undefined\}/);
  assert.match(sheet, /listEmptyPromo/);
});
