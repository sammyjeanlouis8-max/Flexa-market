import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { generateToken } from "../lib/auth";
import router from "../routes/userAddresses";
import { suggestDeliveryAddresses } from "../lib/deliveryAddressSuggestions";

// Keep the actual JWT/auth middleware and Express route; only database lookup and external
// provider are mocked. All traffic in this suite is local loopback.
vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return { ...actual, db: { select: () => ({ from: () => ({ where: async () => [{ id: 42, isBanned: false }] }) }) } };
});
vi.mock("../lib/deliveryAddressSuggestions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/deliveryAddressSuggestions")>();
  return { ...actual, suggestDeliveryAddresses: vi.fn().mockResolvedValue([]) };
});
let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api", router);
  server = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/me/addresses/suggestions`;
});
afterAll(async () => { if (server) await new Promise<void>(resolve => server.close(() => resolve())); });
const request = (token: string | null, body: unknown) => fetch(base, {
  method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
  body: JSON.stringify(body),
});
describe("authenticated address suggestion route", () => {
  const body = { q:"100 Main", country:"USA" };
  it("rejects absent and forged tokens without provider request", async () => {
    expect((await request(null, body)).status).toBe(401);
    expect((await request("forged", body)).status).toBe(401);
    expect(suggestDeliveryAddresses).not.toHaveBeenCalled();
  });
  it("rejects invalid country or query; authenticated requests are private/no store", async () => {
    const token = generateToken(42);
    expect((await request(token, { q:"ab", country:"USA" })).status).toBe(400);
    const result = await request(token, body);
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.json()).toEqual({ results:[] });
  });
  it("limits provider calls per authenticated user; returns generic error on provider failure", async () => {
    const token = generateToken(42);
    vi.mocked(suggestDeliveryAddresses).mockRejectedValueOnce(new Error("sensitive secret"));
    const response = await request(token, body); expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "ADDRESS_SEARCH_UNAVAILABLE" });
    let limited = false;
    for (let i=0; i<22; i++) {
      const res = await request(token, body);
      if (res.status === 429) { limited = true; break; }
    }
    expect(limited).toBe(true);
  });
});
