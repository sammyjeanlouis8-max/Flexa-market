import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("admin driver-reviews/tips unwrap drizzle execute.rows", () => {
  it("ratings admin list uses rowsOf and degrades on any error", () => {
    const src = readFileSync(resolve(__dirname, "../routes/ratings.ts"), "utf8");
    expect(src).toContain("function rowsOf");
    expect(src).toContain('router.get("/admin/driver-reviews"');
    expect(src).toContain("rowsOf(await db.execute");
    expect(src).not.toMatch(/const \[overall\] = await db\.execute/);
    expect(src).toContain("schemaPending: true");
  });

  it("tips admin list uses rowsOf and degrades on any error", () => {
    const src = readFileSync(resolve(__dirname, "../routes/tips.ts"), "utf8");
    expect(src).toContain("function rowsOf");
    expect(src).toContain('router.get("/admin/driver-tips"');
    expect(src).toContain("rowsOf(await db.execute");
    expect(src).not.toMatch(/const \[overall\] = await db\.execute/);
    expect(src).toContain("schemaPending: true");
  });
});
