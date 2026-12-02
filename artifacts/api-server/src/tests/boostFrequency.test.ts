process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "boost-frequency-test-secret";

import { describe, expect, it } from "vitest";
import {
  BOOST_AUTO_MAX_IMPRESSIONS_24H,
  BOOST_AUTO_MIN_GAP_MS,
  BOOST_AUTO_WINDOW_MS,
  createBoostDeliveryToken,
  evaluateBoostFrequencyCap,
  normalizeBoostViewerKey,
  verifyBoostDeliveryToken,
} from "../lib/boostFrequency";
import { estimateReach, IMPRESSIONS_PER_USD, type Audience } from "../lib/boostTargeting";

describe("authoritative impression model", () => {
  const baseAudience: Audience = {
    country: "Haiti",
    audienceType: "advantage_plus",
  };

  it("uses IMPRESSIONS_PER_USD × budget (not 667 × days)", () => {
    expect(IMPRESSIONS_PER_USD).toBe(200);
    // $5 total budget → 1000 estimated impressions, regardless of 3-day plan.
    expect(estimateReach(5, "3day", baseAudience)).toBe(1000);
    expect(estimateReach(5, "1day", baseAudience)).toBe(1000);
    expect(estimateReach(5, "7day", baseAudience)).toBe(1000);
  });

  it("reduces estimates for custom geo without inventing inventory", () => {
    const cityScoped = estimateReach(5, "3day", {
      ...baseAudience,
      audienceType: "custom",
      cities: ["Cap-Haitien"],
      city: "Cap-Haitien",
    });
    expect(cityScoped).toBeLessThan(1000);
    expect(cityScoped).toBeGreaterThanOrEqual(50);
  });
});

describe("evaluateBoostFrequencyCap", () => {
  const now = Date.parse("2026-06-01T12:00:00.000Z");

  it("allows the first impression", () => {
    expect(evaluateBoostFrequencyCap([], now)).toEqual({ allowed: true });
  });

  it("enforces the 30-minute minimum gap", () => {
    const recent = [now - 10 * 60_000];
    const decision = evaluateBoostFrequencyCap(recent, now);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.reason).toBe("min_gap");
      expect(decision.nextEligibleAt.getTime()).toBe(recent[0]! + BOOST_AUTO_MIN_GAP_MS);
    }
  });

  it("enforces max 3 automatic impressions per rolling 24h", () => {
    const times = [
      now - 2 * 60 * 60_000,
      now - 4 * 60 * 60_000,
      now - 6 * 60 * 60_000,
    ];
    // Gap from latest is 2h (>30m) but daily cap is hit.
    const decision = evaluateBoostFrequencyCap(times, now);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toBe("daily_cap");
  });

  it("ignores exposures older than 24h", () => {
    const times = [
      now - BOOST_AUTO_WINDOW_MS - 60_000,
      now - BOOST_AUTO_WINDOW_MS - 120_000,
      now - BOOST_AUTO_WINDOW_MS - 180_000,
    ];
    expect(evaluateBoostFrequencyCap(times, now)).toEqual({ allowed: true });
  });

  it("allows a 2nd impression after the minimum gap", () => {
    const times = [now - BOOST_AUTO_MIN_GAP_MS - 1_000];
    expect(evaluateBoostFrequencyCap(times, now)).toEqual({ allowed: true });
    expect(BOOST_AUTO_MAX_IMPRESSIONS_24H).toBe(3);
  });
});

describe("delivery tokens + viewer key", () => {
  it("round-trips a signed delivery token for the same viewer", () => {
    const viewerKey = normalizeBoostViewerKey("guest_device_abc", null);
    const token = createBoostDeliveryToken({ listingId: 42, boostId: 7, viewerKey });
    const verified = verifyBoostDeliveryToken(token, { listingId: 42, viewerKey });
    expect(verified).toEqual({ ok: true, boostId: 7 });
  });

  it("rejects forged or mismatched tokens", () => {
    const viewerKey = normalizeBoostViewerKey("guest_device_abc", null);
    const token = createBoostDeliveryToken({ listingId: 42, viewerKey });
    expect(verifyBoostDeliveryToken(token, { listingId: 99, viewerKey }).ok).toBe(false);
    expect(verifyBoostDeliveryToken(token + "x", { listingId: 42, viewerKey }).ok).toBe(false);
    expect(
      verifyBoostDeliveryToken(token, {
        listingId: 42,
        viewerKey: normalizeBoostViewerKey("other_guest", null),
      }).ok,
    ).toBe(false);
  });

  it("keeps authenticated viewers on a stable u:<id> key across devices", () => {
    expect(normalizeBoostViewerKey("anything", 55)).toBe("u:55");
    expect(normalizeBoostViewerKey(null, 55)).toBe("u:55");
  });

  it("does not double-hash already-normalized anonymous keys", () => {
    const once = normalizeBoostViewerKey("guest_raw", null);
    expect(normalizeBoostViewerKey(once, null)).toBe(once);
  });
});
