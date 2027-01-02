import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { androidDigitalPurchaseGuard } from "../middlewares/androidDigitalPurchaseGuard";
import { assertWholesalePaymentMethodAllowed, resolveWholesaleAllowedPaymentMethods, wholesaleMethodsForCurrency } from "../lib/wholesalePaymentMethods";
import { digitalChatPaymentMethods } from "../lib/digitalChatPaymentMethods";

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

  it("removes NatCash and gates MonCash while preserving agents", () => {
    expect(wallet).toContain('useState<"moncash" | "agent" | "agent_transfer">("agent")');
    expect(wallet).toContain('(["moncash", "agent", "agent_transfer"] as const)');
    expect(wallet).toContain("haitiProviders?.moncash?.newWithdrawalsEnabled === true");
    expect(wallet).toContain('setCashoutMethod(canStartMonCashWithdrawal ? "moncash" : "agent")');
    const route = cashout.slice(cashout.indexOf('router.post("/cashout/request"'));
    const gate = route.indexOf('if (method === "moncash" && !monCashNewWithdrawalsEnabled())');
    expect(gate).toBeGreaterThan(route.indexOf("if (existing)"));
    expect(gate).toBeLessThan(route.indexOf("db.transaction"));
    expect(route.slice(gate, gate + 400)).toContain("MONCASH_WITHDRAWALS_PAUSED");
    expect(wallet).not.toContain('(["moncash", "natcash", "agent", "agent_transfer"] as const)');
  });
});

describe("Web-only FM Card and MonCash platform boundary (no provider calls)", () => {
  const nativeAgents = [
    "FlexaMarketAndroid/1.0.1",
    "FlexaMarketiOS/1.0.1",
    "Mozilla/5.0 (Linux; Android 14; wv)",
    "ReactNative iPhone",
  ];
  const browserAgents = [
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/122.0 Mobile Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 Safari/605.1.15",
    "Mozilla/5.0 Desktop Chrome/122",
  ];
  const webMethods: Array<"stripe" | "fm_card"> = ["stripe", "fm_card"];
  const haitiDigital = { clientCountry: "Haiti", providerCountry: "Haiti", currency: "USD" };

  it.each(nativeAgents)("blocks native FM Card aliases even against a stale web allow-list: %s", (userAgent) => {
    expect(resolveWholesaleAllowedPaymentMethods({ userAgent, buyerCountry: "Haiti" }).methods).toEqual(["stripe"]);
    expect(digitalChatPaymentMethods({ ...haitiDigital, userAgent })).toEqual(["stripe"]);
    for (const method of ["fm_card", "FM_CARD", "wallet", "fm_wallet"]) {
      expect(assertWholesalePaymentMethodAllowed(method, webMethods, userAgent)).toMatchObject({
        ok: false, status: 403, code: "WHOLESALE_NATIVE_FM_CARD_BLOCKED",
      });
    }
    expect(assertWholesalePaymentMethodAllowed("stripe", webMethods, userAgent)).toEqual({ ok: true });
  });

  it.each(browserAgents)("keeps Haiti USD browser Stripe/FM Card available: %s", (userAgent) => {
    expect(resolveWholesaleAllowedPaymentMethods({ userAgent, buyerCountry: "Haiti" }).methods).toEqual(webMethods);
    expect(digitalChatPaymentMethods({ ...haitiDigital, userAgent })).toEqual(webMethods);
    expect(assertWholesalePaymentMethodAllowed("fm_card", webMethods, userAgent)).toEqual({ ok: true });
    expect(wholesaleMethodsForCurrency(webMethods, "HTG")).toEqual(["stripe"]);
    expect(resolveWholesaleAllowedPaymentMethods({ userAgent, buyerCountry: "US" }).methods).toEqual(["stripe"]);
    expect(digitalChatPaymentMethods({ ...haitiDigital, providerCountry: "US", userAgent })).toEqual(["stripe"]);
  });

  it.each([...nativeAgents, ...browserAgents])("applies the withdrawal guard before the handler on %s", (userAgent) => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const next = vi.fn();
    const req = {
      method: "POST", originalUrl: "/api/cashout/request?source=checkout",
      body: { method: "moncash" },
      get: (name: string) => name.toLowerCase() === "user-agent" ? userAgent : undefined,
    } as unknown as Request;
    const res = { status } as unknown as Response;
    androidDigitalPurchaseGuard(req, res, next);
    if (nativeAgents.includes(userAgent)) {
      expect(status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    } else {
      expect(status).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledOnce();
    }
  });
});
