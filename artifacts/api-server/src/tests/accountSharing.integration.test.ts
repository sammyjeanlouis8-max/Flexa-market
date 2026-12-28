import { expect, it, vi } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import auth from "../routes/auth";

// Keep the actual registration and login routes + real PostgreSQL, but no
// outbound welcome emails or IP reputation lookup in this isolated test.
vi.mock("../lib/email", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/email")>(),
  sendEmail: vi.fn(async () => true),
}));
vi.mock("../lib/fraudEngine", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/fraudEngine")>(),
  assessLogin: vi.fn(async () => undefined),
}));

it.runIf(process.env.FLEXA_ACCOUNT_SHARING_DB_TEST === "1")(
  "allows distinct iPhone, Android and web accounts on one device/network, preserves the actual account ban",
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    expect([url.hostname, url.pathname]).toEqual(["127.0.0.1", "/flexa_qa"]);
    const app = express();
    // Test-only loopback proxy: keep the synthetic IP isolated from other tests.
    app.set("trust proxy", "loopback");
    const server = app.use(express.json()).use(auth).listen(0, "127.0.0.1");
    await once(server, "listening");
    const runId = randomUUID();
    const deviceId = "shared-test-device-" + runId;
    const password = "Qa-" + randomUUID();
    const emailPrefix = "sharing-" + runId + "-";
    const ids: number[] = [];
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("No local listener");
    const base = "http://127.0.0.1:" + addr.port + "/auth";
    const clients = [
      ["iphone", "FlexaMarket/1.0 (iPhone; iOS)"],
      ["android", "FlexaMarket/1.0 (Android)"],
      ["web", "Mozilla/5.0 (Browser)"],
    ] as const;
    const headers = (agent: string) => ({
      "Content-Type": "application/json",
      "User-Agent": agent,
      "X-Forwarded-For": "192.0.2.183",
    });
    const post = (path: string, body: object, agent: string) => fetch(base + path, {
      method: "POST", headers: headers(agent), body: JSON.stringify(body),
    });
    const register = async (suffix: string, agent: string) => {
      const email = emailPrefix + suffix + "@example.invalid";
      const response = await post("/register", {
        name: "QA Shared " + suffix, email, password, country: "Haiti",
        deviceId, eulaAccepted: true,
      }, agent);
      expect(response.status).toBe(201);
      const data = await response.json();
      ids.push(data.user.id);
      expect(data.user).toMatchObject({ email, isBanned: false, isRestricted: false });
      expect(data.token).toBeTruthy();
      return data;
    };
    try {
      const accounts = [];
      for (const [platform, agent] of clients) {
        const account = await register(platform, agent);
        expect(account.flagged).toBe(false);
        accounts.push(account);
      }
      expect(new Set(ids).size).toBe(3);
      const [iphone, android, web] = accounts;
      // Simulate an explicit decision concerning just one test account.
      await pool.query("UPDATE users SET is_banned = true WHERE id = $1", [iphone.user.id]);
      expect((await post("/login", { email: iphone.user.email, password, deviceId, eulaAccepted: true }, clients[0][1])).status).toBe(403);
      for (const [index, account] of [android, web].entries()) {
        const response = await post("/login", { email: account.user.email, password, deviceId, eulaAccepted: true }, clients[index + 1][1]);
        expect(response.status).toBe(200);
        expect((await response.json()).user.id).toBe(account.user.id);
      }
      const newAccount = await register("new-owner", clients[0][1]);
      expect(newAccount.flagged).toBe(true);
      expect(newAccount.user.flagReason).toContain("human review required");
      const me = await fetch(base + "/me", { headers: { Authorization: "Bearer " + newAccount.token } });
      expect(me.status).toBe(200);
      const duplicate = await post("/register", {
        name: "Duplicate", email: android.user.email, password, country: "Haiti", deviceId, eulaAccepted: true,
      }, clients[1][1]);
      expect(duplicate.status).toBe(409);
      const rows = await pool.query("SELECT id, is_banned, is_restricted FROM users WHERE id = ANY($1::int[])", [ids]);
      expect(rows.rows.filter(row => row.is_banned).map(row => row.id)).toEqual([iphone.user.id]);
      expect(rows.rows.every(row => row.is_restricted === false)).toBe(true);
    } finally {
      server.close();
      // The test is allowed only on the disposable CI database.
      const created = await pool.query("SELECT id FROM users WHERE email LIKE $1", [emailPrefix + "%@example.invalid"]);
      const cleanupIds = created.rows.map(row => row.id);
      await pool.query("DELETE FROM login_logs WHERE user_id = ANY($1::int[])", [cleanupIds]);
      await pool.query("DELETE FROM users WHERE id = ANY($1::int[])", [cleanupIds]);
    }
  }, 30000,
);
