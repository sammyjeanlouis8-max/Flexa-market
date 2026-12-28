import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(join(process.cwd(), "src/routes/listings.ts"), "utf8");
const purchase = source.slice(source.indexOf('router.post("/listings/:id/purchase"'));
const segment = purchase.slice(0, purchase.indexOf("// Record promo code use"));

describe("listing wallet purchase atomicity (source contract)", () => {
  it("shares the wallet debit transaction with the listing purchase", () => {
    expect(segment).toMatch(/deductWalletHybrid\([\s\S]*?"purchase_debit",[\s\S]*?async \(tx\) =>[\s\S]*?recordPurchase\(tx\)/);
  });
  it("does not convert promo funds or lose referral fees through a compensating credit", () => {
    expect(segment).not.toContain("walletDeducted");
    expect(segment).not.toContain("update(promoWalletTable)");
  });
});
