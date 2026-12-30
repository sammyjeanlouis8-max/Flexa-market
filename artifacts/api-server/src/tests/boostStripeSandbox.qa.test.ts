// Temporary QA branch only; real Stripe test account and disposable PostgreSQL.
// Never run this suite on production. The credential adapter alone is replaced.
import { expect, it, vi } from "vitest";
import { randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import express from "express";
import Stripe from "stripe";
import { eq, sql } from "drizzle-orm";

const exec = promisify(execFile);
vi.mock("../lib/stripeClient", async (importOriginal) => {
  const original = await importOriginal<typeof import("../lib/stripeClient")>();
  return { ...original, getStripeClient: async () => {
    const secret = process.env.STRIPE_TEST_SECRET_KEY ?? "";
    if (!secret.startsWith("sk_test_")) throw new Error("Sandbox key required");
    return new Stripe(secret, { apiVersion: "2024-06-20" as any });
  }};
});

it.runIf(process.env.FLEXA_BOOST_STRIPE_QA === "1")("purchases Boost through actual Stripe Checkout, verifies unpaid and wrong-owner rejection, then verifies activation and retries", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  expect([url.hostname, url.pathname]).toEqual(["127.0.0.1", "/flexa_qa"]);
  expect(process.env.FRONTEND_URL).toBe("http://127.0.0.1:8090");
  const { getStripeClient } = await import("../lib/stripeClient");
  const stripe = await getStripeClient();
  expect((await stripe.accounts.retrieve()).id).toBe("acct_1UryedBmGhz0vgbw");
  expect((await stripe.balance.retrieve()).livemode).toBe(false);
  const { db, usersTable, categoriesTable, listingsTable, boostsTable, transactionsTable } = await import("@workspace/db");
  const { generateToken } = await import("../lib/auth");
  const boostRoutes = (await import("../routes/boost")).default;
  // Different database fixtures must never reuse the provider's idempotency keys.
  await db.execute(sql`SELECT setval(pg_get_serial_sequence('boosts','id'), ${randomInt(100000000, 900000000)}, false)`);
  const run = randomUUID();
  const makeUser = async (label: string) => (await db.insert(usersTable).values({
    name: "Boost Sandbox " + label, email: run + "-" + label + "@example.invalid", passwordHash: "!deleted!qa",
    country: "USA", isVerified: true, isPhoneVerified: true, eulaAcceptedAt: new Date(), eulaVersion: "2025-05-01",
  }).returning())[0];
  const seller = await makeUser("seller");
  const stranger = await makeUser("stranger");
  const [category] = await db.insert(categoriesTable).values({name:"Boost isolated QA", slug:run}).returning();
  const app = express().use(express.json()).use("/api", boostRoutes);
  app.get("/boost/:id", (_req, res) => res.send("QA checkout return"));
  const server = app.listen(8090, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:8090";
  const post = async (path: string, body: object, user = seller, platform = "web") => {
    const res = await fetch(base + path, {method:"POST", headers:{
      "content-type":"application/json", authorization:"Bearer "+generateToken(user.id),
      origin:base, "x-client-platform":platform, "user-agent":"Mozilla/5.0 QA sandbox",
    }, body:JSON.stringify(body)});
    return {status:res.status, body:await res.json()};
  };
  const sessions: string[] = [];
  try {
    for (const [plan,budget] of [["1day",5],["7day",15]] as const) {
      const [listing] = await db.insert(listingsTable).values({
        sellerId:seller.id, categoryId:category.id,title:"QA Boost " + plan, description:"Disposable checkout fixture",
        price:10, location:"Florida", country:"USA",status:"available",moderationStatus:"approved",
        images:["https://example.invalid/fixture.jpg"],
      }).returning();
      const initiate = await post("/api/listings/"+listing.id+"/boost/initiate", {
        plan,paymentMethod:"card",budget,audience:{audienceType:"advantage_plus"},
      });
      expect(initiate.status,"Boost initiation").toBe(200);
      expect(initiate.body.amountPayable).toBe(budget);
      const checkoutPath = "/api/listings/"+listing.id+"/boost/stripe-checkout";
      const payload = {boostId:initiate.body.boostId};
      expect((await post(checkoutPath,payload,stranger)).status).toBe(403);
      expect((await post(checkoutPath,payload,seller,"ios")).status).toBe(403);
      expect((await post(checkoutPath,payload,seller,"android")).status).toBe(403);
      const created = await post(checkoutPath,payload);
      expect(created.status,"Create actual sandbox Checkout Session").toBe(200);
      const sessionId = String(created.body.sessionId);
      expect(sessionId.startsWith("cs_test_")).toBe(true);
      sessions.push(sessionId);
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      expect({livemode:session.livemode, amount:session.amount_total, currency:session.currency, payment:session.payment_status})
        .toEqual({livemode:false,amount:budget*100,currency:"usd",payment:"unpaid"});
      expect(session.metadata).toMatchObject({type:"boost",boostId:String(payload.boostId),listingId:String(listing.id),buyerUserId:String(seller.id)});
      expect((await post("/api/boost/verify-stripe-payment",{sessionId})).body.activated).toBe(false);
      expect((await db.select().from(boostsTable).where(eq(boostsTable.id,payload.boostId)))[0].paymentStatus).toBe("pending");
      const checkout = new URL(String(created.body.url));
      expect(checkout.protocol).toBe("https:");
      expect(checkout.hostname).toBe("checkout.stripe.com");
      // Child browser sees a test URL and synthetic card only, never the API key or DB password.
      await exec("python3",["scripts/qa/boost-stripe-checkout.py"],{
        cwd:process.env.GITHUB_WORKSPACE,
        env:{PATH:process.env.PATH,HOME:process.env.HOME,QA_CHECKOUT_URL:checkout.href,QA_CHECKOUT_ORIGIN:base},
        timeout:180000,maxBuffer:1048576,
      });
      let paid = await stripe.checkout.sessions.retrieve(sessionId);
      for (let retry=0;retry<15 && paid.payment_status!=="paid";retry++) {
        await new Promise(resolve=>setTimeout(resolve,1000));
        paid=await stripe.checkout.sessions.retrieve(sessionId);
      }
      expect(paid.livemode).toBe(false);
      expect(paid.payment_status).toBe("paid");
      expect((await post("/api/boost/verify-stripe-payment",{sessionId},stranger)).status).toBe(403);
      expect(await post("/api/boost/verify-stripe-payment",{sessionId})).toMatchObject({status:200,body:{activated:true}});
      expect(await post("/api/boost/verify-stripe-payment",{sessionId})).toMatchObject({status:200,body:{activated:true}});
      expect((await db.select().from(boostsTable).where(eq(boostsTable.id,payload.boostId)))[0].paymentStatus).toBe("paid");
      expect((await db.select().from(listingsTable).where(eq(listingsTable.id,listing.id)))[0].isBoosted).toBe(true);
      const ledger = await db.select().from(transactionsTable).where(eq(transactionsTable.stripeCheckoutSessionId,sessionId));
      expect(ledger).toHaveLength(1);
      expect(ledger[0].paymentStatus).toBe("completed");
      console.log("Verified actual Stripe test-mode Boost checkout, activation and replay: "+plan);
    }
  } finally {
    for (const id of sessions) {
      const session = await stripe.checkout.sessions.retrieve(id);
      if (session.livemode!==false) throw new Error("Unexpected non-sandbox session");
      if (session.status==="open") await stripe.checkout.sessions.expire(id);
    }
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
}, 420000);
