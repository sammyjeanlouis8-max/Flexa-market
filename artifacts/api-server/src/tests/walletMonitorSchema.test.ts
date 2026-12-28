import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("wallet-monitor SQL matches live users/wallet schema", () => {
  const src = readFileSync(resolve(__dirname, "../routes/walletMonitor.ts"), "utf8");

  it("selects users.name (aliased) and does not query users.full_name / is_deleted columns", () => {
    expect(src).toContain("u.name");
    expect(src).toContain("AS full_name");
    expect(src).not.toMatch(/SELECT[^;]*\bu\.full_name\b/s);
    expect(src.includes("is_deleted")).toBe(false);
  });

  it("maps wallet_transactions note/payment_ref for tx lists", () => {
    expect(src).toContain("note AS description");
    expect(src).toContain("payment_ref AS reference_id");
    expect(src).not.toMatch(/amount_usd, description, created_at/);
  });

  it("unwraps drizzle execute Result.rows before .map (avoids list 500)", () => {
    expect(src).toContain("function rowsOf");
    expect(src).toContain("rowsOf(executed)");
    expect(src).not.toMatch(/\(rows as unknown as any\[\]\)\.map/);
  });
});
