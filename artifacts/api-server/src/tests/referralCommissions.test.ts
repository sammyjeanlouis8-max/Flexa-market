import { describe, expect, it } from "vitest";
import {
  REFERRAL_COMMISSION_MINOR,
  effectiveCommissionStatus,
  fromMinor,
  normalizeAccountCountry,
  resolveReferralPayoutMode,
  toMinor,
} from "../lib/referralCommissions";

describe("referralCommissions money + payout mode", () => {
  it("stores commissions as integer minor units ($0.40 = 40)", () => {
    expect(REFERRAL_COMMISSION_MINOR).toBe(40);
    expect(toMinor(0.4)).toBe(40);
    expect(fromMinor(40)).toBe(0.4);
    expect(toMinor(126.5)).toBe(12650);
  });

  it("derives available from pending past-month rows", () => {
    expect(
      effectiveCommissionStatus({ status: "pending", cycleMonth: "2020-01" }, "2026-12"),
    ).toBe("available");
    expect(
      effectiveCommissionStatus({ status: "pending", cycleMonth: "2026-12" }, "2026-12"),
    ).toBe("pending");
    expect(
      effectiveCommissionStatus({ status: "withdrawn", cycleMonth: "2020-01" }, "2026-12"),
    ).toBe("paid");
    expect(
      effectiveCommissionStatus({ status: "reversed", cycleMonth: "2020-01" }, "2026-12"),
    ).toBe("reversed");
  });

  it("resolves payout mode from account country (not device locale)", () => {
    expect(normalizeAccountCountry("Haiti")).toBe("haiti");
    expect(
      resolveReferralPayoutMode({ country: "Haiti", stripeAccountId: "acct_x", stripeAccountStatus: "active" }),
    ).toBe("web");
    expect(
      resolveReferralPayoutMode({
        country: "United States",
        stripeAccountId: "acct_x",
        stripeAccountStatus: "active",
      }),
    ).toBe("stripe");
    expect(
      resolveReferralPayoutMode({
        country: "United States",
        stripeAccountId: null,
        stripeAccountStatus: "not_connected",
      }),
    ).toBe("web");
    expect(resolveReferralPayoutMode({ country: "France" })).toBe("unavailable");
    expect(resolveReferralPayoutMode({ country: null })).toBe("unavailable");
  });
});
