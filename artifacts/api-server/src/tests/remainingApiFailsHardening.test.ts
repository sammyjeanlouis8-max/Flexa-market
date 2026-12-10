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

  it("digital profile upsert never returns 503 and uses pgTextArray", () => {
    expect(digital).toContain('res.status(500).json({\n      error: "Could not save profile"');
    expect(digital).not.toContain('res.status(503).json({ error: "Could not save profile" })');
    expect(digital).toContain("function pgTextArray");
    expect(digital).toContain("pgTextArray(skills)");
    expect(digital).not.toMatch(/\$\{skills\}::text\[\]/);
  });

  it("bridge HMAC missing-secret uses 500 not 503", () => {
    expect(bridgeLib).toContain("BRIDGE_NOT_CONFIGURED");
    expect(bridgeLib).not.toMatch(/Bridge is not configured[\s\S]{0,40}status\(503\)/);
  });

  it("restaurant country upsert is try/caught and schema self-heals", () => {
    expect(restaurants).toMatch(/upsertRestaurantCountry\([\s\S]*catch \(err\)/);
    const store = readFileSync(resolve(__dirname, "../lib/restaurantCountryStore.ts"), "utf8");
    expect(store).toContain("ensureRestaurantCountrySchema");
    expect(store).toContain("CREATE TABLE IF NOT EXISTS restaurant_country_availability");
    expect(store).toContain("Prefer select+update/insert over ON CONFLICT");
    expect(store).toContain("db.update(restaurantCountryAvailabilityTable)");
  });

  it("calculator uses local marketplace math + Flexa AI and never returns 503", () => {
    const calc = readFileSync(resolve(__dirname, "../routes/calculator.ts"), "utf8");
    expect(calc).toContain("tryLocalCalcAnswer");
    expect(calc).toContain("completeChat");
    expect(calc).toContain("CALCULATOR_NOT_CONFIGURED");
    expect(calc).toContain("CALCULATOR_TIMEOUT");
    expect(calc).not.toMatch(/status\(503\)/);
    // Must not hard-fail when only AI_INTEGRATIONS_ANTHROPIC_* is missing.
    expect(calc).not.toMatch(/AI_INTEGRATIONS_ANTHROPIC_BASE_URL/);
  });

  it("PUT /users/:id rejects empty patches", () => {
    const users = readFileSync(resolve(__dirname, "../routes/users.ts"), "utf8");
    expect(users).toContain("No updatable fields provided");
  });

  it("GET /users/me/listings is an explicit alias (no parseInt NaN)", () => {
    const users = readFileSync(resolve(__dirname, "../routes/users.ts"), "utf8");
    expect(users).toContain('router.get("/users/me/listings"');
    expect(users).toContain("respondWithUserListings");
    expect(users).toContain('/^\\d+$/.test(String(rawId');
  });
});
