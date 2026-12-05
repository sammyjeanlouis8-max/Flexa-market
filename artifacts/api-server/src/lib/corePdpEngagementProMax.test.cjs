"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("comments schema has edit metadata columns", () => {
  const schema = read("../../lib/db/src/schema/comments.ts");
  assert.match(schema, /isEdited/);
  assert.match(schema, /editedAt/);
  assert.match(schema, /updatedAt/);
});

test("migration adds comments edit metadata safely", () => {
  const mig = read("src/lib/migrations.ts");
  assert.match(mig, /comments edit metadata/);
  assert.match(mig, /ADD COLUMN IF NOT EXISTS is_edited/);
  assert.match(mig, /ADD COLUMN IF NOT EXISTS edited_at/);
});

test("comments API returns paging + isLiked dual fields + verified buyer", () => {
  const src = read("src/routes/comments.ts");
  assert.match(src, /hasMore/);
  assert.match(src, /isLikedByMe/);
  assert.match(src, /isLiked:/);
  assert.match(src, /isVerifiedBuyer/);
  assert.match(src, /isEdited/);
  assert.match(src, /verifiedBuyerIdsForListing/);
  assert.doesNotMatch(src, /Buy Now|addToCart/);
});

test("listing reactions remain mutually exclusive", () => {
  const eng = read("src/routes/engagement.ts");
  assert.match(eng, /listings\/:id\/reactions/);
  assert.match(eng, /reaction !== "like" && reaction !== "dislike"/);
  assert.match(eng, /UNIQUE|listingReactionsTable/);
});
