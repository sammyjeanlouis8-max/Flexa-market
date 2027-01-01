import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const cashout = readFileSync(new URL("../routes/cashout.ts", import.meta.url), "utf8");
const wallet = readFileSync(new URL("../../../marketplace/src/pages/Wallet.tsx", import.meta.url), "utf8");

describe("NatCash withdrawal source guard", () => {
  it("rejects NatCash in the legacy request route before its transaction", () => {
    const route = cashout.slice(cashout.indexOf('router.post("/cashout/request"'));
    const guard = route.indexOf('if (method === "natcash")');
    const transaction = route.indexOf("db.transaction");
    expect(guard).toBeGreaterThan(0);
    expect(transaction).toBeGreaterThan(guard);
    expect(route.slice(guard, guard + 260)).toContain('code: "PROVIDER_NOT_READY"');
    expect(route.slice(guard, guard + 260)).toContain("return;");
  });

  it("removes NatCash from new wallet withdrawals without removing MonCash or agents", () => {
    expect(wallet).toContain('useState<"moncash" | "agent" | "agent_transfer">("moncash")');
    expect(wallet).toContain('(["moncash", "agent", "agent_transfer"] as const)');
    expect(wallet).not.toContain('(["moncash", "natcash", "agent", "agent_transfer"] as const)');
  });
});
