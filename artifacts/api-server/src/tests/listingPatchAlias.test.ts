import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("listing update HTTP methods", () => {
  const src = readFileSync(join(process.cwd(), "src/routes/listings.ts"), "utf8");

  it("exposes PUT and PATCH on /listings/:id via shared handler", () => {
    expect(src).toMatch(/async function updateListingHandler/);
    expect(src).toMatch(/router\.put\("\/listings\/:id",\s*requireAuth,\s*updateListingHandler\)/);
    expect(src).toMatch(/router\.patch\("\/listings\/:id",\s*requireAuth,\s*updateListingHandler\)/);
  });
});
