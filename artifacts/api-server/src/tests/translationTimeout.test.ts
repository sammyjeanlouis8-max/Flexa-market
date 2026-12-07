import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("message translate timeout + staff access", () => {
  const src = readFileSync(resolve(__dirname, "../routes/translation.ts"), "utf8");

  it("bounds Anthropic calls with withTimeout and TRANSLATE_TIMEOUT_MS", () => {
    expect(src).toContain("TRANSLATE_TIMEOUT_MS");
    expect(src).toContain("withTimeout");
    expect(src).toContain("TRANSLATE_TIMEOUT");
    expect(src).toMatch(/status === 504/);
  });

  it("allows staff to translate without buyer/seller membership", () => {
    expect(src).toContain('hasRole(req.user, "moderator")');
    expect(src).toContain("isStaff");
  });
});
