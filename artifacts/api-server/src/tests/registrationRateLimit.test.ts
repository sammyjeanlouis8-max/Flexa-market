import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { createRegistrationLimiters } from "../lib/registrationRateLimit";

async function withRegistrationServer(run: (post: (email: string, ip?: string, deviceId?: string) => Promise<Response>, get: () => Promise<Response>) => Promise<void>) {
  const app = express();
  // A loopback-only fixture simulates one trusted reverse proxy.
  app.set("trust proxy", 1);
  app.use(express.json());
  app.post("/auth/register", ...createRegistrationLimiters(), (_req, res) => { res.status(201).json({ ok: true }); });
  app.get("/auth/register", (_req, res) => { res.sendStatus(405); });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth/register`;
    const post = (email: string, ip = "192.0.2.10", deviceId = "qa-device-001") => fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
      body: JSON.stringify({ email, deviceId }),
    });
    const get = () => fetch(url, { headers: { "X-Forwarded-For": "192.0.2.10" } });
    await run(post, get);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

describe("registration fairness without weakening the network ceiling", () => {
  it("blocks repeated normalized identity attempts without starving another user", async () => {
    await withRegistrationServer(async (post) => {
      for (let i = 0; i < 5; i++) expect((await post("first@example.invalid")).status).toBe(201);
      for (let i = 0; i < 8; i++) {
        const blocked = await post(" FIRST@EXAMPLE.INVALID ", "192.0.2.10", `changed-device-${i}`);
        expect(blocked.status).toBe(429);
        const data = await blocked.json();
        expect(data.code).toBe("REGISTRATION_RATE_LIMITED");
        expect(data.retryAfterSeconds).toBeGreaterThan(0);
        expect(data.retryAfterSeconds).toBeLessThanOrEqual(3600);
        expect(Number(blocked.headers.get("retry-after"))).toBe(data.retryAfterSeconds);
      }
      for (let i = 0; i < 5; i++) expect((await post(`other-${i}@example.invalid`)).status).toBe(201);
      expect((await post("over-network@example.invalid")).status).toBe(429);
    });
  });
  it("retains the hard network limit even with unique device IDs and emails", async () => {
    await withRegistrationServer(async (post) => {
      for (let i = 0; i < 10; i++) expect((await post(`person-${i}@example.invalid`, "192.0.2.10", `device-${i}`)).status).toBe(201);
      expect((await post("eleventh@example.invalid")).status).toBe(429);
      expect((await post("eleventh@example.invalid", "192.0.2.11")).status).toBe(201);
    });
  });
  it("does not consume registration quota on non-POST paths", async () => {
    await withRegistrationServer(async (post, get) => {
      for (let i = 0; i < 15; i++) expect((await get()).status).toBe(405);
      for (let i = 0; i < 10; i++) expect((await post(`get-isolated-${i}@example.invalid`)).status).toBe(201);
      expect((await post("over@example.invalid")).status).toBe(429);
    });
  });
  it("keeps separate IPv6 /56 groups while rotating addresses within one group cannot bypass the network limit", async () => {
    await withRegistrationServer(async (post) => {
      for (let i = 0; i < 10; i++) expect((await post(`v6-${i}@example.invalid`, `2001:db8:abcd:1200::${i + 1}`)).status).toBe(201);
      expect((await post("v6-extra@example.invalid", "2001:db8:abcd:12ff::1")).status).toBe(429);
      expect((await post("v6-extra@example.invalid", "2001:db8:abcd:1300::1")).status).toBe(201);
    });
  });
});
