import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("remaining API FAIL hardening", () => {
  const loans = readFileSync(resolve(__dirname, "../routes/loans.ts"), "utf8");
  const digital = readFileSync(resolve(__dirname, "../routes/digitalServices.ts"), "utf8");
  const bridgeLib = readFileSync(resolve(__dirname, "../lib/bridge.ts"), "utf8");
  const restaurants = readFileSync(resolve(__dirname, "../routes/restaurants.ts"), "utf8");

  it("loan retry-payment validates installmentId and uses rowsOf", () => {
    expect(loans).toContain("rowsOf(await db.execute");
    expect(loans).toContain("loanId and installmentId are required");
  });

  it("digital profile upsert never returns 503", () => {
    expect(digital).toContain('res.status(500).json({\n      error: "Could not save profile"');
    expect(digital).not.toContain('res.status(503).json({ error: "Could not save profile" })');
  });

  it("bridge HMAC missing-secret uses 500 not 503", () => {
    expect(bridgeLib).toContain("BRIDGE_NOT_CONFIGURED");
    expect(bridgeLib).not.toMatch(/Bridge is not configured[\s\S]{0,40}status\(503\)/);
  });

  it("restaurant country upsert is try/caught", () => {
    expect(restaurants).toMatch(/upsertRestaurantCountry\([\s\S]*catch \(err\)/);
  });
});
