import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStripeOnlySellerCountryCode, isStripeOnlySellerCountry, isStripeOnlySale, getNewSaleStripeCountry, requireActiveStripeDestination, requireSupportedStripeSellerCountry, supportsStandardConnectRoute } from "../lib/usSellerPayoutPolicy";
import { isStripeOnlySellerCountry as isStripeOnlyFrontendCountry, isStripeOnlySale as isStripeOnlyFrontendSale, STRIPE_SUPPORTED_COUNTRIES } from "../../../marketplace/src/lib/paymentCountries";
import { resolveSettlementRoute } from "../lib/escrowSettlement";

const { retrieveAccount, getClient } = vi.hoisted(() => ({
  retrieveAccount: vi.fn(),
  getClient: vi.fn(),
}));
vi.mock("../lib/stripeClient", () => ({ getStripeClient: getClient }));

beforeEach(() => {
  vi.resetAllMocks();
  getClient.mockResolvedValue({ accounts: { retrieve: retrieveAccount } });
});

describe("Haiti-only FM seller payout policy", () => {
  it.each([
    ["Haiti", "Haiti", false],
    ["Haïti", "Ayiti", false],
    ["Haiti", "USA", true],
    ["Haiti", "Canada", true],
    ["Haiti", "Mexico", true],
    ["Haiti", "Dominican Republic", true],
    ["USA", "Haiti", true],
    ["France", "USA", true],
    ["Haiti", "", true],
  ] as const)("requires Stripe for profile %s / listing %s: %s", (profile, listing, required) => {
    expect(isStripeOnlySale(profile, listing)).toBe(required);
    expect(isStripeOnlyFrontendSale(profile, listing)).toBe(required);
  });

  it("uses the overseas listing country for a Haiti admin, without overwriting another seller's bank country", () => {
    expect(getNewSaleStripeCountry("Haiti", "USA")).toBe("USA");
    expect(getNewSaleStripeCountry("France", "USA")).toBe("France");
  });

  it.each(["USA", "United States", "US", " USA ", "us", "Canada", "CA", " canada ", "Mexico", "México", "Mexique", "Meksik", "MX", " mx ", "Dominican Republic", "France", "United Kingdom", "Unknown", "", null, undefined])("blocks Kat FM for non-Haiti or missing profile country %s", country => {
    expect(isStripeOnlySellerCountry(country)).toBe(true);
    expect(isStripeOnlyFrontendCountry(country)).toBe(true);
  });

  it.each(["Haiti", "Haïti", "Ayiti", "HT", " haiti "])(
    "keeps Kat FM for Haiti (%s)", country => {
      expect(isStripeOnlySellerCountry(country)).toBe(false);
      expect(isStripeOnlyFrontendCountry(country)).toBe(false);
    },
  );

  it.each([...STRIPE_SUPPORTED_COUNTRIES])("keeps UI and server rules in parity for %s", country => {
    expect(isStripeOnlyFrontendCountry(country)).toBe(true);
    expect(isStripeOnlySellerCountry(country)).toBe(true);
    expect(getStripeOnlySellerCountryCode(country)).toMatch(/^[A-Z]{2}$/);
  });

  it.each(["Dominican Republic", "Unknown", "", null])("blocks unsupported or missing country %s without defaulting to a US account", async country => {
    await expect(requireSupportedStripeSellerCountry(country)).rejects.toThrow("STRIPE_COUNTRY_UNSUPPORTED");
    expect(getClient).not.toHaveBeenCalled();
  });

  it("requires an actual connected account before publishing", async () => {
    await expect(requireActiveStripeDestination(null)).rejects.toThrow("STRIPE_SETUP_REQUIRED");
    expect(getClient).not.toHaveBeenCalled();
  });

  it.each([
    { deleted: true },
    { details_submitted: false, payouts_enabled: true, capabilities: { transfers: "active" } },
    { details_submitted: true, payouts_enabled: false, capabilities: { transfers: "active" } },
    { details_submitted: true, payouts_enabled: true, capabilities: { transfers: "pending" } },
  ])("rejects incomplete/deleted or payout-disabled accounts (%j)", async account => {
    retrieveAccount.mockResolvedValue(account);
    await expect(requireActiveStripeDestination("acct_test")).rejects.toThrow("STRIPE_SETUP_REQUIRED");
  });

  it("verifies live transfer and payout readiness", async () => {
    retrieveAccount.mockResolvedValue({
      country: "US", details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" },
    });
    await expect(requireActiveStripeDestination("acct_test")).resolves.toBeUndefined();
    expect(retrieveAccount).toHaveBeenCalledWith("acct_test");
  });

  it("fails closed when Stripe is unavailable, instead of trusting cached readiness", async () => {
    retrieveAccount.mockRejectedValue(new Error("provider unavailable"));
    await expect(requireActiveStripeDestination("acct_test")).rejects.toThrow("provider unavailable");
  });

  it.each([["USA", "US"], ["Canada", "CA"], ["México", "MX"], ["Mexique", "MX"], ["France", "FR"], ["United Kingdom", "GB"]])(
    "uses Stripe country code %s → %s for new account setup", (country, code) => {
      expect(getStripeOnlySellerCountryCode(country)).toBe(code);
    },
  );

  it.each([["USA", "US"], ["Canada", "CA"], ["Mexico", "MX"]])(
    "validates the connected account country for %s", async (country, code) => {
      const prev = process.env.STRIPE_PLATFORM_COUNTRY;
      process.env.STRIPE_PLATFORM_COUNTRY = code === "MX" ? "MX" : "US";
      try {
        retrieveAccount.mockResolvedValue({
          country: code, details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" },
        });
        await expect(requireActiveStripeDestination("acct_test", country)).resolves.toBeUndefined();
      } finally {
        if (prev === undefined) delete process.env.STRIPE_PLATFORM_COUNTRY;
        else process.env.STRIPE_PLATFORM_COUNTRY = prev;
      }
    },
  );

  it.each(["Canada", "Mexico"])("rejects a US account incorrectly assigned to a %s seller", async country => {
    retrieveAccount.mockResolvedValue({
      country: "US", details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" },
    });
    await expect(requireActiveStripeDestination("acct_test", country)).rejects.toThrow("STRIPE_ACCOUNT_COUNTRY_MISMATCH");
  });

  it("blocks Mexico cross-border payouts on a US platform even with active seller capabilities", async () => {
    const prev = process.env.STRIPE_PLATFORM_COUNTRY;
    process.env.STRIPE_PLATFORM_COUNTRY = "US";
    try {
      retrieveAccount.mockResolvedValue({
        country: "MX", details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" },
      });
      await expect(requireActiveStripeDestination("acct_test", "Mexico")).rejects.toThrow("STRIPE_COUNTRY_UNSUPPORTED");
    } finally {
      if (prev === undefined) delete process.env.STRIPE_PLATFORM_COUNTRY;
      else process.env.STRIPE_PLATFORM_COUNTRY = prev;
    }
  });

  it.each(["HT", "DO", "BR", "IN", "JP", "KE", "MX"])(
    "blocks unsupported US standard Connect cross-border destination %s", destination => {
      expect(supportsStandardConnectRoute("US", destination)).toBe(false);
    },
  );
  it.each(["US", "CA", "FR", "GB", "AU", "SG"])(
    "permits documented eligible standard Connect route to %s", destination => {
      expect(supportsStandardConnectRoute("US", destination)).toBe(true);
    },
  );
  it("rejects an unsupported provider country even without a seller profile", async () => {
    retrieveAccount.mockResolvedValue({
      country: "JP", details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" },
    });
    await expect(requireActiveStripeDestination("acct_test")).rejects.toThrow("STRIPE_COUNTRY_UNSUPPORTED");
  });
  it("rejects a recipient-service-agreement account on the standard rail", async () => {
    retrieveAccount.mockResolvedValue({
      country: "CA", details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" },
      tos_acceptance: { service_agreement: "recipient" },
    });
    await expect(requireActiveStripeDestination("acct_test")).rejects.toThrow("STRIPE_COUNTRY_UNSUPPORTED");
  });

  it("rejects unsupported Mexico onboarding before creating a connected account", async () => {
    retrieveAccount.mockResolvedValue({ country: "US" });
    await expect(requireSupportedStripeSellerCountry("Mexico")).rejects.toThrow("STRIPE_COUNTRY_UNSUPPORTED");
  });

  it.each(["stripe", "wallet", "moncash", "card", "bnpl"])(
    "new mandatory orders never fall back to FM for buyer method %s", paymentMethod => {
      expect(resolveSettlementRoute({
        requiresStripePayout: true,
        paymentMethod,
        payoutPreference: "fm_wallet",
        stripeAccountId: null,
        stripeAccountStatus: "pending",
      })).toBe("stripe_connect");
    },
  );

  it("preserves legacy wallet orders, regardless of current Stripe-only listing rules", () => {
    expect(resolveSettlementRoute({
      requiresStripePayout: false,
      paymentMethod: "stripe",
      payoutPreference: "fm_wallet",
      stripeAccountId: "acct_test",
      stripeAccountStatus: "active",
    })).toBe("fm_wallet");
  });
});