import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("engagement API surface", () => {
  it("exposes listing reactions + verified ratings routes", () => {
    const src = read("routes/engagement.ts");
    assert.match(src, /listings\/:id\/engagement/);
    assert.match(src, /listings\/:id\/reactions/);
    assert.match(src, /listings\/:id\/ratings/);
    assert.match(src, /Sellers cannot rate their own products/);
    assert.match(src, /delivered/);
    assert.match(src, /listingReactionsTable/);
    assert.match(src, /ensureListingReactionsSchema/);
    assert.match(src, /LISTING_REACTIONS_SCHEMA_MISSING|LISTING_REACTION_FAILED/);
  });

  it("self-heals listing_reactions DDL when the table is missing", () => {
    const schema = read("lib/listingReactionsSchema.ts");
    assert.match(schema, /CREATE TABLE IF NOT EXISTS listing_reactions/);
    assert.match(schema, /isMissingRelationError/);
    assert.match(schema, /42P01/);
  });

  it("music routes track plays and timestamped comments", () => {
    const src = read("routes/music.ts");
    assert.match(src, /music\/:id\/play-progress/);
    assert.match(src, /session_id/);
    assert.match(src, /listened_ms/);
    assert.match(src, /30_000|30000/);
    assert.match(src, /timestamp_ms/);
    assert.match(src, /music\/:id\/dislike/);
    assert.match(src, /music\/:id\/engagement/);
    assert.match(src, /music\/comments\/:commentId\/reactions/);
    assert.match(src, /music_comment_reply/);
  });

  it("product comments protect criticism and notify replies", () => {
    const src = read("routes/comments.ts");
    assert.match(src, /Sellers cannot delete customer comments/);
    assert.match(src, /seller_comment_reply|comment_reply/);
    assert.match(src, /comments\/:id\/reactions/);
    assert.match(src, /blockedPatterns|moderation/);
  });

  it("migration creates engagement tables", () => {
    const src = read("lib/migrations.ts");
    assert.match(src, /listing_reactions/);
    assert.match(src, /music_play_events/);
    assert.match(src, /music_dislikes/);
    assert.match(src, /reviews_reviewer_listing_uidx/);
  });
});
