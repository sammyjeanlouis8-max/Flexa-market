import { describe, expect, it } from "vitest";
import {
  calculateInterestDecay,
  calculateRecommendationScore,
  clampFeedLimit,
  decodeFeedCursor,
  diversifyProducts,
  encodeFeedCursor,
  injectFreshExploration,
  mixHomePicks,
  normalizeSearchText,
  parseFeedMode,
  scoreSearchRelevance,
  whyThisProductReasons,
} from "../lib/personalizedFeed";

describe("normalizeSearchText", () => {
  it("strips accents and collapses whitespace for FR/HT/ES", () => {
    expect(normalizeSearchText("  Café  Noël  ")).toBe("cafe noel");
    expect(normalizeSearchText("Téléviseur")).toBe("televiseur");
    expect(normalizeSearchText("Niño")).toBe("nino");
  });
});

describe("calculateInterestDecay", () => {
  it("returns ~1 for fresh signals and ~0.5 after one half-life", () => {
    const now = new Date("2026-06-01T00:00:00Z");
    expect(calculateInterestDecay(now, now, 14)).toBeCloseTo(1, 5);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 86_400_000);
    expect(calculateInterestDecay(twoWeeksAgo, now, 14)).toBeCloseTo(0.5, 5);
  });

  it("rejects invalid inputs", () => {
    expect(calculateInterestDecay(new Date("invalid"), new Date(), 14)).toBe(0);
    expect(calculateInterestDecay(new Date(), new Date(), 0)).toBe(0);
  });
});

describe("calculateRecommendationScore", () => {
  it("clamps and weights signals deterministically", () => {
    const high = calculateRecommendationScore({
      searchRelevance: 1,
      categoryInterest: 1,
      brandInterest: 0,
      cartInterest: 0,
      favoriteInterest: 1,
      purchaseInterest: 0,
      proximityScore: 0,
      freshnessScore: 0,
      popularityScore: 0,
      repetitionPenalty: 0,
      negativeFeedbackPenalty: 0,
    });
    const penalized = calculateRecommendationScore({
      searchRelevance: 1,
      categoryInterest: 1,
      brandInterest: 0,
      cartInterest: 0,
      favoriteInterest: 1,
      purchaseInterest: 0,
      proximityScore: 0,
      freshnessScore: 0,
      popularityScore: 0,
      repetitionPenalty: 0,
      negativeFeedbackPenalty: 1,
    });
    expect(high).toBeGreaterThan(penalized);
    // search 22 + category 14 + favorite 10
    expect(high).toBe(46);
  });
});

describe("injectFreshExploration", () => {
  it("weaves newest listings into early slots after optional pins", () => {
    const page = [
      { id: 1 }, // pin (own)
      { id: 10 },
      { id: 11 },
      { id: 12 },
      { id: 13 },
    ];
    const fresh = [{ id: 182 }, { id: 181 }, { id: 180 }];
    const out = injectFreshExploration(page, fresh, { maxFresh: 2, limit: 5, pinCount: 1 });
    expect(out[0].id).toBe(1);
    expect(out.map((x) => x.id)).toContain(182);
    expect(out.map((x) => x.id)).toContain(181);
    expect(new Set(out.map((x) => x.id)).size).toBe(out.length);
  });

  it("skips fresh ids already on the page", () => {
    const page = [{ id: 182 }, { id: 10 }, { id: 11 }];
    const out = injectFreshExploration(page, [{ id: 182 }, { id: 99 }], {
      maxFresh: 2,
      limit: 3,
      pinCount: 0,
    });
    expect(out.map((x) => x.id)).toContain(99);
    expect(out.filter((x) => x.id === 182)).toHaveLength(1);
  });
});

describe("diversifyProducts", () => {
  it("limits seller dominance and avoids three identical categories in a row", () => {
    const candidates = [
      { id: 1, sellerId: 1, categoryId: 10 },
      { id: 2, sellerId: 1, categoryId: 10 },
      { id: 3, sellerId: 1, categoryId: 10 },
      { id: 4, sellerId: 2, categoryId: 20 },
      { id: 5, sellerId: 3, categoryId: 30 },
      { id: 6, sellerId: 4, categoryId: 40 },
    ];
    const page = diversifyProducts(candidates, 4);
    expect(page.map((p) => p.id)).toEqual([1, 2, 4, 5]);
    expect(new Set(page.map((p) => p.id)).size).toBe(page.length);
  });

  it("never repeats ids from previous page window", () => {
    const previous = [{ id: 1, sellerId: 9, categoryId: 1 }];
    const page = diversifyProducts(
      [
        { id: 1, sellerId: 9, categoryId: 1 },
        { id: 2, sellerId: 8, categoryId: 2 },
      ],
      5,
      previous,
    );
    expect(page.map((p) => p.id)).toEqual([2]);
  });
});

describe("mixHomePicks configurable page size", () => {
  const pool = (start: number, count = 40) =>
    Array.from({ length: count }, (_, i) => ({ id: start + i }));

  it("fills a 20-item page without a fixed 10 ceiling", () => {
    const rows = mixHomePicks(pool(1), pool(101), pool(201), 20);
    expect(rows).toHaveLength(20);
    expect(new Set(rows.map((r) => r.id)).size).toBe(20);
  });

  it("supports larger pages for continuous scroll", () => {
    const rows = mixHomePicks(pool(1, 80), pool(101, 40), pool(201, 40), 40);
    expect(rows).toHaveLength(40);
  });
});

describe("feed cursor", () => {
  it("round-trips and rejects foreign user/mode/country", () => {
    const cursor = encodeFeedCursor({
      userId: 7,
      mode: "for_you",
      country: "HT",
      offset: 40,
      sessionId: "s-7-abc",
    });
    expect(
      decodeFeedCursor(cursor, {
        userId: 7,
        mode: "for_you",
        country: "HT",
        sessionId: "s-7-abc",
      }),
    ).toEqual({ offset: 40, sessionId: "s-7-abc" });
    expect(
      decodeFeedCursor(cursor, {
        userId: 8,
        mode: "for_you",
        country: "HT",
      }),
    ).toBeNull();
    expect(
      decodeFeedCursor(cursor, {
        userId: 7,
        mode: "newest",
        country: "HT",
      }),
    ).toBeNull();
  });
});

describe("clampFeedLimit + parseFeedMode", () => {
  it("bounds limit and falls back mode", () => {
    expect(clampFeedLimit(999)).toBe(50);
    expect(clampFeedLimit(0)).toBe(1);
    expect(clampFeedLimit("x")).toBe(20);
    expect(parseFeedMode("popular")).toBe("popular");
    expect(parseFeedMode("nope")).toBe("for_you");
  });
});

describe("scoreSearchRelevance multilingual exactness", () => {
  it("prefers exact title matches over weak substrings", () => {
    const terms = [{ query: "iphone 15", weight: 5 }];
    const exact = scoreSearchRelevance("iPhone 15", "phone", terms);
    const weak = scoreSearchRelevance("Case", "compatible with many phones including iphone 15", terms);
    expect(exact).toBeGreaterThan(weak);
  });
});

describe("whyThisProductReasons", () => {
  it("only returns truthful codes that were signaled", () => {
    expect(
      whyThisProductReasons({
        searchHit: true,
        favoriteRelated: false,
        categoryRelated: false,
        nearby: false,
        isNew: true,
        isSponsored: false,
      }),
    ).toEqual(["recent_searches", "new_on_flexa"]);
  });
});
