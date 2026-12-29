import express from "express";
import cors from "cors";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { apiSecurityHeaders } from "../middlewares/apiSecurityHeaders";

let server: Server;
let origin: string;
beforeAll(async () => {
  const app = express();
  app.use("/api", apiSecurityHeaders);
  app.post("/api/raw", express.raw({ type: "application/json" }), (req, res) => res.json({ raw: req.body.toString("utf8") }));
  app.use(cors());
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/media", (_req, res) => {
    res.status(206).set("Content-Range", "bytes 0-2/5").type("video/mp4").send(Buffer.from([1, 2, 3]));
  });
  await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Fixture server not bound");
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
});

describe("API Helmet rollout", () => {
  it("applies response hardening without an enforced CSP or cross-origin restrictions", async () => {
    const res = await fetch(origin + "/api/health", { headers: { Origin: "https://flexamarket.com" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-powered-by")).toBeNull();
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("cross-origin-resource-policy")).toBeNull();
    expect(res.headers.get("cross-origin-opener-policy")).toBeNull();
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });
  it("preserves signed-webhook raw body bytes", async () => {
    const raw = '{ "test": 1 }';
    const res = await fetch(origin + "/api/raw", { method: "POST", body: raw, headers: { "Content-Type": "application/json" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ raw });
  });
  it("preserves media range headers and byte payload", async () => {
    const res = await fetch(origin + "/api/media", { headers: { Origin: "https://flexamarket.com" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-2/5");
    expect(res.headers.get("content-type")).toMatch(/^video\/mp4/);
    expect(res.headers.get("cross-origin-resource-policy")).toBeNull();
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
  });
});
