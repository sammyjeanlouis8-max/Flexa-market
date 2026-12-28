import { describe, expect, it } from "vitest";
import { mixHomePicks, scoreSearchRelevance } from "../lib/personalizedFeed";

const pool = (start: number, count = 20) =>
  Array.from({ length: count }, (_, i) => ({ id: start + i }));

describe("mixHomePicks", () => {
  it("seven personalized, two popular and one new per ten", () => {
    const rows = mixHomePicks(pool(1), pool(101), pool(201));
    expect(rows).toHaveLength(20);
    for (const offset of [0, 10]) {
      const page = rows.slice(offset, offset + 10);
      expect(
        [0, 1, 2].map((n) => page.filter((r) => Math.floor(r.id / 100) === n).length),
      ).toEqual([7, 2, 1]);
    }
  });

  it("new user alternates popularity and freshness", () => {
    expect(
      mixHomePicks([], pool(1), pool(30))
        .slice(0, 4)
        .map((r) => r.id),
    ).toEqual([1, 30, 2, 31]);
  });

  it("overlapping pools do not repeat listings", () => {
    const rows = mixHomePicks(pool(1), pool(1), pool(1));
    expect(new Set(rows.map((r) => r.id)).size).toBe(20);
    expect(rows).toHaveLength(20);
  });

  it("keeps filling the page when only popular inventory is left", () => {
    const rows = mixHomePicks(pool(1, 1), pool(101), [], 10);
    expect(rows.map(row => row.id)).toEqual([1, 101, 102, 103, 104, 105, 106, 107, 108, 109]);
  });

  it("small market and exhausted pools", () => {
    expect(mixHomePicks([], [], [])).toEqual([]);
    expect(mixHomePicks(pool(1, 1), pool(1, 1), pool(2, 1))).toEqual(pool(1, 2));
  });

  it("different account histories prefer different items", () => {
    const rank = (q: string) =>
      ["Phone", "Shoes"].map((title) =>
        scoreSearchRelevance(title, "", [{ query: q, weight: 3 }]),
      );
    // Exact normalized title match weights 14× (was 10× substring-only).
    expect(rank("phone")).toEqual([42, 0]);
    expect(rank("shoes")).toEqual([0, 42]);
  });
});
