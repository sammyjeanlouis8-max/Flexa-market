import { it, expect, vi } from "vitest";
import { once } from "node:events";
import express from "express";
import { getTableColumns, getTableName } from "drizzle-orm";
import {
  pool,
  usersTable,
  listingsTable,
  transactionsTable,
  notificationsTable,
  categoriesTable,
  platformSettingsTable,
  promoWalletTable,
  walletTransactionsTable,
  deliveriesTable,
} from "@workspace/db";
import { marketFulfillmentMigration } from "../lib/marketFulfillmentMigration";
import { legacyCheckoutMigration } from "../lib/legacyCheckoutMigration";
import { guardedTransfer, verifyTransfer } from "../lib/transferGuard";
import { escrowTransferGroup } from "../lib/escrowSettlement";
import type Stripe from "stripe";

const { session, intent, owner } = vi.hoisted(() => ({
  owner: { id: "2" },
  session: vi.fn(),
  intent: vi.fn(),
}));
vi.mock("../lib/stripeClient", () => ({
  getStripeClient: async () => ({
    checkout: { sessions: { create: session } },
    paymentIntents: { create: intent },
    accounts: {
      retrieve: async () => ({
        country: "US",
        metadata: { flexaUserId: owner.id },
        payouts_enabled: true,
        details_submitted: true,
        capabilities: { transfers: "active" },
      }),
    },
  }),
  getStripePublishableKey: async () => "pk_test_fixture",
  getStripeWebhookSecret: async () => "fixture",
}));
vi.mock("../lib/stripeCustomer", () => ({
  getOrCreateStripeCustomer: async () => "cus_fixture",
}));
vi.mock("../lib/exchange-rate", () => ({
  getAllRates: async () => ({ htg: { displayRate: 1 }, dop: { rate: 1 } }),
  getDisplayRate: async () => ({ displayRate: 1 }),
  getDopRate: async () => 1,
  convertToUsd: (n: number) => n,
}));
vi.mock("../lib/push", () => ({ sendPushToUser: vi.fn(async () => {}) }));
vi.mock("../lib/expo-push", () => ({
  sendExpoPushToUser: vi.fn(async () => {}),
  sendNewOrderAlertsForSeller: vi.fn(async () => {}),
}));
vi.mock("../middlewares/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("../middlewares/auth")>();
  return {
    ...original,
    requireAuth: ((req, res, next) => {
      if (req.header("actor") !== "1") {
        res.sendStatus(401);
        return;
      }
      req.userId = 1;
      next();
    }) satisfies express.RequestHandler,
    requireCardNotBlocked: ((_req, _res, next) =>
      next()) satisfies express.RequestHandler,
  };
});
import checkout from "../routes/stripeCheckout";
import listings from "../routes/listings";
import transactions from "../routes/transactions";
import bnpl from "../routes/bnpl";

const claim = {
  transaction: 100,
  seller: 2,
  destination: "acct_fixture",
  amount: 900,
};
const transfer = {
  id: "tr_fixture",
  currency: "usd",
  amount: 900,
  destination: "acct_fixture",
  metadata: { transactionId: "100" },
  transfer_group: escrowTransferGroup(100),
  amount_reversed: 0,
  reversed: false,
} as Stripe.Transfer;
it("rejects wrong destinations, amounts, groups, reversals and ambiguous transfers", async () => {
  expect(verifyTransfer(transfer, claim)).toBe("tr_fixture");
  for (const mutation of [
    { destination: "acct_other" },
    { amount: 901 },
    { currency: "eur" },
    { transfer_group: "other" },
    { metadata: {} },
    { amount_reversed: 20 },
    { reversed: true },
  ]) {
    expect(() => verifyTransfer({ ...transfer, ...mutation }, claim)).toThrow();
  }
  const create = vi.fn();
  const stripe = {
    transfers: { list: async () => ({ data: [transfer, transfer] }), create },
  } as unknown as Stripe;
  await expect(guardedTransfer(stripe, claim, "release")).rejects.toThrow(
    "MULTIPLE_TRANSFERS",
  );
  expect(create).not.toHaveBeenCalled();
});

it("runs five authenticated legacy handlers and serializes duplicate intents, wallet purchases and transfers", async () => {
  const c = await pool.connect();
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.log = {
      info: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
    } as typeof req.log;
    next();
  });
  app.use(checkout, listings, transactions, bnpl);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    const post = async (
      path: string,
      body: unknown,
      actor = "1",
      ua = "Browser",
    ) => {
      const response = await fetch("http://127.0.0.1:" + address.port + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          actor,
          "User-Agent": ua,
        },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      return {
        status: response.status,
        data: response.headers.get("content-type")?.includes("application/json")
          ? JSON.parse(text)
          : text.slice(0, 200),
      };
    };
    // Use the actual Drizzle columns on temporary tables on one private connection.
    for (const table of [
      usersTable,
      listingsTable,
      transactionsTable,
      notificationsTable,
      categoriesTable,
      platformSettingsTable,
      promoWalletTable,
      walletTransactionsTable,
      deliveriesTable,
    ]) {
      const columns = Object.values(getTableColumns(table)).map(
        (col) =>
          '"' +
          col.name +
          '" ' +
          (col.name === "id" ? "serial primary key" : col.getSQLType()),
      );
      await c.query(
        'CREATE TEMP TABLE "' +
          getTableName(table) +
          '" (' +
          columns.join(",") +
          ")",
      );
    }
    await c.query(
      (marketFulfillmentMigration + legacyCheckoutMigration).replaceAll(
        "CREATE TABLE IF NOT EXISTS",
        "CREATE TEMP TABLE IF NOT EXISTS",
      ),
    );
    await c.query(`CREATE TEMP TABLE bnpl_settings(id int,affirm_enabled boolean,min_amount_usd real,max_amount_usd real);
 INSERT INTO bnpl_settings VALUES(1,false,1,100);
 CREATE TEMP TABLE commission_revisions(scope text,version int,bps int,enabled bool);
 INSERT INTO users(id,name,country,is_banned,stripe_account_id,created_at,is_phone_verified) VALUES
 (1,'Customer','USA',false,null,now()-interval '1 year',true),(2,'Seller','USA',false,'acct_fixture',now(),true),(3,'Reviewer','USA',false,null,now(),true);
 INSERT INTO categories(id,name,slug) VALUES(1,'Clothes','clothes');
 INSERT INTO listings(id,seller_id,title,price,currency,category_id,stock_quantity,country,city,status,moderation_status,created_at)
 SELECT i,2,'Shirt',10,'USD',1,4,'USA','Miami','available','approved',now() FROM generate_series(1,7) i;
 INSERT INTO transactions(user_id,type,order_status) SELECT 1,'purchase','completed' FROM generate_series(1,3);
 INSERT INTO "${getTableName(promoWalletTable)}"(user_id,balance_usd,promo_balance,account_number) VALUES(1,100,0,'fixture');`);
    vi.spyOn(pool, "query").mockImplementation(
      c.query.bind(c) as typeof pool.query,
    );
    vi.spyOn(pool, "connect").mockImplementation((async () => ({
      query: c.query.bind(c),
      release: () => {},
    })) as typeof pool.connect);
    const details = {
      shippingName: "Fixture",
      shippingPhone: "3055550199",
      shippingStreet: "123 Example",
      shippingRegion: "FL",
      shippingCity: "Miami",
      shippingCountry: "USA",
      deliveryMethod: "pickup",
      quantity: 1,
    };
    const single = {
      paymentMethod: "wallet",
      paymentRef: "wallet-fixture",
      shipping: {
        name: "Fixture",
        phone: "3055550199",
        street: "123 Example",
        city: "Miami",
        region: "FL",
      },
      deliveryType: "pickup",
    };
    const cart = { ...details, items: [{ listingId: 5, quantity: 2 }] };
    const pi = { ...details, listingId: 2, checkoutAttemptId: "native-1" };
    const path = "/stripe/payment-intent";
    expect((await post(path, pi, "")).status).toBe(401);
    expect((await post(path, pi)).data.code).toBe("LEGACY_REVIEW_REQUIRED");
    expect(intent).not.toHaveBeenCalled();
    for (const [id, route, rail] of [
      [1, "checkout", "stripe"],
      [2, "intent", "stripe"],
      [2, "checkout", "stripe"],
      [3, "bnpl", "affirm"],
      [4, "purchase", "wallet"],
      [5, "cart", "wallet"],
      [6, "cart", "wallet"],
      [7, "checkout", "stripe"],
    ]) {
      await c.query(
        `INSERT INTO market_legacy_approvals(listing_id,seller,country,region,city,route,rail,method,category,price_minor,delivery_minor,tax_basis,evidence,approved_by,expires_at,enabled)
 VALUES($1,2,'US','FL','Miami',$2,$3,'pickup',1,1000,0,'verified_exempt_including_fees','fixture only',3,now()+interval '1 hour',true)`,
        [id, route, rail],
      );
    }
    expect(
      (await post(path, { ...pi, shippingCountry: "Haiti" })).data.code,
    ).toBe("COUNTRY");
    expect((await post(path, { ...pi, quantity: -1 })).status).toBe(400);
    expect((await post(path, { ...pi, expectedTotalCents: 1 })).data.code).toBe(
      "QUOTE_CHANGED",
    );
    expect((await post(path, { ...pi, unattended: true })).status).toBe(409);
    expect(intent).not.toHaveBeenCalled();
    owner.id = "3";
    expect((await post(path, pi)).data.code).toBe("STRIPE_SETUP_REQUIRED");
    expect(intent).not.toHaveBeenCalled();
    owner.id = "2";
    intent.mockResolvedValue({ id: "pi_fixture", client_secret: "fixture" });
    session.mockImplementation(async (p) => ({
      id: "cs_" + p.metadata.listingId,
      url: "https://checkout.stripe.com/fixture",
      client_secret: "fixture",
    }));
    const first = await post(path, pi, "1", "__flexaPlatform=ios");
    expect(first.data).toMatchObject({
      paymentIntentId: "pi_fixture",
      uiMode: "payment_sheet",
    });
    const repeat = await post(path, pi, "1", "__flexaPlatform=android");
    expect(repeat.data.orderId).toBe(first.data.orderId);
    expect(intent.mock.calls[0][1]).toEqual(intent.mock.calls[1][1]);
    expect((await post("/stripe/checkout", pi)).data.code).toBe(
      "CHECKOUT_IN_PROGRESS",
    );
    expect(session).not.toHaveBeenCalled();
    expect(
      (
        await post("/stripe/checkout", {
          ...details,
          listingId: 1,
          uiMode: "embedded",
        })
      ).data,
    ).toMatchObject({ sessionId: "cs_1", clientSecret: "fixture" });
    const plan = { ...details, listingId: 3, bnplMethod: "affirm" };
    const disabledPlan = await post("/bnpl/checkout", plan);
    expect(disabledPlan.data.code).toBe(
      "BNPL_UNAVAILABLE",
    );
    await c.query("UPDATE bnpl_settings SET affirm_enabled=true");
    for (let i = 0; i < 2; i++)
      expect((await post("/bnpl/checkout", plan)).data.sessionId).toBe("cs_3");
    expect(session.mock.calls[1][1]).toEqual(session.mock.calls[2][1]);
    expect(
      (await c.query("SELECT id FROM transactions WHERE listing_id=3"))
        .rowCount,
    ).toBe(1);
    expect(
      (await post("/cart/checkout", cart, "1", "__flexaPlatform=ios")).status,
    ).toBe(403);
    expect(
      (
        await post("/cart/checkout", {
          ...cart,
          items: [...cart.items, ...cart.items],
        })
      ).status,
    ).toBe(400);
    await c.query(
      'UPDATE "' + getTableName(promoWalletTable) + '" SET balance_usd=0',
    );
    expect((await post("/cart/checkout", cart)).status).toBe(402);
    await c.query(
      'UPDATE "' + getTableName(promoWalletTable) + '" SET balance_usd=100',
    );
    // Simulate a lost stock race on the second item after the first insert.
    await c.query(`CREATE FUNCTION pg_temp.skip_second() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF OLD.id = 6 THEN RETURN NULL; END IF; RETURN NEW; END $$;
      CREATE TRIGGER stock_race BEFORE UPDATE ON listings FOR EACH ROW EXECUTE FUNCTION pg_temp.skip_second()`);
    const race = await post("/cart/checkout", {
      ...cart, items: [...cart.items, { listingId: 6, quantity: 1 }],
    });
    expect(race.status).toBe(409);
    expect(race.data.error).toContain("stock");
    expect((await c.query("SELECT stock_quantity FROM listings WHERE id=5")).rows[0].stock_quantity).toBe(4);
    expect((await c.query("SELECT id FROM transactions WHERE listing_id IN (5,6)")).rowCount).toBe(0);
    expect((await c.query('SELECT balance_usd FROM "' + getTableName(promoWalletTable) + '"')).rows[0].balance_usd).toBe(100);
    await c.query("DROP TRIGGER stock_race ON listings");
    expect((await post("/cart/checkout", cart)).data).toMatchObject({
      ok: true,
      total: 20,
      deliveryTotal: 0,
    });
    expect((await post("/cart/checkout", cart)).status).toBe(409);
    await c.query("UPDATE users SET is_banned=true WHERE id=2");
    expect((await post("/listings/4/purchase", single)).status).toBe(409);
    await c.query("UPDATE users SET is_banned=false WHERE id=2");
    expect((await post("/listings/4/purchase", single)).status).toBe(200);
    expect((await post("/listings/4/purchase", single)).status).toBe(409);
    expect(
      (
        await c.query(
          'SELECT balance_usd FROM "' + getTableName(promoWalletTable) + '"',
        )
      ).rows[0].balance_usd,
    ).toBe(70);
    await c.query(
      "INSERT INTO transactions(id,type,seller_user_id,amount,seller_earnings,payment_status,settlement_method,settlement_status,escrow_released) VALUES(100,'purchase',2,10,9,'completed','stripe_connect','processing',false)",
    );
    const hosted = await post("/stripe/checkout", { ...details, listingId: 7, uiMode: "hosted" });
    expect(hosted.data).toMatchObject({
      sessionId: "cs_7",
      uiMode: "hosted",
      url: "https://checkout.stripe.com/fixture",
    });
    const create = vi.fn().mockResolvedValue(transfer);
    const list = vi.fn().mockResolvedValue({ data: [] });
    const stripe = {
      accounts: {
        retrieve: async () => ({
          country: "US",
          metadata: { flexaUserId: "2" },
          details_submitted: true,
          payouts_enabled: true,
          capabilities: { transfers: "active" },
        }),
      },
      transfers: { create, list },
    } as unknown as Stripe;
    await expect(guardedTransfer(stripe, claim, "retry")).rejects.toThrow(
      "TRANSFER_RECONCILIATION_REQUIRED",
    );
    expect(await guardedTransfer(stripe, claim, "release")).toBe(transfer.id);
    list.mockResolvedValue({ data: [transfer] });
    expect(await guardedTransfer(stripe, claim, "retry")).toBe(transfer.id);
    expect(create).toHaveBeenCalledOnce();
  } finally {
    vi.restoreAllMocks();
    server.close();
    c.release(true);
  }
}, 30000);
