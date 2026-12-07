import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("referral dashboard smoke", () => {
  const root = resolve(__dirname, "..");
  const dashboard = readFileSync(resolve(root, "routes/referralDashboard.ts"), "utf8");
  const lib = readFileSync(resolve(root, "lib/referralCommissions.ts"), "utf8");
  const marketStripe = readFileSync(resolve(root, "lib/marketStripe.ts"), "utf8");
  const listings = readFileSync(resolve(root, "routes/listings.ts"), "utf8");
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

  it("exposes /referral/me, /referral/top, /referral/payout", () => {
    expect(index).toContain("referralDashboardRouter");
    expect(dashboard).toContain('"/referral/me"');
    expect(dashboard).toContain('"/referral/top"');
    expect(dashboard).toContain('"/referral/payout"');
    expect(dashboard).toContain('"/referral/history"');
    expect(dashboard).toContain("isStoreNativeApp");
    expect(dashboard).toContain("REFERRAL_PAYOUT_WEB_ONLY");
    expect(dashboard).toContain("transfers.create");
    expect(dashboard).not.toContain("promoWalletTable");
  });

  it("awards commissions with duplicate + self-referral guards", () => {
    expect(lib).toContain("awardReferralCommission");
    expect(lib).toContain("self_referral");
    expect(lib).toContain("duplicate");
    expect(lib).toContain("reverseReferralCommissionForTransaction");
    expect(listings).toContain("awardReferralCommission");
    expect(marketStripe).toContain("awardReferralCommission");
  });

  it("wires native + web dashboard UI", () => {
    expect(mobileReferral).toContain("/referral/me");
    expect(mobileReferral).toContain("/referral/payout");
    expect(mobileScreen).toContain('testID="referral-dashboard"');
    expect(web).toContain('data-testid="referral-web-dashboard"');
    expect(web).toContain("/api/referral/payout");
  });
});
