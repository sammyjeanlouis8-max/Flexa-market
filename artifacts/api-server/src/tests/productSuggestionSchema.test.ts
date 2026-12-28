import { describe, expect, it } from "vitest";
import { AutoPartSuggestionSchema, ProductSuggestionSchema, VisualSearchSchema } from "../lib/aiProductSuggest";

describe("product suggestion schemas", () => {
  it("accepts valid product suggestion", () => {
    const parsed = ProductSuggestionSchema.safeParse({
      title: "Blue ceramic mug",
      description: "A simple mug",
      category: "home",
      keywords: ["mug", "ceramic"],
      confidence: "high",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects oversized title", () => {
    const parsed = ProductSuggestionSchema.safeParse({
      title: "x".repeat(250),
    });
    expect(parsed.success).toBe(false);
  });

  it("requires compatibilityInferredFromImageOnly false when present for auto parts", () => {
    const bad = AutoPartSuggestionSchema.safeParse({
      partName: "Brake pad",
      compatibilityInferredFromImageOnly: true,
    });
    expect(bad.success).toBe(false);

    const good = AutoPartSuggestionSchema.safeParse({
      partName: "Brake pad",
      compatibilityInferredFromImageOnly: false,
      confidence: "medium",
    });
    expect(good.success).toBe(true);
  });

  it("validates visual search payload", () => {
    const parsed = VisualSearchSchema.safeParse({
      keywords: "red sneakers",
      confidence: "medium",
      searchQueries: ["nike red sneakers"],
      category: "clothing",
    });
    expect(parsed.success).toBe(true);
  });
});
