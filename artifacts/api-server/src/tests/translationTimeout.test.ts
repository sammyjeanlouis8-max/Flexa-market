import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("message translate timeout + staff access", () => {
  const src = readFileSync(resolve(__dirname, "../routes/translation.ts"), "utf8");

  it("uses Flexa AI completeChat with a hard timeout budget", () => {
    expect(src).toContain("TRANSLATE_TIMEOUT_MS");
    expect(src).toContain("completeChat");
    expect(src).toContain("timeoutMs: TRANSLATE_TIMEOUT_MS");
    expect(src).toContain("TRANSLATE_TIMEOUT");
  });

  it("avoids App Platform HTML gateway wrapping by returning 500 JSON on soft failures", () => {
    expect(src).toContain("TRANSLATE_UNAVAILABLE_STATUS");
    expect(src).toContain("= 500");
    expect(src).not.toMatch(/TRANSLATE_UNAVAILABLE_STATUS = 502/);
    expect(src).not.toMatch(/res\.status\(503\)/);
    expect(src).not.toMatch(/timedOut \? 504/);
  });

  it("allows staff to translate without buyer/seller membership", () => {
    expect(src).toContain('hasRole(req.user, "moderator")');
    expect(src).toContain("isStaff");
  });
});
