import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("referral dashboard smoke", () => {
  const root = resolve(__dirname, "..");
  const dashboard = readFileSync(resolve(root, "routes/referralDashboard.ts"), "utf8");
  const lib = readFileSync(resolve(root, "lib/referralCommissions.ts"), "utf8");
  const marketStripe = readFileSync(resolve(root, "lib/marketStripe.ts"), "utf8");
  const listings = readFileSync(resolve(root, "routes/listings.ts"), "utf8");
  const transactions = readFileSync(resolve(root, "routes/transactions.ts"), "utf8");
  const index = readFileSync(resolve(root, "routes/index.ts"), "utf8");
  const mobileReferral = readFileSync(
    resolve(root, "../../mobile/app/referral.tsx"),
    "utf8",
  );
  const mobileScreen = readFileSync(
    resolve(root, "../../mobile/components/referral/ReferralScreen.tsx"),
    "utf8",
  );
  const web = readFileSync(
    resolve(root, "../../marketplace/src/pages/ReferralProgram.tsx"),
    "utf8",
  );
  const adminPanel = readFileSync(
    resolve(root, "../../marketplace/src/pages/AdminReferralPanel.tsx"),
    "utf8",
  );

  it("exposes referral me/top/history/payout + admin settings", () => {
    expect(index).toContain("referralDashboardRouter");
    expect(dashboard).toContain('"/referral/me"');
    expect(dashboard).toContain('"/referral/top"');
    expect(dashboard).toContain('"/referral/payout"');
    expect(dashboard).toContain('"/referral/history"');
    expect(dashboard).toContain('"/admin/referral/settings"');
    expect(dashboard).toContain("isStoreNativeApp");
    expect(dashboard).toContain("REFERRAL_PAYOUT_WEB_ONLY");
    expect(dashboard).toContain("transfers.create");
    expect(dashboard).toContain('method !== "fm_card"');
    expect(dashboard).toContain('method: "fm_card"');
    expect(dashboard).toContain("promoWalletTable");
    expect(dashboard).toContain("referral_commission_income");
    expect(dashboard).toContain("idempotencyKey");
  });

  it("awards 5% net commissions with reverse + availability schedule", () => {
    expect(lib).toContain("awardReferralCommission");
    expect(lib).toContain("self_referral");
    expect(lib).toContain("already_awarded_for_referred_user");
    expect(lib).toContain("reverseReferralCommissionForTransaction");
    expect(lib).toContain("scheduleReferralCommissionAvailability");
    expect(lib).toContain("recalculateReferralCommissionAfterPartialRefund");
    expect(lib).toContain("DEFAULT_REFERRAL_OF_NET_PCT = 0.05");
    expect(listings).toContain("awardReferralCommission");
    expect(listings).toContain('sourceType: "purchase"');
    expect(listings).toContain('sourceType: "sale"');
    expect(marketStripe).toContain("awardReferralCommission");
    expect(transactions).toContain("scheduleReferralCommissionAvailability");
  });

  it("wires dual payout UI on web + store-compliant native referral info", () => {
    expect(mobileReferral).toContain("/referral/me");
    expect(mobileReferral).not.toContain("flexamarket.com/referral");
    expect(mobileReferral).not.toContain("WebBrowser.openBrowserAsync");
    expect(mobileReferral).not.toContain('"/referral/payout"');
    expect(mobileScreen).toContain('testID="referral-dashboard"');
    expect(mobileScreen).toContain("referral.payoutOnWeb");
    expect(web).toContain('data-testid="referral-web-dashboard"');
    expect(web).toContain('data-testid="referral-method-stripe"');
    expect(web).toContain('data-testid="referral-method-fm-card"');
    expect(web).toContain("/api/referral/payout");
    expect(web).toContain("flexa-logo-v2.png");
    expect(adminPanel).toContain("/api/admin/referral/settings");
    expect(adminPanel).toContain("admin-referral-payout-settings");
  });
});
