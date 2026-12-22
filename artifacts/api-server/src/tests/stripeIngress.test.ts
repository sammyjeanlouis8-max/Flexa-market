import { randomBytes } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import Stripe from "stripe";
import { afterEach, expect, it, vi } from "vitest";
import { db } from "@workspace/db";
import app from "../app";
import * as clients from "../lib/stripeClient";
import { logger } from "../lib/logger";

afterEach(() => { vi.restoreAllMocks(); });

it("checks Stripe raw bytes and timestamp before persistence and acknowledges processed duplicates", async () => {
  const secret = randomBytes(32).toString("hex");
  vi.spyOn(clients, "getStripeWebhookSecret").mockResolvedValue(secret);
  vi.spyOn(clients, "getStripeClient").mockResolvedValue({ webhooks: Stripe.webhooks } as Stripe);
  const log = vi.spyOn(logger, "error").mockImplementation(() => {});
  const execute = vi.spyOn(db, "execute").mockRejectedValue(new Error("unexpected database operation"));
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/stripe/webhook";
    const timestamp = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({ id: "evt_local", type: "payment_intent.succeeded",
      created: timestamp, livemode: false, data: { object: { id: "pi_local" } } }, null, 2);
    const sign = (time: number) => Stripe.webhooks.generateTestHeaderString({ payload, secret, timestamp: time });
    const send = (body: string, signature: string) => fetch(url, { method: "POST", body,
      headers: { "Content-Type": "application/json", "Stripe-Signature": signature } });
    for (const response of [await send(payload + " ", sign(timestamp)), await send(payload, sign(timestamp - 600))]) {
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "Webhook signature verification failed" });
    }
    expect(log.mock.calls).toEqual(Array(2).fill(["Stripe webhook signature validation failed"]));
    expect(execute).not.toHaveBeenCalled();
    execute.mockResolvedValueOnce({ rows: [] } as never).mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [{ processing_status: "processed" }] } as never);
    const duplicate = await send(payload, sign(timestamp));
    expect(duplicate.status).toBe(200);
    expect(await duplicate.json()).toEqual({ received: true, duplicate: true });
    expect(execute).toHaveBeenCalledTimes(3);
  } finally {
    server.close();
  }
});
