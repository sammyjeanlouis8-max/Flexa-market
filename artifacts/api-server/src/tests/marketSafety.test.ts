import { afterEach, expect, it, vi } from "vitest";
import { getStripeClient } from "../lib/stripeClient";
import { checkTax, configuration } from "../lib/marketTax";

afterEach(() => vi.unstubAllEnvs());

it("rejects a mismatched Connect credential pair before any provider calls", async () => {
  vi.stubEnv("STRIPE_CONNECT_MODE", "test");
  vi.stubEnv("STRIPE_SECRET_KEY", "invalid");
  vi.stubEnv("STRIPE_PUBLISHABLE_KEY", "pk_test_fixture");
  await expect(getStripeClient("connect")).rejects.toThrow(
    "STRIPE_CONNECT_MODE_MISMATCH",
  );
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_PUBLISHABLE_KEY", "invalid");
  await expect(getStripeClient("connect")).rejects.toThrow(
    "STRIPE_CONNECT_MODE_MISMATCH",
  );
  vi.stubEnv("STRIPE_PUBLISHABLE_KEY", "pk_test_fixture");
  await expect(getStripeClient("connect")).resolves.toBeDefined();
});

it.each(["HT", "DO"])("tax registration alone cannot enable %s", (country) => {
  const { errors } = configuration({
    country,
    region: "*",
    enabled: true,
    registration: "verified",
    provider: "verified",
    revision: 1,
    pricing: "exclusive",
    liability: "platform",
  });
  expect(errors).toContain("COUNTRY_UNSUPPORTED");
  expect(errors).toContain("LIABILITY_REVIEW");
});

it("rejects FX and negative or fractional tax components even when totals add up", () => {
  const calc = {
    currency: "usd",
    tax_amount_inclusive: 4,
    tax_amount_exclusive: 2,
    amount_total: 102,
  };
  expect(checkTax(calc, 100, false)).toBe(6);
  for (const currency of ["htg", "dop", "eur"]) {
    expect(() => checkTax({ ...calc, currency }, 100, false)).toThrow(
      "TAX_UNVERIFIED",
    );
  }
  for (const part of [-1, 1.5]) {
    expect(() =>
      checkTax(
        {
          ...calc,
          tax_amount_inclusive: part,
          tax_amount_exclusive: 6 - part,
          amount_total: 106 - part,
        },
        100,
        false,
      ),
    ).toThrow("TAX_UNVERIFIED");
  }
});
