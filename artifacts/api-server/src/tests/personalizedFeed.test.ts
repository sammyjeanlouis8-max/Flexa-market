import { describe, expect, it } from "vitest";
import {
  comparePersonalizedRank,
  decodeFeedCursor,
  encodeFeedCursor,
  escapeIlikePattern,
  mixHomePicks,
  scoreSearchRelevance,
  sortPersonalizedRank,
} from "../lib/personalizedFeed";

describe("escapeIlikePattern", () => {
  it("escapes ILIKE wildcards from user input", () => {
    expect(escapeIlikePattern("100%_off")).toBe("100\\%\\_off");
  });
});

describe("scoreSearchRelevance", () => {
  const phoneTerms = [
    { query: "iphone", weight: 5 },
    { query: "samsung", weight: 1 },
  ];
  const shoeTerms = [
    { query: "soulye", weight: 4 },
    { query: "nike", weight: 2 },
  ];

  it("scores title matches higher than description matches", () => {
    const titleHit = scoreSearchRelevance("iPhone 13 Pro", "phone case", phoneTerms);
    const descHit = scoreSearchRelevance("Case", "used iphone charger", phoneTerms);
    expect(titleHit).toBeGreaterThan(descHit);
  });

  it("weights frequent personal search terms more heavily", () => {
    const iphoneListing = scoreSearchRelevance("iPhone 12", null, phoneTerms);
    const samsungListing = scoreSearchRelevance("Samsung A14", null, phoneTerms);
    expect(iphoneListing).toBeGreaterThan(samsungListing);
  });

  it("gives different users different top scores for the same catalog", () => {
    const phoneUserTop = scoreSearchRelevance("iPhone 13", null, phoneTerms);
    const shoeUserOnPhone = scoreSearchRelevance("iPhone 13", null, shoeTerms);
    const shoeUserTop = scoreSearchRelevance("Nike soulye", null, shoeTerms);
    expect(phoneUserTop).toBeGreaterThan(shoeUserOnPhone);
    expect(shoeUserTop).toBeGreaterThan(phoneUserTop > 0 ? scoreSearchRelevance("Nike soulye", null, phoneTerms) : 0);
  });
});

describe("sortPersonalizedRank", () => {
  it("orders by each viewer's relevance before shared geo/boost signals", () => {
    const rows = sortPersonalizedRank([
      { id: 1, relevance: 4, isBoosted: true, distanceKm: 0.2, proximity: 3, createdAt: "2026-01-02" },
      { id: 2, relevance: 40, isBoosted: false, distanceKm: 5, proximity: 1, createdAt: "2026-01-01" },
      { id: 3, relevance: 40, isBoosted: true, distanceKm: 5, proximity: 1, createdAt: "2026-01-01" },
    ]);
    expect(rows.map((r) => r.id)).toEqual([3, 2, 1]);
  });

  it("keeps compare stable for equal relevance", () => {
    expect(
      comparePersonalizedRank(
        { id: 1, relevance: 10, isBoosted: false, distanceKm: 1, proximity: 1, createdAt: "2026-01-01" },
        { id: 2, relevance: 10, isBoosted: true, distanceKm: 1, proximity: 1, createdAt: "2026-01-01" },
      ),
    ).toBeGreaterThan(0);
  });
});

describe("mixHomePicks & cursor isolation", () => {
  const makeItems = (prefix: string, start: number, count: number) =>
    Array.from({ length: count }, (_, idx) => ({ id: start + idx, bucket: prefix }));

  it("maintains 5 personalized, 2 popular, and 3 recent mix per 10 items without duplicates", () => {
    const matched = makeItems("match", 100, 10);
    const popular = makeItems("pop", 200, 10);
    const recent = makeItems("recent", 300, 10);
    const mixed = mixHomePicks(matched, popular, recent, 10, "discovery");

    expect(mixed).toHaveLength(10);
    expect(new Set(mixed.map((x) => x.id)).size).toBe(10);
    expect(mixed.filter((x) => x.bucket === "match")).toHaveLength(5);
    expect(mixed.filter((x) => x.bucket === "pop")).toHaveLength(2);
    expect(mixed.filter((x) => x.bucket === "recent")).toHaveLength(3);
  });

  it("falls back safely to popular and recent picks for cold-start users", () => {
    const popular = makeItems("pop", 200, 5);
    const recent = makeItems("recent", 300, 5);
    const mixed = mixHomePicks([], popular, recent, 10, "discovery");
    expect(mixed).toHaveLength(10);
    expect(mixed.filter((x) => x.bucket === "pop")).toHaveLength(5);
    expect(mixed.filter((x) => x.bucket === "recent")).toHaveLength(5);
  });

  it("rejects feed cursors across mismatched user, mode, or country", () => {
    const cursor = encodeFeedCursor({
      userId: 11,
      mode: "for_you",
      country: "Haiti",
      offset: 20,
      sessionId: "sess-1",
    });
    expect(decodeFeedCursor(cursor, { userId: 11, mode: "for_you", country: "Haiti" })).toEqual({
      offset: 20,
      sessionId: "sess-1",
    });
    expect(decodeFeedCursor(cursor, { userId: 12, mode: "for_you", country: "Haiti" })).toBeNull();
    expect(decodeFeedCursor(cursor, { userId: 11, mode: "newest", country: "Haiti" })).toBeNull();
    expect(decodeFeedCursor(cursor, { userId: 11, mode: "for_you", country: "United States" })).toBeNull();
  });
});
