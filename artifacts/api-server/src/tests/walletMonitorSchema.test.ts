import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("wallet-monitor SQL matches live users/wallet schema", () => {
  const src = readFileSync(resolve(__dirname, "../routes/walletMonitor.ts"), "utf8");

  it("selects users.name (aliased) and does not reference users.full_name / is_deleted", () => {
    expect(src).toContain("u.name");
    expect(src).toContain("AS full_name");
    expect(src).not.toMatch(/u\.full_name\b/);
    expect(src).not.toMatch(/u\.is_deleted\b/);
  });

  it("maps wallet_transactions note/payment_ref for the per-user tx list", () => {
    expect(src).toContain("note AS description");
    expect(src).toContain("payment_ref AS reference_id");
    expect(src).not.toMatch(/SELECT id, type, amount_usd, description, created_at, reference_id/);
  });
});
