import { describe, expect, it } from "vitest";
import {
  DEFAULT_REFERRAL_OF_NET_PCT,
  DEFAULT_MIN_PAYOUT_MINOR,
  computeReferralCommissionMinor,
  effectiveCommissionStatus,
  fromMinor,
  isHaitiAccount,
  normalizeAccountCountry,
  resolveAvailablePayoutMethods,
  toMinor,
  type ReferralSettings,
} from "../lib/referralCommissions";

const baseSettings = (): ReferralSettings => ({
  referralOfNetPct: DEFAULT_REFERRAL_OF_NET_PCT,
  minPayoutMinor: DEFAULT_MIN_PAYOUT_MINOR,
  validationDays: 14,
  payoutMethods: "stripe,fm_card",
  countryAllowlist: "",
  requirePayoutApproval: false,
});

describe("referralCommissions money + rules", () => {
  it("stores commissions as integer minor units", () => {
    expect(toMinor(0.4)).toBe(40);
    expect(fromMinor(40)).toBe(0.4);
    expect(toMinor(126.5)).toBe(12650);
  });

  it("computes 5% of Flexa net revenue in minor units", () => {
    // $7.00 platform fee → 5% = $0.35 = 35 cents
    expect(computeReferralCommissionMinor(7, 0.05)).toBe(35);
    expect(computeReferralCommissionMinor(0, 0.05)).toBe(0);
    expect(computeReferralCommissionMinor(10, 0)).toBe(0);
    // floor: $1.99 * 5% = 9.95 → 9
    expect(computeReferralCommissionMinor(1.99, 0.05)).toBe(9);
  });

  it("derives available from availableAt or legacy month lock", () => {
    const past = new Date("2020-01-01T00:00:00Z");
    const future = new Date("2099-01-01T00:00:00Z");
    expect(
      effectiveCommissionStatus({ status: "pending", availableAt: past }),
    ).toBe("available");
    expect(
      effectiveCommissionStatus({ status: "pending", availableAt: future }),
    ).toBe("pending");
    expect(
      effectiveCommissionStatus({ status: "pending", cycleMonth: "2020-01" }),
    ).toBe("available");
    expect(
      effectiveCommissionStatus({ status: "withdrawn" }),
    ).toBe("paid");
    expect(
      effectiveCommissionStatus({ status: "reversed" }),
    ).toBe("reversed");
  });

  it("keeps Stripe + FM Card selectable for Haiti (no auto-block)", () => {
    expect(normalizeAccountCountry("Haiti")).toBe("haiti");
    expect(isHaitiAccount("HT")).toBe(true);
    const haiti = resolveAvailablePayoutMethods({
      country: "Haiti",
      settings: baseSettings(),
      stripeAccountId: null,
      stripeAccountStatus: "not_connected",
    });
    expect(haiti.methods).toEqual(["stripe", "fm_card"]);
    expect(haiti.stripeConnectReady).toBe(false);

    const haitiReady = resolveAvailablePayoutMethods({
      country: "Haiti",
      settings: baseSettings(),
      stripeAccountId: "acct_x",
      stripeAccountStatus: "active",
    });
    expect(haitiReady.methods).toEqual(["stripe", "fm_card"]);
    expect(haitiReady.stripeConnectReady).toBe(true);
    expect(haitiReady.primaryHint).toBe("stripe");
  });

  it("honors admin country allowlist and method toggles", () => {
    const blocked = resolveAvailablePayoutMethods({
      country: "France",
      settings: { ...baseSettings(), countryAllowlist: "haiti,united states" },
    });
    expect(blocked.methods).toEqual([]);

    const fmOnly = resolveAvailablePayoutMethods({
      country: "Haiti",
      settings: { ...baseSettings(), payoutMethods: "fm_card" },
    });
    expect(fmOnly.methods).toEqual(["fm_card"]);
  });
});
