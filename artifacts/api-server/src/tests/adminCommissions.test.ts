import { commissionMigration } from "../lib/commissionMigration";
import { once } from "node:events";
import express from "express";
import { expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import {
  activeRates,
  recordChargeFee,
  beautyPolicy,
} from "../lib/commissionRules";
import { calculateStripeMarketplaceAmounts } from "../lib/commission";
import { calculateBeautyPayment } from "../lib/beautyPaymentPolicy";
import router from "../routes/adminCommissions";

it("authorizes, snapshots, rejects stale saves and deduplicates charge fees", async () => {
  const client = await pool.connect();
  const app = express();
  app.use(
    express.json(),
    (req, _res, next) => {
      // Supply the same preloaded user shape as profileCompletionGuard.
      req.userId = 1;
      req.user = {
        id: 1,
        role: req.header("x-test-role"),
      } as Express.Request["user"];
      next();
    },
    router,
  );
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("No test address");
    await client.query("BEGIN");
    await client.query(
      "CREATE TEMP TABLE users(id integer PRIMARY KEY); INSERT INTO users VALUES(1)",
    );
    const migration = commissionMigration.replaceAll(
      "CREATE TABLE IF NOT EXISTS",
      "CREATE TEMP TABLE IF NOT EXISTS",
    );
    await client.query("SAVEPOINT before_finance");
    await client.query(migration);
    await client.query("ROLLBACK TO before_finance");
    const rolledBack = await client.query(
      "SELECT to_regclass('pg_temp.commission_revisions') AS revisions, to_regclass('pg_temp.stripe_charge_fees') AS fees",
    );
    expect(rolledBack.rows[0]).toEqual({ revisions: null, fees: null });
    await client.query(migration);
    await client.query(migration);
    vi.spyOn(pool, "query").mockImplementation(
      client.query.bind(client) as typeof pool.query,
    );
    const request = (role: string, body?: unknown) =>
      fetch("http://127.0.0.1:" + addr.port + "/admin/commissions", {
        method: body ? "PUT" : "GET",
        headers: {
          "content-type": "application/json",
          "x-test-role": role,
          authorization: role ? "Bearer " + generateToken(1) : "",
        },
        body: JSON.stringify(body),
      });
    const rule = { scope: "market_pro", enabled: true, version: 0, bps: 1250 };
    expect((await request("")).status).toBe(401);
    for (const role of ["user", "admin", "moderator", "support"]) {
      expect((await request(role)).status).toBe(403);
      expect((await request(role, rule)).status).toBe(403);
    }
    for (const patch of [
      { bps: -1 },
      { bps: 1.5 },
      { bps: 10001 },
      { scope: "music" },
      { actor: 3 },
      { enabled: "false" },
    ])
      expect((await request("superadmin", { ...rule, ...patch })).status).toBe(
        400,
      );
    expect((await request("superadmin", rule)).status).toBe(200);
    expect((await request("superadmin", rule)).status).toBe(409);
    const snapshot = calculateStripeMarketplaceAmounts(
      10,
      2,
      true,
      (await activeRates()).market_pro,
    );
    expect(snapshot.sellerEarningsCents).toBe(875);
    expect(
      (await request("superadmin", { ...rule, version: 1, enabled: false }))
        .status,
    ).toBe(200);
    expect((await activeRates()).market_pro).toBeUndefined();
    expect(snapshot.sellerFeeCents).toBe(125);
    expect(
      (await request("superadmin", { ...rule, scope: "beauty_full", bps: 0 }))
        .status,
    ).toBe(200);
    expect(
      calculateBeautyPayment(1234, "full", await beautyPolicy()).flexaFeeMinor,
    ).toBe(0);
    const charge = {
      paid: true,
      captured: true,
      id: "ch_test",
      payment_intent: "pi_test",
      balance_transaction: {
        source: "ch_test",
        id: "txn_test",
        fee: 31,
        currency: "usd",
      },
    } as Stripe.Charge;
    const getClient = vi.fn();
    await recordChargeFee(charge, getClient);
    await recordChargeFee(charge, getClient);
    expect(getClient).not.toHaveBeenCalled();
    expect(
      (await client.query("select * from stripe_charge_fees")).rowCount,
    ).toBe(1);
    await client.query(`CREATE TEMP TABLE transactions(id integer, created_at timestamptz, stripe_payment_intent_id text, amount real,commission_amount real,seller_earnings real,commission_rate real,payment_status text,type text,payment_method text,currency text);
 INSERT INTO transactions VALUES(1,now(),'pi_test',10,1.25,8.75,0.125,'partially_refunded','purchase','stripe','USD');
 CREATE TEMP TABLE stripe_refund_ledger(transaction_id integer,provider_status text,currency text,amount_cents integer);
 INSERT INTO stripe_refund_ledger VALUES(1,'succeeded','USD',100),(1,'failed','USD',200);
 CREATE TEMP TABLE beauty_appointments(id integer,created_at timestamptz,stripe_payment_intent_id text,payment_mode text,deposit_minor_snapshot int,total_minor int,flexa_fee_minor_snapshot int,commission_policy_snapshot jsonb,payment_status text,currency text)`);
    const response = await request("superadmin");
    expect(response.status).toBe(200);
    const report = await response.json();
    expect(report.transactions[0]).toMatchObject({
      sales: 1000,
      seller: 875,
      fee: 31,
      commission: 125,
      refunds: 100,
      bps: 1250,
    });
    expect(report.history).toHaveLength(3);
    const revisions = await client.query(
      "SELECT version,actor,bps,enabled FROM commission_revisions WHERE scope='market_pro' ORDER BY version",
    );
    expect(revisions.rows).toEqual([
      { version: 1, actor: 1, bps: 1250, enabled: true },
      { version: 2, actor: 1, bps: 1250, enabled: false },
    ]);
    await client.query(`INSERT INTO stripe_refund_ledger VALUES (1,'succeeded','USD',900),(1,'pending','USD',500);
      UPDATE transactions SET payment_status='refunded' WHERE id=1`);
    const full = await (await request("superadmin")).json();
    expect(full.transactions[0]).toMatchObject({
      refunds: 1000,
      bps: 1250,
      commission: 125,
      seller: 875,
      fee: 31,
    });
  } finally {
    vi.restoreAllMocks();
    server.close();
    await client.query("ROLLBACK");
    client.release(true);
  }
}, 20000);
