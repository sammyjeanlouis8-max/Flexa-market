import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "us-seller-payout-route-test-secret";

const { select, insert, update, rows, retrieveAccount, createAccount, createLink, getClient } = vi.hoisted(() => ({
  select: vi.fn(), insert: vi.fn(), update: vi.fn(), rows: vi.fn(),
  retrieveAccount: vi.fn(), createAccount: vi.fn(), createLink: vi.fn(), getClient: vi.fn(),
}));
vi.mock("@workspace/db", async importOriginal => {
  const original = await importOriginal<typeof import("@workspace/db")>();
  return { ...original, db: { select, insert, update } };
});
vi.mock("../middlewares/auth", () => ({
  requireAuth: vi.fn(), requireFinanceAdmin: vi.fn(),
}));
vi.mock("../lib/stripeClient", () => ({
  getStripeClient: getClient, getStripePublishableKey: vi.fn(),
}));
import router from "../routes/seller-payouts";
import connectRouter from "../routes/stripeConnect";

const route = router.stack.find(layer => layer.route?.path === "/seller/payout-account/card-method");
const handler = route!.route!.stack.at(-1)!.handle;
const onboardingRoute = connectRouter.stack.find(layer => layer.route?.path === "/stripe/connect/onboard");
const onboardingHandler = onboardingRoute!.route!.stack.at(-1)!.handle;

beforeEach(() => {
  vi.resetAllMocks();
  select.mockReturnValue({ from: () => ({ where: rows }) });
  getClient.mockResolvedValue({
    accounts: { retrieve: retrieveAccount, create: createAccount },
    accountLinks: { create: createLink },
  });
});

describe("Stripe onboarding country without wallet mutation", () => {
  it.each([["USA", "US"], ["Canada", "CA"], ["Mexico", "MX"], ["France", "FR"], ["United Kingdom", "GB"]])(
    "creates a new %s seller account with country %s", async (country, code) => {
      const prev = process.env.STRIPE_PLATFORM_COUNTRY;
      process.env.STRIPE_PLATFORM_COUNTRY = code === "MX" ? "MX" : "US";
      try {
        rows.mockResolvedValue([{ id: 999001, name: "Marie Boutique", country, email: "seller@example.test", stripeAccountId: null }]);
        createAccount.mockResolvedValue({ id: "acct_created" });
        createLink.mockResolvedValue({ url: "https://connect.stripe.com/test-onboarding" });
        update.mockReturnValue({ set: () => ({ where: vi.fn().mockResolvedValue(undefined) }) });
        const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
        await onboardingHandler({ userId: 999001 } as any, res as any, vi.fn());
        expect(createAccount).toHaveBeenCalledWith(expect.objectContaining({ country: code, type: "express" }), { idempotencyKey: "flexa-connect-express-999001" });
        expect(createAccount).toHaveBeenCalledWith(expect.objectContaining({
          business_profile: { name: "Marie Boutique", url: "https://flexamarket.com/profile/999001" },
          settings: { payments: { statement_descriptor: "MARIE BOUTIQUE" } },
          email: "seller@example.test",
          metadata: { flexaUserId: "999001" },
          capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
        }), { idempotencyKey: "flexa-connect-express-999001" });
        expect(res.json).toHaveBeenCalledWith({ url: "https://connect.stripe.com/test-onboarding" });
        expect(insert).not.toHaveBeenCalled();
      } finally {
        if (prev === undefined) delete process.env.STRIPE_PLATFORM_COUNTRY;
        else process.env.STRIPE_PLATFORM_COUNTRY = prev;
      }
    },
  );

  it("blocks unsupported Mexico onboarding without creating an account or changing any balance", async () => {
    const prev = process.env.STRIPE_PLATFORM_COUNTRY;
    process.env.STRIPE_PLATFORM_COUNTRY = "US";
    try {
      rows.mockResolvedValue([{ id: 999001, country: "Mexico", stripeAccountId: null }]);
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await onboardingHandler({ userId: 999001 } as any, res as any, vi.fn());
      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "STRIPE_COUNTRY_UNSUPPORTED" }));
      expect(createAccount).not.toHaveBeenCalled();
      expect(createLink).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(insert).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) delete process.env.STRIPE_PLATFORM_COUNTRY;
      else process.env.STRIPE_PLATFORM_COUNTRY = prev;
    }
  });

  it.each(["Haiti", "Ayiti", "Haïti", "HT", "DO", "Dominican Republic", "", null])(
    "does not default %s to the platform country", async country => {
      rows.mockResolvedValue([{ id: 1, country, stripeAccountId: null }]);
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await onboardingHandler({ userId: 1 } as any, res as any, vi.fn());
      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledOnce();
      expect(getClient).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it.each(["onboard", "refresh", "dashboard"])("checks country and account binding before %s", async path => {
    const handle = connectRouter.stack.find(layer => layer.route?.path === `/stripe/connect/${path}`)!.route!.stack.at(-1)!.handle;
    for (const [country, account] of [
      ["Haiti", { country: "US" }],
      ["Dominican Republic", { country: "US" }],
      ["US", { country: "DO" }],
      ["US", { country: "US", metadata: { flexaUserId: "2" } }],
    ] as const) {
      rows.mockResolvedValue([{ id: 1, country, stripeAccountId: "acct_existing", stripeAccountStatus: "active" }]);
      retrieveAccount.mockResolvedValue(account);
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await handle({ userId: 1 } as any, res as any, vi.fn());
      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledOnce();
      expect(createLink).not.toHaveBeenCalled();
      expect(createAccount).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(insert).not.toHaveBeenCalled();
    }
  });

  it("keeps existing connected accounts instead of replacing them", async () => {
    retrieveAccount.mockResolvedValue({ country: "CA", metadata: { flexaUserId: "999001" } });
    rows.mockResolvedValue([{ id: 999001, country: "Canada", stripeAccountId: "acct_existing" }]);
    createLink.mockResolvedValue({ url: "https://connect.stripe.com/test-onboarding" });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await onboardingHandler({ userId: 999001 } as any, res as any, vi.fn());
    expect(createAccount).not.toHaveBeenCalled();
    expect(createLink).toHaveBeenCalledWith(expect.objectContaining({ account: "acct_existing" }));
    expect(update).not.toHaveBeenCalled();
  });
});

describe("server enforcement for old clients", () => {
  it.each(["USA", "United States", "US", "Canada", "CA", "Mexico", "México", "Mexique", "Meksik", "MX", "Dominican Republic", "France", "United Kingdom", "", null])("rejects Kat FM as a new sales payout for %s without changing wallets or saved preferences", async country => {
    rows.mockResolvedValue([{ country }]);
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await handler({ userId: 999001, body: { method: "fm_wallet" } } as any, res as any, vi.fn());
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: "STRIPE_ONLY_PAYOUT" }));
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("leaves the existing non-US preference path available", async () => {
    rows.mockResolvedValueOnce([{ country: "Haiti" }]).mockResolvedValueOnce([{ id: 1 }]);
    update.mockReturnValue({
      set: () => ({ where: () => ({ returning: async () => [{ cardPayoutMethod: "fm_wallet" }] }) }),
    });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await handler({ userId: 999001, body: { method: "fm_wallet" } } as any, res as any, vi.fn());
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ cardPayoutMethod: "fm_wallet" });
    expect(update).toHaveBeenCalledOnce();
  });
});