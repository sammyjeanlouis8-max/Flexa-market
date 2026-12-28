import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSellerEntitlement } from "../lib/sellerPlans";

beforeEach(() => { vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("listing product video entitlements", () => {
  it("Business / Professional plans enable free product video", () => {
    const future = new Date(Date.now() + 86_400_000);
    for (const plan of ["native_business", "native_professional", "web_business", "web_professional"]) {
      const e = resolveSellerEntitlement(plan, future);
      expect(e.videoEnabled, `${plan} should allow product video`).toBe(true);
    }
  });

  it("Free / basic / expired plans cannot upload product video", () => {
    expect(resolveSellerEntitlement("basic", null).videoEnabled).toBe(false);
    expect(resolveSellerEntitlement("free", null).videoEnabled).toBe(false);
    const past = new Date(Date.now() - 86_400_000);
    expect(resolveSellerEntitlement("native_business", past).videoEnabled).toBe(false);
  });
});
