import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { mixHomePicks } from "../lib/personalizedFeed";

describe("music personalized For You", () => {
  it("registers /music/personalized before /music/:id", () => {
    const file = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../routes/music.ts",
    );
    const src = readFileSync(file, "utf8");
    const personalized = src.indexOf('router.get("/music/personalized"');
    const byId = src.indexOf('router.get("/music/:id"');
    expect(personalized).toBeGreaterThan(-1);
    expect(byId).toBeGreaterThan(-1);
    expect(personalized).toBeLessThan(byId);
  });

  it("mixes five interest, two popular, three new per ten", () => {
    const pool = (start: number, count = 20) =>
      Array.from({ length: count }, (_, i) => ({ id: start + i }));
    const rows = mixHomePicks(pool(1), pool(101), pool(201));
    expect(rows).toHaveLength(20);
    const page = rows.slice(0, 10);
    expect(
      [0, 1, 2].map((n) => page.filter((r) => Math.floor(r.id / 100) === n).length),
    ).toEqual([5, 2, 3]);
  });
});
