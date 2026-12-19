import { test } from "node:test";
import assert from "node:assert/strict";
import { visibleListingIds, moderationSummary } from "../lib/adminModeration.ts";

test("a filtered page submits only unique visible listing IDs", () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, listingId: i + 101 }));
  const visible = rows.slice(25).filter(row => row.id <= 28);
  assert.deepEqual(visibleListingIds(visible), [126, 127, 128]);
  assert.deepEqual(visibleListingIds([]), []);
  assert.deepEqual(visibleListingIds([{ id: 5 }, { listingId: "5" }, { id: -1 }, {}]), [5]);
});

test("partial and missing results never announce completion", () => {
  const results = [{ id: 126, ok: true }, { id: 127, ok: false }];
  const summary = moderationSummary({ total: 2, ok: 1, results }, 2);
  assert.equal(summary.title, "Review incomplete");
  assert.match(summary.message, /#127/);
  assert.equal(moderationSummary(null, 2).title, "Result unavailable");
  assert.equal(moderationSummary({ total: 2, ok: 2, results }, 2).title, "Result unavailable");
  assert.equal(moderationSummary({ total: 1, ok: 1, results: results.slice(0, 1) }, 1).title, "Review complete");
});
