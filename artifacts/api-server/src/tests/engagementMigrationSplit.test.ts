/**
 * Guards against the production outage where one multi-statement engagement
 * migration rolled back listings.like_count when a later unique index failed,
 * while Drizzle still selected those columns → GET /listings 500.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrations = readFileSync(join(root, "lib/migrations.ts"), "utf8");

describe("social engagement migration isolation", () => {
  it("adds listings aggregate columns in a dedicated try block", () => {
    assert.match(migrations, /listings social aggregate columns/);
    const listingsBlock = migrations.indexOf("Migration: listings social aggregate columns");
    const uniqueIdx = migrations.indexOf("reviews_reviewer_listing_uidx");
    assert.ok(listingsBlock > 0, "listings aggregate log present");
    assert.ok(uniqueIdx > listingsBlock, "unique index must come after listings columns");
    const likeCol = migrations.indexOf("ADD COLUMN IF NOT EXISTS like_count");
    assert.ok(likeCol > 0 && likeCol < uniqueIdx);
  });

  it("dedupes reviews before creating unique index", () => {
    assert.match(migrations, /DELETE FROM reviews a/);
    assert.match(migrations, /reviews_reviewer_listing_uidx/);
  });

  it("keeps music + reaction table migrations in separate try scopes", () => {
    assert.match(migrations, /Migration: listing_reactions table/);
    assert.match(migrations, /Migration: comment_reactions table/);
    assert.match(migrations, /music engagement tables \+ aggregates/);
  });

  it("isolates listing_reactions CREATE from comment_reactions", () => {
    const listingLog = migrations.indexOf("Migration: listing_reactions table");
    const commentLog = migrations.indexOf("Migration: comment_reactions table");
    assert.ok(listingLog > 0, "listing_reactions log present");
    assert.ok(commentLog > listingLog, "comment_reactions must be a later try block");
    // Both CREATE TABLE statements must appear, and not share one client.query blob.
    const listingCreate = migrations.indexOf("CREATE TABLE IF NOT EXISTS listing_reactions");
    const commentCreate = migrations.indexOf("CREATE TABLE IF NOT EXISTS comment_reactions");
    assert.ok(listingCreate > 0 && commentCreate > listingCreate);
    const between = migrations.slice(listingCreate, commentCreate);
    assert.match(between, /Migration: listing_reactions failed/);
  });
});
