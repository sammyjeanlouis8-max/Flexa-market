"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("comments Drizzle schema omits edit metadata (prevents POST 500 pre-migration)", () => {
  const schema = read("../../lib/db/src/schema/comments.ts");
  // Same class of fix as listings like_count omit (#432).
  assert.doesNotMatch(schema, /isEdited|editedAt|updatedAt/);
  assert.match(schema, /intentionally NOT mapped|NOT mapped/i);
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
  assert.match(src, /loadCommentEditMeta/);
  assert.match(src, /verifiedBuyerIdsForListing/);
  assert.match(src, /\.returning\(\{[\s\S]*id:\s*commentsTable\.id/);
  assert.doesNotMatch(src, /Buy Now|addToCart/);
});

test("POST comment does not Drizzle-select missing edit columns", () => {
  const src = read("src/routes/comments.ts");
  assert.doesNotMatch(src, /commentsTable\.isEdited|commentsTable\.editedAt|commentsTable\.updatedAt/);
  assert.match(src, /is_edited = TRUE/);
});

test("listing reactions remain mutually exclusive", () => {
  const eng = read("src/routes/engagement.ts");
  assert.match(eng, /listings\/:id\/reactions/);
  assert.match(eng, /reaction !== "like" && reaction !== "dislike"/);
  assert.match(eng, /UNIQUE|listingReactionsTable/);
});
