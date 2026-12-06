import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import path from "node:path";

describe("listings personalized route order", () => {
  it("registers /listings/personalized before /listings/:id", () => {
    const file = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../routes/listings.ts",
    );
    const src = readFileSync(file, "utf8");
    const personalized = src.indexOf('router.get("/listings/personalized"');
    const byId = src.indexOf('router.get("/listings/:id"');
    const searchHistory = src.indexOf('router.get("/listings/search-history"');
    expect(personalized).toBeGreaterThan(-1);
    expect(byId).toBeGreaterThan(-1);
    expect(personalized).toBeLessThan(byId);
    expect(searchHistory).toBeLessThan(byId);
  });
});
