import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("wallet-monitor stays admin-gated", () => {
  const src = readFileSync(resolve(__dirname, "../routes/walletMonitor.ts"), "utf8");

  it("requires admin (or superadmin) on monitor routes", () => {
    expect(src).toContain('router.get("/admin/wallet-monitor", requireAdmin');
    expect(src).toContain('router.get("/admin/wallet-monitor/:userId/transactions", requireAdmin');
    expect(src).toContain('router.post("/admin/wallet-monitor/:userId/analyze", requireSuperAdmin');
  });
});
