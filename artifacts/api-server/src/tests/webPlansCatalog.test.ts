import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { access, paid, catalog, validPrice, marketLimitPayload } from "../lib/webPlans";

beforeEach(() => { vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("webPlans catalog (aligned with sellerPlans)", () => {
  for (const [id, cents, limit, modules] of [
    ["free", 0, 3, false],
    ["web_basic", 500, 15, false],
    ["web_business", 799, 3, true],
    ["web_professional", 1499, 100, true],
  ] as const) {
    it(id, () => {
      const p = access(id, new Date(1000), 999) as any;
      expect([p.cents ?? 0, p.limit, p.modules]).toEqual([cents, limit, modules]);
      expect(access(id, new Date(1000), 1000).id).toBe("free");
      expect(access(id, null).id).toBe("free");
      expect(Boolean(paid(id))).toBe(cents > 0);
    });
  }

  it("legacy", () => {
    expect(access("premium", null).id).toBe("legacy");
  });

  it("reject forged plans", () => {
    for (const id of ["__proto__", "vip", "constructor", null, 500]) {
      expect(paid(id as any)).toBeUndefined();
    }
  });

  it("validate recurring USD price, quantity and ID", () => {
    const price = {
      id: "p",
      currency: "usd",
      unit_amount: 500,
      recurring: { interval: "month", interval_count: 1 },
    };
    const ok = (patch: Record<string, unknown> = {}, quantity = 1) =>
      validPrice(catalog[1], { price: { ...price, ...patch }, quantity }, "p");
    expect(ok()).toBe(true);
    for (const patch of [{ id: "x" }, { unit_amount: 1 }, { currency: "eur" }, { recurring: null }]) {
      expect(ok(patch)).toBe(false);
    }
    expect(ok({}, 2)).toBe(false);
  });

  it("localized market limit payload includes eligible hints", () => {
    const ht = marketLimitPayload(3, "ht");
    expect(ht.code).toBe("MARKET_LIMIT");
    expect(ht.message).toMatch(/limit 3/);
    expect(ht.listingLimit).toBe(3);
    expect(ht.eligible).toContain("native_basic");
    expect(ht.eligible).toContain("web_basic");
    expect(ht.eligible).not.toContain("native_business");
  });
});
