/** Real local HTTP + PostgreSQL. All Bazik calls are replaced; no provider funds are used. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID, randomInt } from "node:crypto";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import { androidDigitalPurchaseGuard } from "../middlewares/androidDigitalPurchaseGuard";
import { BazikApiError } from "../lib/bazik";
import cashoutRouter, { processAutomaticBazikTransferWebhook } from "../routes/cashout";

const provider = vi.hoisted(() => ({
  token: vi.fn(), balance: vi.fn(), withdraw: vi.fn(), retrieve: vi.fn(),
}));
vi.mock("../lib/bazik", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/bazik")>(),
  getBazikAccessToken: provider.token,
  retrieveBazikWalletBalance: provider.balance,
  createBazikMonCashWithdrawal: provider.withdraw,
  retrieveBazikTransfer: provider.retrieve,
}));
vi.mock("../lib/haiti-money", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/haiti-money")>(),
  getMonCashRuntimeConfig: async () => ({
    enabled: true, payoutEnabled: true, adapter: "bazik",
    bazikUserId: "synthetic", bazikSecretKey: "synthetic", bazikWebhookSecret: "synthetic",
    bazikWebhookUrl: "https://example.invalid/api/bazik/webhook",
  }),
}));
vi.mock("../lib/exchange-rate", async (importOriginal) => ({
  ...await importOriginal<typeof import("../lib/exchange-rate")>(),
  getCashoutHtgRate: async () => 130,
}));

describe("MonCash web withdrawal through the real database and a fake provider", () => {
  let server: ReturnType<express.Express["listen"]> | undefined;
  let base = "";
  const users: number[] = [];
  const browser = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 Safari/605.1.15";
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa") throw new Error("Disposable loopback flexa_qa required");
    server = express().use(express.json()).use(androidDigitalPurchaseGuard).use("/api", cashoutRouter).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No local HTTP listener");
    base = "http://127.0.0.1:" + address.port;
  });
  afterAll(async () => {
    if (server) server.close();
    if (users.length) {
      await pool.query("DELETE FROM module_seller_settlements WHERE seller_id = ANY($1::int[])",[users]);
      await pool.query("DELETE FROM cashout_requests WHERE user_id = ANY($1::int[])", [users]);
      await pool.query("DELETE FROM wallet_transactions WHERE user_id = ANY($1::int[])", [users]);
      await pool.query("DELETE FROM promo_wallets WHERE user_id = ANY($1::int[])", [users]);
      await pool.query("DELETE FROM users WHERE id = ANY($1::int[])", [users]);
    }
  });
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(() => {
    vi.stubEnv("FLEXA_MONCASH_NEW_WITHDRAWALS_ENABLED", "true");
    vi.resetAllMocks();
    provider.token.mockResolvedValue("synthetic-only");
    provider.balance.mockResolvedValue({availableHtg: 100000, reservedHtg: 0, currency: "HTG"});
    provider.retrieve.mockRejectedValue(new Error("Provider status must not be called"));
    provider.withdraw.mockImplementation(async (input) => ({
      transactionId: "qa-" + randomUUID(), status: "successful", provider: "moncash",
      currency: "HTG", wallet: input.wallet, referenceId: input.referenceId,
      amountHtg: input.amountHtg, feesHtg: 0, totalHtg: input.amountHtg,
    }));
  });
  async function seed(country = "Haiti", balance = 90) {
    const result = await pool.query("INSERT INTO users (name,email,password_hash,country) VALUES ('QA Seller',$1,'disabled',$2) RETURNING id",
      [randomUUID() + "@example.invalid", country]);
    const id = Number(result.rows[0].id);
    users.push(id);
    await pool.query("INSERT INTO promo_wallets (user_id,balance_usd) VALUES ($1,$2)", [id,balance]);
    return id;
  }
  async function withdraw(id: number, key: string, body = {}, agent = browser) {
    const response = await fetch(base + "/api/cashout/request", {
      method: "POST",
      headers: {"Content-Type":"application/json", "User-Agent":agent, Authorization:"Bearer " + generateToken(id), "Idempotency-Key":key},
      body: JSON.stringify({amountUsd: 20, method:"moncash", phone:"50937000000", recipientFirstName:"QA", recipientLastName:"Seller", ...body}),
    });
    return {status: response.status, body: await response.json()};
  }
  async function state(id: number) {
    const wallet = await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1",[id]);
    const requests = await pool.query("SELECT * FROM cashout_requests WHERE user_id=$1 ORDER BY id",[id]);
    const ledger = await pool.query("SELECT type,status,amount_usd FROM wallet_transactions WHERE user_id=$1 ORDER BY id",[id]);
    return {balance:Number(wallet.rows[0].balance_usd), requests:requests.rows, ledger:ledger.rows.map(r=>({...r,amount_usd:Number(r.amount_usd)}))};
  }
  it("defaults to paused: a new MonCash request cannot debit, create a ledger row, or call Bazik", async () => {
    vi.stubEnv("FLEXA_MONCASH_NEW_WITHDRAWALS_ENABLED", undefined);
    const id = await seed();
    const result = await withdraw(id, randomUUID());
    expect(result.status).toBe(503);
    expect(result.body).toMatchObject({ code: "MONCASH_WITHDRAWALS_PAUSED", beforeDebit: true });
    expect(await state(id)).toEqual({ balance: 90, requests: [], ledger: [] });
    expect(provider.token).not.toHaveBeenCalled();
    expect(provider.withdraw).not.toHaveBeenCalled();
  });
  it("preserves idempotent status of a paid withdrawal when new requests are paused", async () => {
    const id = await seed(), key = randomUUID();
    const original = await withdraw(id, key);
    expect(original.body.payoutStatus).toBe("paid");
    vi.stubEnv("FLEXA_MONCASH_NEW_WITHDRAWALS_ENABLED", "false");
    const retry = await withdraw(id, key);
    expect(retry.body).toMatchObject({ requestId: original.body.requestId, payoutStatus: "paid", idempotent: true });
    expect((await withdraw(id, randomUUID())).status).toBe(503);
    expect((await state(id)).balance).toBe(70);
    expect(provider.withdraw).toHaveBeenCalledOnce();
  });
  it("debits a seller balance received from a synthetic prior sale once and submits a 2% fee-adjusted payout once under concurrent retry", async () => {
    const id = await seed();
    const key = randomUUID();
    const results = await Promise.all([withdraw(id,key),withdraw(id,key)]);
    expect(results.map(r=>r.status)).toEqual([200,200]);
    expect(results[0].body.requestId).toBe(results[1].body.requestId);
    const s = await state(id);
    expect(s.balance).toBe(70);
    expect(s.requests).toHaveLength(1);
    expect(s.requests[0].status).toBe("paid");
    expect(Number(s.requests[0].gross_amount_usd)).toBe(20);
    expect(Number(s.requests[0].amount_usd)).toBeCloseTo(19.6);
    expect(provider.withdraw).toHaveBeenCalledOnce();
    expect(provider.withdraw.mock.calls[0][0]).toMatchObject({amountHtg:2548, wallet:"37000000"});
    expect(s.ledger).toEqual([{type:"cashout_pending",status:"completed",amount_usd:-20}]);
  });
  it("blocks native, other-country and NatCash requests before any debit or provider call", async () => {
    const id = await seed();
    const foreign = await seed("United States");
    expect((await withdraw(id,randomUUID(),{},"FlexaMarketAndroid/1.0.1")).status).toBe(403);
    expect((await withdraw(id,randomUUID(),{},"FlexaMarketiOS/1.0.1")).status).toBe(403);
    expect((await withdraw(foreign,randomUUID())).status).toBe(400);
    expect((await withdraw(id,randomUUID(),{method:"natcash"})).status).toBe(503);
    expect(await state(id)).toEqual({balance:90,requests:[],ledger:[]});
    expect(await state(foreign)).toEqual({balance:90,requests:[],ledger:[]});
    expect(provider.token).not.toHaveBeenCalled();
    expect(provider.withdraw).not.toHaveBeenCalled();
  });
  it("does not debit on insufficient provider funds", async () => {
    const id = await seed();
    provider.balance.mockResolvedValue({availableHtg:1,reservedHtg:0,currency:"HTG"});
    const result = await withdraw(id,randomUUID());
    expect(result.status).toBe(503);
    expect(result.body.beforeDebit).toBe(true);
    expect(await state(id)).toEqual({balance:90,requests:[],ledger:[]});
    expect(provider.withdraw).not.toHaveBeenCalled();
  });
  it("refunds a definitive submission rejection exactly once on retry", async () => {
    const id = await seed();
    provider.withdraw.mockRejectedValue(new BazikApiError("Synthetic rejected", "withdrawal creation", 422));
    const key = randomUUID();
    expect((await withdraw(id,key)).body.payoutStatus).toBe("refunded");
    expect((await withdraw(id,key)).body.payoutStatus).toBe("refunded");
    const s = await state(id);
    expect(s.balance).toBe(90);
    expect(s.requests).toHaveLength(1);
    expect(s.requests[0].status).toBe("refunded");
    expect(s.ledger).toEqual([{type:"cashout_pending",status:"failed",amount_usd:-20},{type:"refund",status:"completed",amount_usd:20}]);
    expect(provider.withdraw).toHaveBeenCalledOnce();
  });
  it("holds an ambiguous provider result and reconciles matching success without another debit or refund", async () => {
    const id = await seed();
    provider.withdraw.mockRejectedValue(new BazikApiError("Synthetic timeout", "withdrawal creation", 0));
    const key = randomUUID();
    expect((await withdraw(id,key)).body.payoutStatus).toBe("unknown");
    const s = await state(id);
    expect(s.balance).toBe(70);
    expect(s.requests[0].status).toBe("provider_unknown");
    const event = {transactionId:"qa-"+randomUUID(),referenceId:s.requests[0].provider_reference,status:"successful",provider:"moncash",amount:2548,currency:"HTG",wallet:"37000000"};
    // This invokes the post-signature-verification handler, not a real webhook.
    expect(await processAutomaticBazikTransferWebhook(event)).toEqual({handled:true,status:"paid"});
    expect(await processAutomaticBazikTransferWebhook(event)).toEqual({handled:true,status:"paid"});
    expect((await withdraw(id,key)).body.payoutStatus).toBe("paid");
    const final = await state(id);
    expect(final.balance).toBe(70);
    expect(final.requests[0].status).toBe("paid");
    expect(final.ledger).toEqual([{type:"cashout_pending",status:"completed",amount_usd:-20}]);
    expect(provider.withdraw).toHaveBeenCalledOnce();
  });
  it("holds failed callbacks until independent provider verification, then restores the exact debit once", async () => {
    const id=await seed();
    const admin=await seed();
    await pool.query("UPDATE users SET role='superadmin' WHERE id=$1",[admin]);
    provider.withdraw.mockImplementation(async input=>({transactionId:"qa-verified-"+randomUUID(),status:"processing",provider:"moncash",currency:"HTG",wallet:input.wallet,referenceId:input.referenceId,amountHtg:input.amountHtg}));
    const key=randomUUID();
    expect((await withdraw(id,key)).body.payoutStatus).toBe("pending");
    const request=(await state(id)).requests[0];
    const event={transactionId:request.provider_transaction_id,referenceId:request.provider_reference,status:"failed",provider:"moncash",amount:2548,currency:"HTG",wallet:"37000000"};
    expect(await processAutomaticBazikTransferWebhook(event)).toEqual({handled:true,status:"unknown"});
    expect((await state(id)).balance).toBe(70);
    const reconcile=async()=>fetch(base+"/api/cashout/admin/moncash/"+request.id+"/reconcile",{method:"POST",headers:{Authorization:"Bearer "+generateToken(admin)}});
    provider.retrieve.mockResolvedValue({...event,amountHtg:2548});
    const r=await reconcile();
    expect(r.status).toBe(200);
    expect((await r.json()).status).toBe("refunded");
    expect((await reconcile()).status).toBe(409);
    const final=await state(id);
    expect(final.balance).toBe(90);
    expect(final.ledger).toEqual([{type:"cashout_pending",status:"failed",amount_usd:-20},{type:"refund",status:"completed",amount_usd:20}]);
    expect((await withdraw(id,key)).body.payoutStatus).toBe("refunded");
    expect(provider.withdraw).toHaveBeenCalledOnce();
  });
  it("does not restore money based on a mismatched provider record",async()=>{
    const id=await seed(), admin=await seed();
    await pool.query("UPDATE users SET role='superadmin' WHERE id=$1",[admin]);
    provider.withdraw.mockImplementation(async input=>({transactionId:"qa-mismatch-"+randomUUID(),status:"processing",provider:"moncash",currency:"HTG",wallet:input.wallet,referenceId:input.referenceId,amountHtg:input.amountHtg}));
    await withdraw(id,randomUUID());
    const request=(await state(id)).requests[0];
    provider.retrieve.mockResolvedValue({transactionId:request.provider_transaction_id,referenceId:request.provider_reference,status:"failed",provider:"moncash",currency:"HTG",wallet:"37111111",amountHtg:2548});
    const r=await fetch(base+"/api/cashout/admin/moncash/"+request.id+"/reconcile",{method:"POST",headers:{Authorization:"Bearer "+generateToken(admin)}});
    expect(r.status).toBe(200);
    expect((await r.json()).status).toBe("provider_unknown");
    expect((await state(id)).balance).toBe(70);
    expect((await state(id)).ledger).toEqual([{type:"cashout_pending",status:"pending",amount_usd:-20}]);
  });
  it("blocks withdrawal while a seller refund recovery remains pending",async()=>{
    const seller=await seed(),buyer=await seed();
    vi.stubEnv("MODULE_SELLER_PAYOUTS_ENABLED","true");
    try {
      await pool.query("INSERT INTO module_seller_settlements(module,order_id,buyer_id,seller_id,country,route,currency,gross_minor,commission_minor,seller_minor,source,payment_ref,status,settlement_gross_minor,settlement_seller_minor,recovery_pending,recovery_target_minor,recovered_minor) VALUES ('wholesale',$1,$2,$3,'haiti','fm_wallet','USD',10000,1000,9000,'fm_card',$4,'paid',10000,9000,1,9000,2000)",[randomInt(1000000000,2000000000),buyer,seller,"WPR-"+randomUUID()]);
      const result=await withdraw(seller,randomUUID());
      expect(result.status).toBe(409);
      expect(result.body.code).toBe("SELLER_REFUND_RECOVERY_PENDING");
      expect(await state(seller)).toEqual({balance:90,requests:[],ledger:[]});
      expect(provider.withdraw).not.toHaveBeenCalled();
    }finally{vi.unstubAllEnvs();}
  });
});


