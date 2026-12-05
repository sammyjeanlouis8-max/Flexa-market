import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isIsolatedQaEmail } from "../lib/isoQa.ts";

describe("isIsolatedQaEmail", () => {
  it("matches Flexa ISO QA plus-addressing emails", () => {
    assert.equal(isIsolatedQaEmail("jeanlouis.samy+qa.buyer.9bb2@gmail.com"), true);
    assert.equal(isIsolatedQaEmail("Owner+QA.Seller.Test@Example.com"), true);
  });

  it("never matches production customer emails", () => {
    assert.equal(isIsolatedQaEmail("customer@gmail.com"), false);
    assert.equal(isIsolatedQaEmail("qa.buyer@gmail.com"), false);
    assert.equal(isIsolatedQaEmail("user+newsletter@flexamarket.com"), false);
    assert.equal(isIsolatedQaEmail(null), false);
    assert.equal(isIsolatedQaEmail(""), false);
  });
});
