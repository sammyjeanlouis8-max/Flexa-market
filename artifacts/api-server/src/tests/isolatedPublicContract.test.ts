import { afterEach, expect, it, vi } from "vitest";
import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import health from "../routes/health";
import walletMonitor from "../routes/walletMonitor";
import { generateToken } from "../lib/auth";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  select: vi.fn(),
}));
vi.mock("@workspace/db", async importOriginal => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return { ...actual, pool: { query: mocks.query }, db: { execute: mocks.execute, select: mocks.select } };
});
vi.mock("../lib/flexaAi", () => ({
  completeChat: vi.fn(() => { throw new Error("External AI forbidden in QA"); }),
  isFlexaAiMasterEnabled: () => false,
}));

afterEach(() => vi.resetAllMocks());

it("real loopback health and wallet authorization contracts; no production endpoints", async () => {
  // Health router and wallet router are real; only DB and external AI are mocked.
  mocks.query.mockResolvedValueOnce({ rows: [{ "?column?": 1 }] }).mockRejectedValueOnce(new Error("Synthetic DB offline"));
  mocks.select.mockReturnValue({ from: () => ({ where: async () => [{ id: 123, role: "user", isBanned: false }] }) });
  const server = express().use("/api", health, walletMonitor).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api";
  try {
    const ready = await fetch(base + "/healthz");
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: "ok" });
    const down = await fetch(base + "/healthz");
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: "degraded" });
    expect(mocks.query).toHaveBeenNthCalledWith(1, "SELECT 1");
    expect((await fetch(base + "/admin/wallet-monitor")).status).toBe(401);
    expect((await fetch(base + "/admin/wallet-monitor", { headers: { Authorization: "Bearer invalid" } })).status).toBe(401);
    expect((await fetch(base + "/admin/wallet-monitor", { headers: { Authorization: "Bearer " + generateToken(123) } })).status).toBe(403);
    expect(mocks.execute).not.toHaveBeenCalled();
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
