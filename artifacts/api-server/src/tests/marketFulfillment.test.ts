import { legacyCheckoutMigration } from "../lib/legacyCheckoutMigration";
import { execFileSync } from "node:child_process";
import { expect, it, vi, afterEach } from "vitest";
import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { pool } from "@workspace/db";
import {
  fulfill,
  transition,
  tracking,
  termsSchema,
  verifyPin,
  issuePin,
  buyerPin,
} from "../lib/marketFulfillment";
import { marketFulfillmentMigration } from "../lib/marketFulfillmentMigration";
import { checkTax } from "../lib/marketTax";
import { directEvent } from "../lib/marketCheckout";
import { compressPhoto } from "../lib/marketProof";
import { generateToken } from "../lib/auth";
import router, { legacyCheckoutGate } from "../routes/marketFulfillment";
import {
  groupCart,
  cartParam,
  parseCart,
} from "../../../../lib/finance/fulfillment";

const { create, calculate, pi, reverse, upload } = vi.hoisted(() => ({
  create: vi.fn(),
  calculate: vi.fn(),
  pi: vi.fn(),
  reverse: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("../lib/stripeClient", () => ({
  getStripeClient: async () => ({
    accounts: {
      retrieve: async () => ({
        country: "US",
        metadata: { flexaUserId: "2" },
        charges_enabled: true,
        payouts_enabled: true,
        details_submitted: true,
        capabilities: { card_payments: "active", transfers: "active" },
      }),
    },
    checkout: { sessions: { create } },
    paymentIntents: { retrieve: pi },
    tax: {
      calculations: { create: calculate },
      transactions: {
        createFromCalculation: async () => ({ id: "tax_mock" }),
        createReversal: reverse,
      },
    },
  }),
}));
vi.mock("../lib/wasabi", async () => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    endpoint: "https://storage.invalid",
    region: "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: "fixture", secretAccessKey: "fixture" },
  });
  return { getClient: () => Object.assign(client, { send: upload }) };
});
const location = {
  country: "US",
  region: "FL",
  city: "Miami",
  street: "Example",
  postal: "33101",
};
const terms = termsSchema.parse({
  pickup: true,
  personal: true,
  carrier: true,
  location,
  instructions: "Front desk",
  hours: "9–5",
  restrictions: "",
  areas: ["FL/Miami"],
  radiusKm: null,
  delivery: 150,
  freeFrom: 2000,
  preparation: "10 min",
  estimate: "2 days",
  currency: "USD",
});
const base = {
  seller: 2,
  items: [{ id: 1, qty: 1 }],
  method: "personal" as const,
  destination: location,
  unattended: false,
  instructions: "",
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it("separates sellers and validates location, pickup, free delivery, consent and restrictions", () => {
  const lines = [1, 2, 1].map((sellerId, i) => ({
    listingId: i + 1,
    sellerId,
    quantity: 1,
  }));
  expect(
    groupCart(parseCart(cartParam(lines))).map((g) => g.items.length),
  ).toEqual([2, 1]);
  expect(
    fulfill(
      terms,
      { ...base, destination: undefined, method: "pickup" },
      1,
      false,
    ).delivery,
  ).toBe(0);
  expect(fulfill(terms, base, 1999, false).delivery).toBe(150);
  expect(fulfill(terms, base, 2000, false).delivery).toBe(0);
  expect(() => fulfill({ ...terms, radiusKm: 2 }, base, 10, false)).toThrow(
    "RADIUS",
  );
  expect(() =>
    fulfill(
      terms,
      { ...base, destination: { ...location, country: "DO" } },
      10,
      false,
    ),
  ).toThrow("COUNTRY");
  expect(() =>
    fulfill(
      terms,
      { ...base, destination: { ...location, city: "Tampa" } },
      10,
      false,
    ),
  ).toThrow("AREA");
  expect(() =>
    fulfill(
      terms,
      { ...base, unattended: true, instructions: "door" },
      10,
      false,
    ),
  ).toThrow("HANDOVER");
  expect(() => fulfill(terms, { ...base, unattended: true }, 10, true)).toThrow(
    "HANDOVER",
  );
  expect(
    fulfill(
      terms,
      { ...base, unattended: true, instructions: "porch" },
      10,
      true,
    ).delivery,
  ).toBe(150);
});
it("does not infer exempt tax and checks the inclusive/exclusive total", () => {
  const c = {
    currency: "usd",
    amount_total: 107,
    tax_amount_inclusive: 0,
    tax_amount_exclusive: 7,
  };
  expect(checkTax(c, 100, false)).toBe(7);
  expect(
    checkTax(
      {
        ...c,
        amount_total: 100,
        tax_amount_inclusive: 7,
        tax_amount_exclusive: 0,
      },
      100,
      false,
    ),
  ).toBe(7);
  expect(() =>
    checkTax({ ...c, amount_total: 100, tax_amount_exclusive: 0 }, 100, false),
  ).toThrow();
  expect(() => checkTax(c, 90, true)).toThrow();
});
it("blocks manual completion, enforces carrier lifecycle and generates tracking links only for known carriers", () => {
  const row = {
    buyer: 1,
    seller: 2,
    method: "carrier",
    payment: "paid",
    status: "preparing",
    refund: "none",
    dispute: "none",
  };
  expect(transition(row, 2, "shipped")).toBe("shipped");
  expect(() => transition(row, 1, "shipped")).toThrow();
  expect(() => transition(row, 2, "delivered")).toThrow();
  expect(() => transition(row, 2, "ready")).toThrow();
  expect(transition({ ...row, status: "shipped" }, 2, "failed")).toBe("failed");
  expect(transition({ ...row, status: "failed" }, 2, "rescheduled")).toBe(
    "rescheduled",
  );
  expect(transition({ ...row, status: "shipped" }, 2, "lost")).toBe("lost");
  expect(tracking("https://invalid.test", "12345").url).toBeNull();
  expect(tracking("UPS", "12345").url).toMatch(/^https:\/\/www.ups.com\//);
  expect(() => tracking("UPS", "../redirect")).toThrow();
});
it("binds PINs to order and actor, throttles guessing and prevents reuse after handover", () => {
  vi.stubEnv("MARKET_PIN_KEY", randomBytes(32).toString("base64"));
  const row = {
    buyer: 1,
    seller: 2,
    method: "personal",
    payment: "paid",
    status: "out",
    refund: "none",
    dispute: "none",
    id: "o1",
    ...issuePin("o1"),
    attempts: 4,
    locked_until: null,
  };
  const pin = buyerPin(row, 1);
  expect(() => buyerPin(row, 2)).toThrow("FORBIDDEN");
  expect(() => buyerPin({ ...row, id: "o2" }, 1)).toThrow();
  const result = verifyPin(row, 2, "000000");
  expect(result.locked).toBeInstanceOf(Date);
  expect(() =>
    verifyPin({ ...row, locked_until: result.locked }, 2, pin),
  ).toThrow("LOCKED");
  expect(verifyPin(row, 2, pin).ok).toBe(true);
  expect(() =>
    verifyPin({ ...row, status: "delivered", pin_box: null }, 2, pin),
  ).toThrow();
});
it("rejects mislabeled or oversized photos", async () => {
  await expect(compressPhoto(Buffer.from("text"))).rejects.toThrow();
  await expect(compressPhoto(Buffer.alloc(6 * 1024 * 1024))).rejects.toThrow();
});
it("runs authenticated checkout, proof, dispute and tax reversal on temporary Postgres tables", async () => {
  const c = await pool.connect();
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    req.userId = Number(req.header("actor"));
    req.user = {
      id: req.userId,
      role: req.userId === 4 ? "superadmin" : "user",
      country: "USA",
    } as Express.Request["user"];
    next();
  });
  app.post("/old", legacyCheckoutGate);
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error();
    async function send(
      actor: number,
      path: string,
      body?: unknown,
      method = body ? "POST" : "GET",
    ) {
      const file = body instanceof FormData;
      const response = await fetch("http://127.0.0.1:" + addr.port + path, {
        method,
        headers: {
          actor: String(actor),
          authorization: "Bearer " + generateToken(actor),
          ...(file ? {} : { "Content-Type": "application/json" }),
        },
        body: file ? body : JSON.stringify(body),
      });
      const data = await response.json();
      return { status: response.status, data };
    }
    await c.query(`CREATE TEMP TABLE users(id integer PRIMARY KEY,kyc_status text,country text,is_banned boolean default false,stripe_account_id text,subscription_plan text,subscription_expires_at timestamptz);
 INSERT INTO users(id,country,stripe_account_id) VALUES(1,'USA',null),(2,'USA','acct_mock'),(3,'Haiti',null),(4,'USA',null);
 CREATE TEMP TABLE listings(id int primary key,seller_id int,title text,price real,stock_quantity int,country text,currency text,category_id int,subcategory_id int,status text,moderation_status text);
 INSERT INTO listings VALUES(1,2,'Item',10,4,'USA','USD',1,null,'available','approved');
 CREATE TEMP TABLE seller_identity_profiles(user_id int, identity_status text);
 CREATE TEMP TABLE restaurants(id int, owner_id int, identity_status text);
 CREATE TEMP TABLE beauty_businesses(LIKE restaurants);
 CREATE TEMP TABLE services_businesses(LIKE restaurants);
 CREATE TEMP TABLE restaurant_identity_verifications(id int, user_id int, status text);
 CREATE TEMP TABLE categories(id int,slug text);INSERT INTO categories VALUES(1,'clothes');
 CREATE TEMP TABLE commission_revisions(scope text,version int,bps int,enabled bool);
 CREATE TEMP TABLE transactions(id serial primary key,user_id int,seller_user_id int,type text,amount real,currency text,payment_method text,payment_status text,commission_rate real,commission_amount real,buyer_fee_amount real,buyer_total real,delivery_fee_usd real,order_status text,settlement_method text,settlement_status text,stripe_payment_intent_id text);
 CREATE TEMP TABLE notifications(user_id int,actor_id int,type text,message text);`);
    const migration = (marketFulfillmentMigration + legacyCheckoutMigration).replaceAll(
      "CREATE TABLE IF NOT EXISTS",
      "CREATE TEMP TABLE IF NOT EXISTS",
    );
    await c.query("BEGIN");
    await c.query(migration);
    await c.query("ROLLBACK");
    expect(
      (await c.query("select to_regclass('pg_temp.market_fulfillments') as t"))
        .rows[0].t,
    ).toBeNull();
    await c.query(migration);
    await c.query(migration);
    vi.spyOn(pool, "query").mockImplementation(
      c.query.bind(c) as typeof pool.query,
    );
    vi.spyOn(pool, "connect").mockImplementation((async () => ({
      query: c.query.bind(c),
      release() {},
    })) as typeof pool.connect);
    vi.stubEnv("MARKET_PIN_KEY", randomBytes(32).toString("base64"));
    vi.stubEnv("FRONTEND_URL", "https://example.test");
    vi.stubEnv("STRIPE_CONNECT_WEBHOOK_SECRET", "fixture");
    vi.stubEnv("STRIPE_CONNECT_MODE", "test");
    vi.stubEnv("MARKET_DIRECT_CHECKOUT_ENABLED", "true");
    vi.stubEnv("WASABI_PROOF_BUCKET", "private-fixture");
    vi.stubEnv("WASABI_PROOF_PRIVATE_VERIFIED", "true");
    vi.stubEnv("PROOF_RETENTION_DAYS", "1");
    const denied = await send(2, "/settings", { revision: 0, terms }, "PUT");
    expect(denied.data.error).toBe("IDENTITY_REQUIRED");
    expect((await send(2, "/settings")).data.personalEligible).toBe(false);
    // Exercise the actual shared identity reader on the same disposable connection.
    for (const statement of [
      "UPDATE users SET kyc_status='approved' WHERE id=2",
      "INSERT INTO seller_identity_profiles VALUES(2,'verified')",
      "INSERT INTO restaurants VALUES(1,2,'verified')",
      "INSERT INTO restaurant_identity_verifications VALUES(1,2,'verified')",
      "INSERT INTO services_businesses VALUES(1,2,'verified')",
      "INSERT INTO beauty_businesses VALUES(1,2,'verified')",
    ]) {
      await c.query("BEGIN");
      await c.query(statement);
      expect((await send(2, "/settings")).data.personalEligible).toBe(true);
      expect((await send(1, "/settings")).data.personalEligible).toBe(false);
      await c.query("ROLLBACK");
    }
    await c.query("INSERT INTO beauty_businesses VALUES(1,2,'verified')");
    const termsResult = await send(
      2,
      "/settings",
      { revision: 0, terms },
      "PUT",
    );
    expect(termsResult.status).toBe(200);
    expect((await send(1, "/old", {})).status).toBe(409);
    expect((await send(3, "/options/2")).status).toBe(409);
    expect((await send(1, "/admin/monitor")).status).toBe(403);
    const options = await send(1, "/options/2");
    expect(options.data.methods).toEqual([]);
    expect(JSON.stringify(options)).not.toContain("Example");
    const body = {
      key: randomUUID(),
      selection: { ...base, method: "pickup", destination: undefined },
    };
    expect((await send(1, "/quote", body)).data.error).toBe("TAX_UNVERIFIED");
    expect(calculate).not.toHaveBeenCalled();
    await c.query(
      "UPDATE market_jurisdictions SET registration='verified',provider='verified' WHERE country='US'",
    );
    vi.stubEnv(
      "MARKET_APPROVALS",
      JSON.stringify([
        {
          account: "acct_mock",
          pricing: "exclusive",
          country: "US",
          region: "FL",
          liability: "seller",
          revision: 2,
          methods: ["pickup", "personal"],
          buyerFeeCode: "txcd_12345678",
          deliveryCode: "txcd_12345678",
          products: {
            "1": { code: "txcd_12345678", listings: [1], unattended: true },
          },
          validUntil: new Date(Date.now() + 86400000).toISOString(),
          allowVerifiedZero: false,
        },
      ]),
    );
    const config = {
      country: "US",
      region: "FL",
      liability: "seller",
      pricing: "exclusive",
      enabled: true,
      revision: 1,
    };
    expect((await send(2, "/admin/jurisdiction", config, "PUT")).status).toBe(
      403,
    );
    expect((await send(4, "/admin/jurisdiction", config, "PUT")).status).toBe(
      200,
    );
    const optionsPath = "/options/2?items=1";
    expect((await send(1, optionsPath)).data.methods).toEqual([
      "pickup",
      "personal",
    ]);
    await c.query("UPDATE beauty_businesses SET identity_status='rejected'");
    expect((await send(1, optionsPath)).data.methods).toEqual(["pickup"]);
    expect(
      (await send(1, "/quote", { key: randomUUID(), selection: base })).data
        .error,
    ).toBe("IDENTITY_REQUIRED");
    expect(calculate).not.toHaveBeenCalled();
    calculate.mockResolvedValue({
      id: "taxcalc_fixture",
      expires_at: Date.now() / 1000 + 7200,
      currency: "usd",
      tax_amount_inclusive: 0,
      tax_amount_exclusive: 70,
      amount_total: 1100,
      line_items: {
        data: [65, 5].map((amount_tax, index) => ({
          reference: index === 0 ? "listing-1" : "buyer-fee",
          amount: index === 0 ? 1000 : 30,
          amount_tax,
          tax_breakdown: [{ taxability_reason: "standard_rated" }],
        })),
      },
    });
    const quote = await send(1, "/quote", body);
    expect(quote.data).toMatchObject({
      subtotal: 1000,
      buyerFee: 30,
      tax: 70,
      delivery: 0,
      total: 1100,
    });
    const id = quote.data.id;
    expect((await send(1, "/quote", body)).data.id).toBe(id);
    expect(calculate).toHaveBeenCalledOnce();
    expect(calculate.mock.calls[0][0]).toMatchObject({
      expand: ["line_items.data.tax_breakdown"],
    });
    // A pause also covers replay of an already issued quote.
    vi.stubEnv("MARKET_DIRECT_CHECKOUT_ENABLED", undefined);
    expect((await send(1, optionsPath)).data.methods).toEqual([]);
    expect((await send(1, "/quote", body)).data.error).toBe("DIRECT_CHECKOUT_DISABLED");
    expect((await send(1, "/" + id + "/pay", {})).data.error).toBe("DIRECT_CHECKOUT_DISABLED");
    expect(create).not.toHaveBeenCalled();
    vi.stubEnv("MARKET_DIRECT_CHECKOUT_ENABLED", "true");
    create.mockResolvedValue({
      id: "cs_mock",
      url: "https://checkout.stripe.com/mock",
    });
    for (let i = 0; i < 2; i++)
      expect((await send(1, "/" + id + "/pay", {})).status).toBe(200);
    expect(create.mock.calls[0]).toEqual(create.mock.calls[1]);
    expect(create.mock.calls[0][1]).toEqual({
      stripeAccount: "acct_mock",
      idempotencyKey: "market-direct-" + id,
    });
    expect(
      (await c.query("select stock_quantity from listings")).rows[0]
        .stock_quantity,
    ).toBe(3);
    pi.mockResolvedValue({
      id: "pi_mock",
      currency: "usd",
      amount_received: 1100,
      status: "succeeded",
      metadata: { marketOrder: id },
      application_fee_amount: 120,
    });
    const event = {
      created: Math.floor(Date.now() / 1000),
      account: "acct_mock",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_mock",
          payment_intent: "pi_mock",
          currency: "usd",
          amount_total: 1100,
          payment_status: "paid",
          metadata: { marketOrder: id },
        },
      },
    };
    await expect(
      directEvent({ ...event, account: "acct_other" } as never),
    ).rejects.toThrow("MISMATCH");
    const dispute = {
      type: "charge.dispute.created",
      account: "acct_mock",
      data: {
        object: {
          id: "dp_mock",
          payment_intent: "pi_mock",
          status: "needs_response",
        },
      },
    };
    await expect(directEvent(dispute as never)).rejects.toThrow(
      "ORDER_PENDING",
    );
    await directEvent(event as never);
    await directEvent(event as never);
    expect((await c.query("select * from transactions")).rowCount).toBe(1);
    const charge = {
      type: "charge.updated",
      account: "acct_mock",
      data: {
        object: {
          id: "ch_mock",
          metadata: { marketOrder: id },
          payment_intent: "pi_mock",
          paid: true,
          captured: true,
          balance_transaction: {
            id: "bt_mock",
            source: "ch_mock",
            amount: 1100,
            fee: 150,
            net: 950,
            currency: "usd",
            fee_details: [
              { type: "stripe_fee", amount: 30 },
              { type: "application_fee", amount: 120 },
            ],
          },
        },
      },
    };
    await directEvent(charge as never);
    await directEvent(charge as never);
    expect((await send(2, "/orders")).data[0]).toMatchObject({
      sellerNet: 950,
      commission: 90,
    });
    expect((await send(1, "/orders")).data[0].sellerNet).toBeUndefined();
    expect((await send(2, "/" + id + "/pin", {})).status).toBe(403);
    const action = (actor: number, version: number, to: string, extra = {}) =>
      send(actor, "/" + id + "/action", { version, to, ...extra });
    expect((await action(3, 2, "confirmed")).status).toBe(403);
    for (const [i, to] of ["confirmed", "preparing", "ready"].entries())
      expect((await action(2, i + 2, to)).status).toBe(200);
    const pin = (await send(1, "/" + id + "/pin", {})).data.pin;
    expect(pin).toMatch(/^\d{6}$/);
    expect((await action(2, 5, "handover", { pin: "000000" })).data.ok).toBe(
      false,
    );
    expect((await action(2, 5, "handover", { pin })).data.ok).toBe(true);
    expect((await action(2, 5, "handover", { pin })).status).toBe(409);
    expect(
      (await action(1, 6, "report", { reason: "wrong", note: "Wrong product" }))
        .status,
    ).toBe(200);
    expect(
      (
        await send(4, "/admin/" + id + "/review", {
          version: 7,
          decision: "refund_pending",
          note: "Review",
        })
      ).status,
    ).toBe(200);
    const refund = (rid: string, amount: number) =>
      directEvent({
        type: "refund.updated",
        account: "acct_mock",
        data: {
          object: {
            id: rid,
            amount,
            currency: "usd",
            payment_intent: "pi_mock",
            status: "succeeded",
          },
        },
      } as never);
    reverse.mockResolvedValue({ id: "rev_mock" });
    await refund("re_1", 200);
    await refund("re_1", 200);
    expect(reverse).not.toHaveBeenCalled();
    await refund("re_2", 900);
    await refund("re_2", 900);
    expect(reverse).toHaveBeenCalledOnce();
    expect(
      (await send(4, "/admin/monitor")).data.tax.find(
        (j: any) => j.country === "US",
      ),
    ).toMatchObject({ collected: "70", refunded: "70", net: "0" });

    const report =
      "/admin/tax-records?from=" +
      new Date(Date.now() - 3600000).toISOString() +
      "&to=" +
      new Date(Date.now() + 3600000).toISOString();
    expect((await send(1, report)).status).toBe(403);
    const records = (await send(4, report)).data.records;
    expect(records.map((r: any) => r.gross)).toEqual([1100, -200, -900]);
    expect(JSON.stringify(records)).not.toContain("Example");
    // Second paid order, using a real multipart upload and JPEG transcoder.
    const other = randomUUID();
    await c.query(
      `INSERT INTO market_fulfillments(id,buyer,seller,country,region,currency,method,snapshot,account,request_key,status,payment,tax_calculation,total_minor,tax_minor)
 SELECT $1,buyer,seller,country,region,currency,'personal',snapshot,account,'personal','out','paid','calc2',total_minor,tax_minor FROM market_fulfillments WHERE id=$2`,
      [other, id],
    );
    const jpeg = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=white:s=48x48",
      "-frames:v",
      "1",
      "-threads",
      "1",
      "-f",
      "mjpeg",
      "pipe:1",
    ]);
    const photo = () => {
      const form = new FormData();
      form.append("version", "1");
      form.append("confirmed", "true");
      form.append(
        "photo",
        new Blob([jpeg], { type: "image/jpeg" }),
        "fixture.jpg",
      );
      return form;
    };
    expect((await send(2, "/" + other + "/photo", photo())).status).toBe(403);
    expect(upload).not.toHaveBeenCalled();
    await c.query(
      "UPDATE market_fulfillments SET snapshot=jsonb_set(snapshot,'{selection,unattended}','true') WHERE id=$1",
      [other],
    );
    expect((await send(1, "/" + other + "/photo", photo())).status).toBe(403);
    expect((await send(2, "/" + other + "/photo", photo())).data.error).toBe(
      "IDENTITY_REQUIRED",
    );
    expect(upload).not.toHaveBeenCalled();
    await c.query("UPDATE users SET kyc_status='approved' WHERE id=2");
    expect((await send(2, "/" + other + "/photo", photo())).status).toBe(200);
    expect(upload).toHaveBeenCalledOnce();
    expect(upload.mock.calls[0][0].input).toMatchObject({
      ACL: "private",
      IfNoneMatch: "*",
      ContentType: "image/jpeg",
    });
    expect((await send(2, "/" + other + "/photo", photo())).status).toBe(403);
    expect((await send(3, "/" + other + "/evidence")).status).toBe(403);
    const evidence = await send(1, "/" + other + "/evidence");
    expect(evidence.status).toBe(200);
    const signed = new URL(evidence.data.url);
    expect(signed.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(signed.searchParams.has("X-Amz-Signature")).toBe(true);
    expect(signed.pathname.endsWith(upload.mock.calls[0][0].input.Key)).toBe(true);
    expect(signed.searchParams.get("response-cache-control")).toBe("private, no-store");
    expect(
      (
        await send(1, "/" + other + "/action", {
          version: 2,
          to: "report",
          reason: "fraud",
          note: "Review photo",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await send(4, "/admin/" + other + "/review", {
          version: 3,
          decision: "refund_pending",
          note: "Verify with provider",
        })
      ).status,
    ).toBe(200);
    await c.query(
      "UPDATE market_fulfillments SET status='failed',refund='none',dispute='none' WHERE id=$1",
      [other],
    );
    expect(
      (
        await send(1, "/" + other + "/action", {
          version: 4,
          to: "report",
          reason: "cancel",
          note: "Pickup failed",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await send(4, "/admin/" + other + "/review", {
          version: 5,
          decision: "cancel",
          note: "Review refund",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await c.query(
          "SELECT status,refund FROM market_fulfillments WHERE id=$1",
          [other],
        )
      ).rows[0],
    ).toEqual({ status: "cancelled", refund: "pending" });
    await directEvent(dispute as never);
    expect(
      (
        await c.query("SELECT dispute FROM market_fulfillments WHERE id=$1", [
          id,
        ])
      ).rows[0].dispute,
    ).toBe("open");
    const shipment = randomUUID();
    await c.query(
      `INSERT INTO market_fulfillments(id,buyer,seller,country,region,currency,method,snapshot,account,request_key,status,payment,tax_calculation,total_minor,tax_minor)
 SELECT $1,buyer,seller,country,region,currency,'carrier',snapshot,account,'carrier','preparing','paid','calc3',total_minor,tax_minor FROM market_fulfillments WHERE id=$2`,
      [shipment, id],
    );
    const path = "/" + shipment + "/action";
    expect(
      (
        await send(2, path, {
          version: 1,
          to: "shipped",
          number: "1ZA12345",
          carrier: "UPS",
          eta: new Date(Date.now() + 86400000).toISOString(),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await c.query("SELECT status FROM market_fulfillments WHERE id=$1", [
          shipment,
        ])
      ).rows[0].status,
    ).toBe("shipped");
    expect((await send(2, path, { version: 2, to: "received" })).status).toBe(
      403,
    );
    expect((await send(1, path, { version: 2, to: "received" })).status).toBe(
      200,
    );
  } finally {
    vi.restoreAllMocks();
    server.close();
    c.release(true);
  }
}, 30000);

it("retains eligible sellers, handles four locales and invalidates totals on address changes", async () => {
  const { controller, label } =
    await import("../../../../lib/finance/fulfillment");
  for (const lang of ["en", "ht", "fr", "es"]) {
    const call = vi.fn(async (path: string, method?: string, body?: any) => {
      if (path.includes("/options/9")) throw Error("country");
      if (path.startsWith("/options"))
        return {
          key: randomUUID(),
          titles: { 1: "Item" },
          methods: ["personal"],
          areas: ["FL/Miami"],
          country: "US",
          proof: true,
        };
      expect(body.selection.unattended).toBe(false);
      return {
        id: "example",
        delivery: 150,
        subtotal: 1000,
        buyerFee: 30,
        tax: 80,
        total: 1260,
        pricing: "exclusive",
      };
    });
    const state = controller(
      "checkout",
      [
        { sellerId: 2, listingId: 1 },
        { sellerId: 9, listingId: 3 },
      ],
      lang,
      call,
      vi.fn(),
      vi.fn(),
      false,
    );
    await state.refresh();
    const fields = () => state.sections()[0]!.fields;
    const by = (key: string) =>
      fields().find((f) => f.label === label(lang, key));
    expect(state.sections()[1]!.fields.at(-1)?.label).toBe(
      label(lang, "unavailable"),
    );
    by("personal")!.press!();
    expect(by("unattended")?.value).toBe(false);
    for (const [name, value] of Object.entries(location))
      by(name)?.set?.(value);
    await by("quote")!.press!();
    expect(by("pay")).toBeDefined();
    by("street")!.set!("New address");
    expect(by("pay")).toBeUndefined();
  }
});
