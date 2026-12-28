import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

describe("admin driver/promo 500 hardening", () => {
  it("creates promo_codes tables via startup migration", () => {
    const migrations = readFileSync(resolve(root, "lib/migrations.ts"), "utf8");
    expect(migrations).toContain('name: "promo_codes.create_table.v1"');
    expect(migrations).toContain("CREATE TABLE IF NOT EXISTS promo_codes");
    expect(migrations).toContain("CREATE TABLE IF NOT EXISTS promo_code_uses");
  });

  it("wraps admin driver-reviews in schema-safe fallback", () => {
    const src = readFileSync(resolve(root, "routes/ratings.ts"), "utf8");
    expect(src).toContain('router.get("/admin/driver-reviews"');
    expect(src).toContain("schemaPending");
    const handler = src.slice(src.indexOf('router.get("/admin/driver-reviews"'));
    expect(handler).toMatch(/catch[\s\S]*res\.json\(\{[\s\S]*totalReviews: 0,[\s\S]*recent: \[\],[\s\S]*schemaPending: true/);
  });

  it("wraps admin driver-tips in schema-safe fallback", () => {
    const src = readFileSync(resolve(root, "routes/tips.ts"), "utf8");
    expect(src).toContain('router.get("/admin/driver-tips"');
    expect(src).toContain("schemaPending");
    const handler = src.slice(src.indexOf('router.get("/admin/driver-tips"'));
    expect(handler).toMatch(/catch[\s\S]*res\.json\(\{[\s\S]*totalTipCount: 0,[\s\S]*recent: \[\],[\s\S]*schemaPending: true/);
  });

  it("wraps admin promo codes list in schema-safe fallback", () => {
    const src = readFileSync(resolve(root, "routes/promo.ts"), "utf8");
    expect(src).toContain('router.get("/admin/promo/codes"');
    expect(src).toMatch(/promo_codes[\s\S]*does not exist/);
  });
});
