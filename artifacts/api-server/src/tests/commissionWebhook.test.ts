import { readFileSync } from "node:fs";
import { it, expect, vi } from "vitest";
import { pool } from "@workspace/db";
import Stripe from "stripe";
import type { Request, Response } from "express";
import { commissionMigration } from "../lib/commissionMigration";
import { stripeWebhookHandler } from "../routes/stripeCheckout";

vi.mock("../lib/stripeClient", async () => {
  const { default: SDK } = await import("stripe");
  return {
    getStripeClient: async () => new SDK("sk_test_offline_fixture"),
    getStripeWebhookSecret: async () => "whsec_local_fixture",
    getStripePublishableKey: vi.fn(),
  };
});

it("rejects forged charges and records a signed test event once across retries", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE TEMP TABLE users(id int primary key)");
    await client.query(
      commissionMigration.replaceAll(
        "CREATE TABLE IF NOT EXISTS",
        "CREATE TEMP TABLE",
      ),
    );
    await client.query(`CREATE TEMP TABLE stripe_webhook_events(
 id serial primary key,stripe_event_id text unique,event_type text,livemode boolean,provider_created_at timestamptz,
 object_reference text,related_references text[],event_payload jsonb,lease_expires_at timestamptz,
 attempt_count int default 1,processing_status text default 'processing',processed_at timestamptz,last_error text)`);
    vi.spyOn(pool, "query").mockImplementation(
      client.query.bind(client) as typeof pool.query,
    );
    const event = {
      id: "evt_local",
      type: "charge.updated",
      livemode: false,
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "ch_fixture",
          captured: true,
          paid: true,
          payment_intent: "pi_fixture",
          balance_transaction: {
            id: "txn_fixture",
            source: "ch_fixture",
            currency: "usd",
            fee: 39,
          },
        },
      },
    };
    const payload = JSON.stringify(event);
    const signature = new Stripe(
      "sk_test_offline_fixture",
    ).webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_local_fixture",
    });
    const send = async (
      raw: string,
      header = signature,
      path = "/api/stripe/webhook",
    ) => {
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await stripeWebhookHandler(
        {
          path,
          headers: { "stripe-signature": header },
          body: Buffer.from(raw),
        } as Request,
        res as unknown as Response,
      );
      return res;
    };
    expect((await send(payload + " ")).status).toHaveBeenCalledWith(400);
    expect(
      (await client.query("SELECT * FROM stripe_webhook_events")).rowCount,
    ).toBe(0);
    expect((await send(payload)).json).toHaveBeenCalledWith({ received: true });
    expect((await send(payload)).json).toHaveBeenCalledWith({
      received: true,
      duplicate: true,
    });
    expect(
      (await client.query("SELECT fee FROM stripe_charge_fees")).rows,
    ).toEqual([{ fee: 39 }]);

    const sdk = new Stripe("sk_test_offline_fixture");
    const deliver = async (
      id: string,
      type: string,
      object: object,
      account?: string,
    ) => {
      const raw = JSON.stringify({
        ...event,
        id,
        type,
        account,
        data: { object },
      });
      const header = sdk.webhooks.generateTestHeaderString({
        payload: raw,
        secret: "whsec_local_fixture",
      });
      expect((await send(raw, header)).json).toHaveBeenCalledWith({
        received: true,
      });
      expect((await send(raw, header)).json).toHaveBeenCalledWith({
        received: true,
        duplicate: true,
      });
    };
    const payout = { id: "po_local", currency: "usd", amount: 425 };
    await deliver("evt_failed", "payout.failed", payout, "acct_local");
    await deliver("evt_paid", "payout.paid", payout, "acct_local");
    const transfer = {
      id: "tr_local",
      currency: "usd",
      amount: 500,
      destination: "acct_local",
    };
    await deliver("evt_transfer", "transfer.created", {
      ...transfer,
      amount_reversed: 0,
    });
    const query = readFileSync(
      new URL(
        "../../../../scripts/qa/connect-reconciliation.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await deliver("evt_partial", "transfer.reversed", {
      ...transfer,
      amount_reversed: 75,
    });
    expect((await client.query(query)).rows).toContainEqual(
      expect.objectContaining({
        object_reference: "tr_local",
        observed_status: "partially_reversed",
        reversed_minor: "75",
      }),
    );
    await deliver("evt_full", "transfer.reversed", {
      ...transfer,
      amount_reversed: 500,
    });
    await deliver("evt_late", "transfer.reversed", {
      ...transfer,
      amount_reversed: 75,
    });
    const summary = await client.query(query);
    expect(summary.rows).toHaveLength(2);
    expect(summary.rows).toContainEqual(
      expect.objectContaining({
        origin: "acct_local",
        object_reference: "po_local",
        currency: "USD",
        observed_status: "failed",
        amount_minor: "425",
        livemode: false,
      }),
    );
    expect(summary.rows).toContainEqual(
      expect.objectContaining({
        seller_account: "acct_local",
        object_reference: "tr_local",
        observed_status: "reversed",
        reversed_minor: "500",
      }),
    );

    const connected = "/api/stripe/connect/webhook";
    const secret = "connected-local-fixture";
    vi.stubEnv("STRIPE_CONNECT_MODE", "test");
    vi.stubEnv("STRIPE_CONNECT_WEBHOOK_SECRET", secret);
    expect(
      (await send(payload, signature, connected)).status,
    ).toHaveBeenCalledWith(400);
    for (const alias of [connected + "/", connected.toUpperCase()]) {
      expect((await send(payload, signature, alias)).status).toHaveBeenCalledWith(400);
    }
    const misplaced = JSON.stringify({ ...event, id: "evt_scoped", account: "acct_local" });
    const platformHeader = sdk.webhooks.generateTestHeaderString({
      payload: misplaced,
      secret: "whsec_local_fixture",
    });
    expect((await send(misplaced, platformHeader)).status).toHaveBeenCalledWith(400);
    expect((await client.query(
      "SELECT id FROM stripe_webhook_events WHERE stripe_event_id='evt_scoped'",
    )).rowCount).toBe(0);
    const scoped = async (account?: string, livemode = false, path = connected) => {
      const raw = JSON.stringify({
        ...event,
        account,
        livemode,
        id: "evt_scoped",
      });
      const header = sdk.webhooks.generateTestHeaderString({
        payload: raw,
        secret,
      });
      return send(raw, header, path);
    };
    expect((await scoped()).status).toHaveBeenCalledWith(400);
    expect((await scoped("acct_local", true)).status).toHaveBeenCalledWith(400);
    expect((await scoped("acct_local")).json).toHaveBeenCalledWith({
      received: true,
    });
    expect((await scoped("acct_local")).json).toHaveBeenCalledWith({
      received: true,
      duplicate: true,
    });
    for (const alias of [connected + "/", connected.toUpperCase()]) {
      expect((await scoped("acct_local", false, alias)).json).toHaveBeenCalledWith({
        received: true,
        duplicate: true,
      });
    }
    expect(
      (await client.query("SELECT fee FROM stripe_charge_fees")).rows,
    ).toEqual([{ fee: 39 }]);
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await client.query("ROLLBACK");
    client.release(true);
  }
}, 20000);
