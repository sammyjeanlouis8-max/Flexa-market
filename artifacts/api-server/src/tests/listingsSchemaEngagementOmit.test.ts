/**
 * Catalog safety: Drizzle listings schema must not SELECT social aggregate
 * columns until production migrations are proven. Missing columns + full-table
 * select caused GET /listings 500 on 2026-12-05.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const apiRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(apiRoot, "../../..");
const listingsSchema = readFileSync(join(repoRoot, "lib/db/src/schema/listings.ts"), "utf8");
const engagement = readFileSync(join(apiRoot, "routes/engagement.ts"), "utf8");

describe("listings schema omits engagement aggregates from Drizzle map", () => {
  it("does not declare like_count/dislike_count/comment_count/rating_* on listingsTable", () => {
    assert.doesNotMatch(listingsSchema, /likeCount:\s*integer\("like_count"\)/);
    assert.doesNotMatch(listingsSchema, /dislikeCount:\s*integer\("dislike_count"\)/);
    assert.doesNotMatch(listingsSchema, /commentCount:\s*integer\("comment_count"\)/);
    assert.doesNotMatch(listingsSchema, /ratingAvg:\s*real\("rating_avg"\)/);
    assert.doesNotMatch(listingsSchema, /ratingCount:\s*integer\("rating_count"\)/);
    assert.match(listingsSchema, /do NOT map those columns on this Drizzle table/i);
  });

  it("engagement routes use raw SQL for aggregate columns", () => {
    assert.match(engagement, /readListingEngagementAggregates/);
    assert.match(engagement, /UPDATE listings\s+SET like_count/);
    assert.match(engagement, /coalesce\(like_count/);
    assert.doesNotMatch(engagement, /listingsTable\.likeCount/);
  });
});
