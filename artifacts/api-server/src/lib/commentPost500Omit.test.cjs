"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("root cause guard: Drizzle comments schema must not map is_edited", () => {
  const schema = fs.readFileSync(
    path.join(root, "../../lib/db/src/schema/comments.ts"),
    "utf8",
  );
  // Allow documenting the omit in comments; forbid actual column mappings.
  assert.doesNotMatch(schema, /isEdited\s*:/);
  assert.doesNotMatch(schema, /editedAt\s*:/);
  assert.doesNotMatch(schema, /updatedAt\s*:/);
  assert.doesNotMatch(schema, /boolean\(\s*["']is_edited["']\s*\)/);
  assert.doesNotMatch(schema, /timestamp\(\s*["']edited_at["']/);
  assert.doesNotMatch(schema, /timestamp\(\s*["']updated_at["']/);
});

test("POST insert returns only base comment columns", () => {
  const src = read("src/routes/comments.ts");
  // Full .returning() without projection reintroduces the 500 when edit cols missing.
  assert.doesNotMatch(src, /\.returning\(\s*\)/);
  assert.match(src, /returning\(\{[\s\S]*createdAt:\s*commentsTable\.createdAt/);
});

test("migration still adds edit columns safely", () => {
  const mig = read("src/lib/migrations.ts");
  assert.match(mig, /ADD COLUMN IF NOT EXISTS is_edited/);
});
