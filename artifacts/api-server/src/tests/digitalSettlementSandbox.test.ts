import { expect, it, vi } from "vitest";
import Stripe from "stripe";
import { randomInt, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { digitalAmounts } from "../lib/digitalBilling";
import { digitalTransferGroup } from "../lib/digitalOrderSettlementPolicy";
import { releaseDigitalOrderSettlement } from "../lib/digitalOrderSettlement";

it("reconciles a real sandbox Stripe charge and sends the frozen 90% seller net once", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
  const key = process.env.STRIPE_TEST_SECRET_KEY ?? "";
  if (process.env.FLEXA_DIGITAL_SANDBOX !== "1" ||
      url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa" ||
      !key.startsWith("sk_test_")) {
    throw new Error("Dedicated sandbox runner, disposable DB and test-mode credential required");
  }
  const stripe = new Stripe(key, { apiVersion: "2024-06-20" as any });
  const destination = "acct_1UrzDlBmGhy1npmF";
  expect((await stripe.accounts.retrieve()).id).toBe("acct_1UryedBmGhz0vgbw");
  expect((await stripe.balance.retrieve()).livemode).toBe(false);
  const account = await stripe.accounts.retrieve(destination);
  expect(account.country).toBe("US");
  expect(account.capabilities?.transfers).toBe("active");
  expect(account.payouts_enabled).toBe(true);

  const qa = randomUUID();
  // A disposable DB restarts its sequence every run while Stripe retains
  // test objects. Use a random positive SQL integer and reject a collision.
  const orderId = randomInt(1000000000, 2000000000);
  const group = digitalTransferGroup(orderId);
  const prior = await stripe.transfers.list({ transfer_group: group, limit: 2 });
  expect(prior.data).toHaveLength(0);
  expect(prior.has_more).toBe(false);
  async function makeUser(name: string, country: string) {
    const result = await pool.query("INSERT INTO users (name,email,password_hash,country) VALUES ($1,$2,'disabled',$3) RETURNING id",
      [name, randomUUID()+"@example.invalid", country]);
    return Number(result.rows[0].id);
  }
  const buyerId = await makeUser("QA buyer", "United States");
  const sellerId = await makeUser("QA seller", "United States");
  await pool.query("UPDATE users SET stripe_account_id=$2,stripe_account_status='active' WHERE id=$1", [sellerId, destination]);
  const amounts = digitalAmounts(10000);
  expect(amounts).toEqual({ commissionCents: 1000, sellerNetCents: 9000 });
  await pool.query("INSERT INTO digital_service_orders (id,seller_id,buyer_id,status,payment_status,amount_cents,currency,commission_cents,seller_net_cents) VALUES ($1,$2,$3,'pending_payment','unpaid',10000,'USD',$4,$5)",
    [orderId,sellerId,buyerId,amounts.commissionCents,amounts.sellerNetCents]);
  const convo = await pool.query("INSERT INTO conversations (buyer_id,seller_id,conversation_type) VALUES ($1,$2,'services') RETURNING id", [buyerId,sellerId]);
  const request = await pool.query("INSERT INTO digital_chat_payment_requests (conversation_id,order_id,provider_id,client_id,amount_cents,currency,description,status,idempotency_key) VALUES ($1,$2,$3,$4,10000,'USD','Sandbox quote','pending',$5) RETURNING id",
    [convo.rows[0].id,orderId,sellerId,buyerId,qa]);
  const requestId = Number(request.rows[0].id);
  let paymentId: string | undefined;
  vi.stubEnv("DIGITAL_SERVICE_PAYOUTS_ENABLED","true");
  try {
    const payment = await stripe.paymentIntents.create({
      amount: 10000, currency: "usd", payment_method: "pm_card_bypassPending",
      payment_method_types: ["card"], confirm: true,
      metadata: { flexaModule:"services_chat_payment", orderId:String(orderId),
        paymentRequestId:String(requestId),providerId:String(sellerId),clientId:String(buyerId),qa_run:qa },
    }, {idempotencyKey:qa+"-charge"});
    paymentId=payment.id;
    expect(payment.livemode).toBe(false);
    expect(payment.status).toBe("succeeded");
    expect(payment.amount_received).toBe(10000);
    await pool.query("INSERT INTO digital_chat_checkout_sessions (stripe_session_id,payment_request_id,amount_cents,status,payment_method) VALUES ($1,$2,10000,'paid','stripe')",[payment.id,requestId]);
    await pool.query("UPDATE digital_chat_payment_requests SET status='paid',amount_paid_cents=10000 WHERE id=$1",[requestId]);
    await pool.query("UPDATE digital_service_orders SET status='delivered',payment_status='paid' WHERE id=$1",[orderId]);
    await pool.query("INSERT INTO digital_service_settlements (order_id,seller_id,route,country,amount_cents,currency) VALUES ($1,$2,'stripe_connect','United States',9000,'USD')",[orderId,sellerId]);
    await releaseDigitalOrderSettlement(orderId,stripe);
    expect((await stripe.transfers.list({transfer_group:group,limit:2})).data).toHaveLength(0);
    await pool.query("UPDATE digital_service_orders SET status='completed',buyer_accepted_at=NOW() WHERE id=$1",[orderId]);
    await Promise.all([releaseDigitalOrderSettlement(orderId,stripe),releaseDigitalOrderSettlement(orderId,stripe)]);
    const transfers=await stripe.transfers.list({transfer_group:group,limit:2});
    expect(transfers.data).toHaveLength(1);
    expect(transfers.has_more).toBe(false);
    expect(transfers.data[0]).toMatchObject({livemode:false,currency:"usd",amount:9000,destination,amount_reversed:0});
    const ledger=await pool.query("SELECT user_id,amount_usd FROM wallet_transactions WHERE payment_ref=$1",[`digital-order-${orderId}-release`]);
    expect(ledger.rowCount).toBe(1);
    expect(Number(ledger.rows[0].user_id)).toBe(sellerId);
    expect(Number(ledger.rows[0].amount_usd)).toBe(90);
    const wallet=await pool.query("SELECT COALESCE((SELECT balance_usd FROM promo_wallets WHERE user_id=$1),0) AS balance",[sellerId]);
    expect(Number(wallet.rows[0].balance)).toBe(0); // no duplicate FM Card credit
    expect((await pool.query("SELECT status,stripe_transfer_id FROM digital_service_settlements WHERE order_id=$1",[orderId])).rows[0])
      .toMatchObject({status:"paid",stripe_transfer_id:transfers.data[0].id});
  } finally {
    vi.unstubAllEnvs();
    // Reverse ONLY matching, non-live transfers from this unique test group.
    // Refund ONLY the payment created above. Fail on unverified objects.
    try {
      const transfers=await stripe.transfers.list({transfer_group:group,limit:10});
      expect(transfers.has_more).toBe(false);
      for(const transfer of transfers.data){
        expect(transfer.livemode).toBe(false);
        expect(transfer.destination).toBe(destination);
        expect(transfer.metadata.digitalOrderId).toBe(String(orderId));
        if(transfer.amount>transfer.amount_reversed){
          await stripe.transfers.createReversal(transfer.id,{amount:transfer.amount-transfer.amount_reversed},{idempotencyKey:qa+"-reverse-"+transfer.id});
        }
      }
    } finally {
      if(paymentId){
        const payment=await stripe.paymentIntents.retrieve(paymentId);
        expect(payment.livemode).toBe(false);
        expect(payment.metadata.qa_run).toBe(qa);
        if(payment.status==="succeeded"){
          const refund=await stripe.refunds.create({payment_intent:paymentId},{idempotencyKey:qa+"-refund"});
          expect(refund.status).toBe("succeeded");
        }
      }
    }
  }
}, 120000);
