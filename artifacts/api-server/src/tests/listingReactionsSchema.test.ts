import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { isMissingRelationError } from "../lib/listingReactionsSchema";

describe("isMissingRelationError", () => {
  it("detects Postgres undefined_table code 42P01", () => {
    assert.equal(isMissingRelationError({ code: "42P01", message: "boom" }), true);
  });

  it("detects relation does not exist messages", () => {
    assert.equal(
      isMissingRelationError(new Error('relation "listing_reactions" does not exist')),
      true,
    );
  });

  it("ignores unrelated errors", () => {
    assert.equal(isMissingRelationError(new Error("unique violation")), false);
    assert.equal(isMissingRelationError(null), false);
  });
});
