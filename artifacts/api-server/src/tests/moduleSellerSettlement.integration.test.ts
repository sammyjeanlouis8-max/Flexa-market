import { expect,it,vi } from "vitest";
import { randomUUID } from "node:crypto";
import { db,pool } from "@workspace/db";
import type Stripe from "stripe";
import { authorizeModulePayout, prepareModulePayout,settleVerifiedModulePayout,storeModulePayout } from "../lib/moduleSellerSettlement";
import { modulePayoutReference } from "../lib/moduleSellerPayoutPolicy";
import { sql } from "drizzle-orm";

it("holds Angro FM Card seller funds until authorized buyer delivery; credits exactly 90% once in PostgreSQL", async () => {
  const url=new URL(process.env.DATABASE_URL??"");
  if(url.hostname!=="127.0.0.1"||url.pathname!=="/flexa_qa") throw new Error("Disposable DB required");
  const users:number[]=[];
  let quoteId:number|undefined,paymentId:number|undefined,orderId:number|undefined;
  const provider={paymentIntents:{retrieve:vi.fn()},transfers:{list:vi.fn(),create:vi.fn()}} as unknown as Stripe;
  vi.stubEnv("MODULE_SELLER_PAYOUTS_ENABLED","true");
  vi.stubEnv("MODULE_SELLER_RELEASE_ENABLED","true");
  try {
    async function user() {
      const r=await pool.query("INSERT INTO users(name,email,password_hash,country) VALUES ('QA',$1,'disabled','Haiti') RETURNING id",[randomUUID()+"@example.invalid"]);
      users.push(Number(r.rows[0].id)); return users.at(-1)!;
    }
    const buyer=await user(), seller=await user();
    const q=await pool.query("INSERT INTO wholesale_quotations(public_ref,buyer_id,seller_id,status,currency,total,total_minor,subtotal,version) VALUES ($1,$2,$3,'accepted','USD',100,10000,100,1) RETURNING id",["WQ-"+randomUUID(),buyer,seller]);
    quoteId=Number(q.rows[0].id);
    const ref="WPR-"+randomUUID();
    const p=await pool.query("INSERT INTO wholesale_payment_requests(public_ref,quotation_id,buyer_id,seller_id,amount_minor,platform_commission_minor,currency,status,allowed_methods,payment_method_used,paid_at) VALUES ($1,$2,$3,$4,10000,1000,'USD','paid','stripe,fm_card','fm_card',now()) RETURNING id",[ref,quoteId,buyer,seller]);
    const payment=Number(p.rows[0].id); paymentId=payment;
    const o=await pool.query("INSERT INTO wholesale_orders(public_ref,quotation_id,payment_request_id,buyer_id,seller_id,status,total_minor,currency,paid_at) VALUES ($1,$2,$3,$4,$5,'payment_confirmed',10000,'USD',now()) RETURNING id",["WO-"+randomUUID(),quoteId,payment,buyer,seller]);
    orderId=Number(o.rows[0].id);
    await pool.query("UPDATE wholesale_payment_requests SET order_id=$1 WHERE id=$2",[orderId,payment]);
    await db.transaction(async tx=>{
      const snap=await prepareModulePayout(tx,"wholesale",payment,10000,"USD");
      expect(snap?.sellerMinor).toBe(9000);
      expect(snap?.route).toBe("fm_wallet");
      await tx.execute(sql`INSERT INTO wallet_transactions(user_id,type,amount_usd,status,payment_ref) VALUES(${buyer},'wholesale_fm_card_debit',-100,'completed',${ref})`);
      await storeModulePayout(tx,snap,"fm_card",ref);
      await storeModulePayout(tx,snap,"fm_card",ref);
    });
    const load=async()=> (await pool.query("SELECT * FROM module_seller_settlements WHERE module='wholesale' AND order_id=$1",[payment])).rows[0];
    const balance=async()=>Number((await pool.query("SELECT COALESCE((SELECT balance_usd FROM promo_wallets WHERE user_id=$1),0) AS balance",[seller])).rows[0].balance);
    const attempt=async()=>db.transaction(async tx=>settleVerifiedModulePayout(tx,await load(),provider));
    expect(await balance()).toBe(0);
    await expect(db.transaction(tx=>authorizeModulePayout(tx,"wholesale",payment,buyer))).rejects.toThrow();
    await expect(attempt()).rejects.toThrow();
    await pool.query("UPDATE wholesale_orders SET status='delivered', delivered_at=now() WHERE id=$1",[orderId]);
    await expect(db.transaction(tx=>authorizeModulePayout(tx,"wholesale",payment,seller))).rejects.toThrow();
    await db.transaction(tx=>authorizeModulePayout(tx,"wholesale",payment,buyer));
    const claims=await Promise.allSettled([attempt(),attempt()]);
    expect(claims.filter(x=>x.status==="fulfilled")).toHaveLength(1);
    expect(await balance()).toBe(90);
    expect((await load()).status).toBe("paid");
    const ledger=await pool.query("SELECT * FROM wallet_transactions WHERE payment_ref=$1",[modulePayoutReference({module:"wholesale",orderId:payment})]);
    expect(ledger.rowCount).toBe(1);
    expect(Number(ledger.rows[0].amount_usd)).toBe(90);
    expect(provider.paymentIntents.retrieve).not.toHaveBeenCalled();
    expect(provider.transfers.create).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
    if(paymentId) await pool.query("DELETE FROM module_seller_settlements WHERE module='wholesale' AND order_id=$1",[paymentId]);
    if(orderId) await pool.query("DELETE FROM wholesale_orders WHERE id=$1",[orderId]);
    if(paymentId) await pool.query("DELETE FROM wholesale_payment_requests WHERE id=$1",[paymentId]);
    if(quoteId) await pool.query("DELETE FROM wholesale_quotations WHERE id=$1",[quoteId]);
    if(users.length) {
      await pool.query("DELETE FROM wallet_transactions WHERE user_id=ANY($1::int[])",[users]);
      await pool.query("DELETE FROM promo_wallets WHERE user_id=ANY($1::int[])",[users]);
      await pool.query("DELETE FROM users WHERE id=ANY($1::int[])",[users]);
    }
  }
},45000);
