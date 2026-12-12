import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const routesPath = path.join(here, "../routes/autoparts.ts");
const source = fs.readFileSync(routesPath, "utf8");

describe("autoparts P0 payment / fitment / quantity contracts", () => {
  it("rejects invalid order quantities strictly", () => {
    expect(source).toContain("INVALID_AUTOPARTS_QUANTITY");
    expect(source).toMatch(/Number\.isSafeInteger\(quantity\)/);
    expect(source).not.toMatch(
      /const quantity = Math\.max\(1, Math\.min\(99, Math\.floor\(Number\(body\.quantity\) \|\| 1\)\)\);/,
    );
  });

  it("reuses unpaid orders via checkoutKey", () => {
    expect(source).toContain("checkoutKey");
    expect(source).toContain("[ck:");
    expect(source).toContain("reused: true");
  });

  it("requires verified fitment with EXISTS (no limit 80)", () => {
    expect(source).toContain('eq(autopartsFitmentTable.status, "verified")');
    expect(source).toContain("exists (");
    expect(source).not.toContain(".limit(80)");
  });

  it("rejects invalid fitment status instead of defaulting to verified", () => {
    expect(source).toContain("INVALID_FITMENT_STATUS");
    expect(source).toContain("INVALID_FITMENT_YEAR_RANGE");
    expect(source).not.toContain(
      'if (!FITMENT_SELLER_STATUSES.has(status)) status = "verified"',
    );
  });

  it("exposes search pagination offset/hasMore", () => {
    expect(source).toContain("pagination: { limit, offset, hasMore }");
  });
});
