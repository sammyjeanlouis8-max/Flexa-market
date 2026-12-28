import { once } from "node:events";
import type { Server } from "node:http";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@workspace/db";
import { assertCanActivateMarketListing } from "../lib/marketQuota";
import { resolveSellerEntitlement } from "../lib/sellerPlans";
import { access } from "../lib/webPlans";
import { requireSellerModule } from "../middlewares/sellerModules";
import subscriptions, { runSubscriptionExpiryJob } from "../routes/subscription";
import { deductWalletHybrid } from "../routes/wallet";

vi.mock("../routes/wallet", () => ({ deductWalletHybrid: vi.fn() }));
vi.mock("../lib/push", () => ({ sendPushToUser: vi.fn() }));
vi.mock("../lib/stripeClient", () => ({ getStripeClient: vi.fn() }));

let server: Server;
let origin: string;
beforeAll(async () => {
  const app = express();
  app.use(subscriptions);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  origin = "http://127.0.0.1:" + address.port + "/subscription/";
});
afterAll(() => server.close());
beforeEach(() => { vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", undefined); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("opens seller features without creating paid rights or ignoring expiry", () => {
  const future = new Date(Date.now() + 86400000);
  for (const id of [null, "basic", "free", "unknown", "native_basic", "web_business", "premium"]) {
    expect(resolveSellerEntitlement(id, future)).toMatchObject({
      marketListingLimit: null, professionalModules: true, videoEnabled: true,
    });
    expect(access(id, future)).toMatchObject({ limit: null, modules: true });
  }
  expect(resolveSellerEntitlement("native_basic", future)).toMatchObject({ planId: "native_basic", targetCents: 500 });
  expect(resolveSellerEntitlement("web_business", new Date(0))).toMatchObject({ planId: "free", targetCents: 0 });
  expect(resolveSellerEntitlement(null, null)).toMatchObject({ planId: "free", rank: 0, targetCents: 0 });
});

it.each([true, false])("allows another listing at 10,000 active, lockHeld=%s", async lockHeld => {
  const rows = [{ plan: "basic", end: null }];
  const client = {
    transaction: (run: Function) => run(client),
    execute: vi.fn(),
    select: (fields: any) => ({ from: () => ({ where: () =>
      fields.count ? [{ count: 10000 }] : lockHeld ? rows : { for: () => rows } }) }),
  } as any;
  const opts = { sellerId: 7, client, lockHeld };
  expect(await assertCanActivateMarketListing(opts)).toMatchObject({ ok: true, activeCount: 10000 });
  vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", "1");
  expect(await assertCanActivateMarketListing(opts)).toMatchObject({ ok: false, body: { code: "MARKET_LIMIT" } });
});

it("keeps authentication and account checks in the shared module middleware", async () => {
  const next = vi.fn();
  const res = { sendStatus: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
  const check = (userId?: number) => requireSellerModule({ userId, headers: {} } as any, res as any, next);
  const rows: unknown[] = [];
  vi.spyOn(db, "select").mockReturnValue({ from: () => ({ where: () => rows }) } as any);
  await check();
  await check(7);
  expect(res.sendStatus).toHaveBeenCalledTimes(2);
  expect(res.sendStatus).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();
  rows.push({ plan: "basic", end: null });
  await check(7);
  expect(next).toHaveBeenCalledWith();
  vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", "1");
  await check(7);
  expect(res.status).toHaveBeenCalledWith(403);
  expect(next).toHaveBeenCalledTimes(1);
});

it("serves only unlimited free access on both public catalogs until explicitly enabled", async () => {
  const get = async (path: string) => (await fetch(origin + path)).json();
  expect(await get("policy")).toEqual({ sellerSubscriptionsEnabled: false });
  expect(await get("plans")).toMatchObject([{ priceUsd: 0, maxListings: null, videoEnabled: true }]);
  expect(await get("native/plans")).toMatchObject({
    sellerSubscriptionsEnabled: false, storeProducts: {},
    plans: [{ id: "free", marketListingLimit: null, professionalModules: true, videoEnabled: true }],
  });
  vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", "1");
  expect((await get("native/plans")).plans).toHaveLength(4);
});

it("blocks stale billing attempts while preserving account management routes", async () => {
  for (const path of ["checkout", "web/checkout", "wallet-pay", "wallet-retry", "uncancel", "web/retain"]) {
    const response = await fetch(origin + path, { method: "POST" });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "SELLER_SUBSCRIPTIONS_PAUSED" });
  }
  for (const path of ["portal", "cancel"]) {
    expect((await fetch(origin + path, { method: "POST" })).status).toBe(401);
  }
  vi.stubEnv("FLEXA_SELLER_SUBSCRIPTIONS", "1");
  vi.stubEnv("FLEXA_WEB_PLANS", "0");
  expect((await fetch(origin + "checkout", { method: "POST" })).status).toBe(401);
});

it("skips wallet renewal queries during launch while still running expiry checks", async () => {
  const select = vi.spyOn(db, "select").mockReturnValue({
    from: () => ({ where: () => Object.assign([], { limit: () => [] }) }),
  } as any);
  await runSubscriptionExpiryJob();
  expect(select).toHaveBeenCalledTimes(4);
  expect(select).not.toHaveBeenCalledWith();
  expect(deductWalletHybrid).not.toHaveBeenCalled();
});
