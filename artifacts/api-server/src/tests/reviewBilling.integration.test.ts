import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import subscriptions from "../routes/subscription";

// Synthetic provider events and local accounts only. No requests to any store.
describe.runIf(process.env.FLEXA_LOCAL_PRIVACY_TEST === "1")("review account billing", () => {
  afterEach(() => vi.unstubAllEnvs());
  it.each(["ios", "android"])("checks %s sandbox access, replay and expiry", async (platform) => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    const android = platform === "android";
    const secret = randomUUID();
    const original = randomUUID();
    const start = Date.now();
    vi.stubEnv(android ? "REVENUECAT_ANDROID_WEBHOOK_AUTH" : "REVENUECAT_WEBHOOK_AUTH", secret);
    await pool.query(`CREATE TABLE IF NOT EXISTS revenuecat_webhook_events (
      event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, original_transaction_id TEXT,
      event_at TIMESTAMPTZ, received_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    const { rows: [account] } = await pool.query(
      "INSERT INTO users(name, email, password_hash) VALUES ('Review', $1, $2) RETURNING id",
      [randomUUID() + "@example.invalid", randomUUID()],
    );
    const uid = Number(account.id);
    const app = express().use(express.json()).use(subscriptions);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw Error("Missing test port");
      const base = "http://127.0.0.1:" + address.port + "/subscription/";
      const send = async (type: string, sequence: number) => {
        const response = await fetch(base + (android ? "revenuecat/android/webhook" : "revenuecat/webhook"), {
          method: "POST",
          headers: { Authorization: secret, "Content-Type": "application/json" },
          body: JSON.stringify({ event: {
            id: original + "-" + sequence, type, original_transaction_id: original,
            app_user_id: String(uid), environment: "SANDBOX", event_timestamp_ms: start + sequence,
            expiration_at_ms: start + 3600000,
            ...(android ? { app_id: "app29f5b3dabd", store: "PLAY_STORE", product_id: "flexa_basic_monthly:monthly" }
              : { store: "APP_STORE", product_id: "com.flexamarket.mobile.subscription.basic.monthly" }),
          } }),
        });
        expect(response.status).toBe(200);
        return response.json();
      };
      const status = async () => (await fetch(base + "native/purchase-status?plan=native_basic", {
        headers: { Authorization: "Bearer " + generateToken(uid) },
      })).json();
      vi.stubEnv("REVENUECAT_SANDBOX_USER_IDS", "");
      expect(await send("INITIAL_PURCHASE", 1)).toMatchObject({ ignored: "sandbox_account_not_enabled" });
      expect(await status()).toMatchObject({ active: false });
      vi.stubEnv("REVENUECAT_SANDBOX_USER_IDS", String(uid));
      expect(await send("INITIAL_PURCHASE", 1)).toMatchObject({ hasAccess: true });
      expect(await send("INITIAL_PURCHASE", 1)).toMatchObject({ duplicate: true });
      expect(await status()).toMatchObject({ active: true, plan: "native_basic" });
      expect(await send("RENEWAL", 2)).toMatchObject({ hasAccess: true });
      expect(await send("CANCELLATION", 3)).toMatchObject({ hasAccess: true });
      expect(await send("EXPIRATION", 4)).toMatchObject({ hasAccess: false });
      expect(await status()).toMatchObject({ active: false });
      const saved = await pool.query("SELECT amount_usd, original_transaction_id FROM vendor_subscriptions WHERE user_id=$1", [uid]);
      expect(saved.rows).toEqual([{ amount_usd: 0, original_transaction_id: "sandbox:" + original }]);
    } finally {
      server.close();
    }
  }, 30000);
});
