import { describe, expect, it } from "vitest";
import { isIsolatedQaEmail } from "../lib/ai-guardian";

describe("isIsolatedQaEmail", () => {
  it("matches Flexa ISO QA plus-addressing emails", () => {
    expect(isIsolatedQaEmail("jeanlouis.samy+qa.buyer.9bb2@gmail.com")).toBe(true);
    expect(isIsolatedQaEmail("Owner+QA.Seller.Test@Example.com")).toBe(true);
  });

  it("never matches production customer emails", () => {
    expect(isIsolatedQaEmail("customer@gmail.com")).toBe(false);
    expect(isIsolatedQaEmail("qa.buyer@gmail.com")).toBe(false);
    expect(isIsolatedQaEmail("user+newsletter@flexamarket.com")).toBe(false);
    expect(isIsolatedQaEmail(null)).toBe(false);
    expect(isIsolatedQaEmail("")).toBe(false);
  });
});
