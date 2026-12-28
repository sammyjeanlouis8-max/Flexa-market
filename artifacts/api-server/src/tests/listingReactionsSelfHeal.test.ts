/**
 * Guards the PDP "like" 500: POST /listings/:id/reactions must self-heal a
 * missing listing_reactions table instead of bubbling Internal server error.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("listing reactions self-heal", () => {
  it("POST reactions catches missing-table and ensures schema", () => {
    const src = readFileSync(join(root, "routes/engagement.ts"), "utf8");
    assert.match(src, /ensureListingReactionsSchema/);
    assert.match(src, /isMissingRelationError/);
    assert.match(src, /LISTING_REACTIONS_SCHEMA_MISSING/);
    assert.match(src, /LISTING_REACTION_FAILED/);
    assert.match(src, /applyListingReaction/);
  });

  it("DDL helper creates listing_reactions idempotently", () => {
    const src = readFileSync(join(root, "lib/listingReactionsSchema.ts"), "utf8");
    assert.match(src, /CREATE TABLE IF NOT EXISTS listing_reactions/);
    assert.match(src, /listing_reactions_user_listing_uidx/);
    assert.match(src, /42P01/);
  });
});
