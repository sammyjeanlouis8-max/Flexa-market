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
    const send = async (raw: string) => {
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await stripeWebhookHandler(
        {
          headers: { "stripe-signature": signature },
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
  } finally {
    vi.restoreAllMocks();
    await client.query("ROLLBACK");
    client.release(true);
  }
}, 20000);
