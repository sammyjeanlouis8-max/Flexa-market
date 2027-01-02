import { afterAll, expect, it, vi } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { db, pool, driverApplicationsTable, notificationsTable, usersTable, driversTable, deliveriesTable, promoWalletTable } from "@workspace/db";
import { generateToken } from "../lib/auth";
import deliveryRouter from "../routes/delivery";
import { reserveStaffAlert } from "../lib/staffSupportAlerts";
import * as review from "../lib/deliveryForceReview";
import * as webPush from "../lib/push";
import * as expoPush from "../lib/expo-push";
import * as notify from "../lib/safeNotify";

const enabled = process.env.FLEXA_DELIVERY_REVIEW_DB_TEST === "1";
const userAgent = {
  iphone: "FlexaMarket QA (iPhone; iOS)",
  android: "FlexaMarket QA (Android)",
  web: "FlexaMarket QA (Web)",
};

// Real Express authentication, role scope, transactions, and PostgreSQL row locks.
// Provider transport is mocked: never sends APNs, FCM, web push or real money.
it.runIf(enabled)("two Super Admins cannot complete or credit one synthetic delivery twice; staff notices and deep links stay consistent", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa") {
    throw new Error("Only the disposable loopback flexa_qa database is permitted");
  }
  const run = randomUUID();
  const rows: number[] = [];
  let deliveryId: number | undefined;
  let complete: Promise<Response> | undefined;
  let unblock!: () => void;
  let signal!: () => void;
  const hold = new Promise<void>(resolve => { unblock = resolve; });
  const entered = new Promise<void>(resolve => { signal = resolve; });
  // Do not invoke any asynchronous push on real providers, even on retries.
  const flush = vi.spyOn(review, "flushForceReviewEvents").mockImplementation(() => {});
  const web = vi.spyOn(webPush, "sendPushToUser").mockResolvedValue(undefined);
  const expo = vi.spyOn(expoPush, "sendExpoPushToUser").mockResolvedValue({
    devicesFound: 1, attemptedDevices: 1, acceptedDevices: 1,
    failedDevices: 0, skippedByPreference: false,
  });
  const originalNotify = notify.safeNotify;
  vi.spyOn(notify, "safeNotify").mockImplementation(async (input, log) => {
    if (input.type === "delivery_paid" && input.referenceId === deliveryId) {
      signal();
      await hold;
    }
    return originalNotify(input, log);
  });
  const noop = () => {};
  const app = express().use(express.json()).use((req, _res, next) => {
    req.log = { info: noop, warn: noop, error: noop, debug: noop };
    next();
  }).use(deliveryRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local listener");
  const base = "http://127.0.0.1:" + address.port;
  const makeUser = async (label: string, role: string, extras: Partial<typeof usersTable.$inferInsert> = {}) => {
    const [u] = await db.insert(usersTable).values({
      name: "QA " + label, email: run + "-" + label + "@example.invalid",
      passwordHash: "!deleted!qa-fixture", country: "Haiti", preferredLanguage: "ht",
      role, isAdmin: role === "admin" || role === "superadmin", isSuperAdmin: role === "superadmin",
      ...extras,
    }).returning({ id: usersTable.id, name: usersTable.name });
    rows.push(u.id);
    return u;
  };
  const request = (uid: number, path: string, platform: keyof typeof userAgent, body?: object) => fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + generateToken(uid, Math.floor(Date.now() / 1000)), "Content-Type": "application/json", "User-Agent": userAgent[platform] },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  try {
    const [reviewer, superA, superB, outOfScope, support, suspended, buyer, seller, driver] = await Promise.all([
      makeUser("reviewer", "admin", { adminScopeCountry: "Haiti" }),
      makeUser("iphone", "superadmin"),
      makeUser("android", "superadmin"),
      makeUser("outside", "admin", { adminScopeCountry: "USA" }),
      makeUser("support", "support", { isAdmin: true, isSuperAdmin: true }),
      makeUser("suspended", "admin", { isAdminSuspended: true }),
      makeUser("buyer", "user"),
      makeUser("seller", "user"),
      makeUser("driver", "user"),
    ]);
    const [d] = await db.insert(driversTable).values({ userId: driver.id, country: "Haiti", city: "Delmas" }).returning({ id: driversTable.id });
    // Synthetic accounting only, explicitly no marketplace payment/transaction ID.
    await db.insert(promoWalletTable).values({ userId: driver.id, balanceUsd: 10 });
    const [delivery] = await db.insert(deliveriesTable).values({
      buyerId: buyer.id, sellerId: seller.id, driverId: d.id, driverUserId: driver.id,
      country: "Haiti", deliveryCity: "Delmas", deliveryMethod: "driver",
      status: "arrived", driverEarnings: 4, tipUsd: 1, totalAmount: 5, currency: "USD",
    }).returning({ id: deliveriesTable.id });
    deliveryId = delivery.id;
    const path = "/admin/deliveries/" + deliveryId;
    const query = "/admin/deliveries?reviewId=" + deliveryId;
    const reason = { reason: "Synthetic QA: delivery proof reviewed" };
    const noticeRows = async () => (await pool.query(
      "SELECT recipient,event,notification_id,sent_at FROM delivery_force_review_events WHERE delivery_id=$1 AND recipient=ANY($2::int[]) ORDER BY recipient,event",
      [deliveryId, rows],
    )).rows;
    const allowed = [reviewer.id, superA.id, superB.id].sort((a,b) => a-b);

    expect((await request(superA.id, path + "/force-complete", "iphone", {})).status).toBe(409);
    expect((await request(outOfScope.id, path + "/force-review", "web", reason)).status).toBe(403);
    expect((await request(support.id, path + "/force-review", "web", reason)).status).toBe(403);
    expect((await request(suspended.id, path + "/force-review", "web", reason)).status).toBe(403);
    expect((await request(reviewer.id, path + "/force-complete", "web", {})).status).toBe(403);
    const submitted = await Promise.all([
      request(reviewer.id, path + "/force-review", "web", reason),
      request(reviewer.id, path + "/force-review", "web", reason),
    ]);
    expect(submitted.map(r => r.status).sort()).toEqual([200, 201]);
    expect((await noticeRows()).map(r => Number(r.recipient))).toEqual(allowed);
    expect((await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1", [driver.id])).rows[0].balance_usd).toBe(10);
    // Two overlapping dispatch workers may not acquire/send the same event.
    await Promise.all([review.dispatchForceReviewEvents(), review.dispatchForceReviewEvents()]);
    const firstCalls = expo.mock.calls.filter(([uid, p]) => rows.includes(uid) && p.data?.url === query);
    expect(firstCalls.map(([uid]) => uid).sort((a,b) => a-b)).toEqual(allowed);
    for (const [uid, p] of firstCalls) expect(p.data).toMatchObject({ url: query, intendedUserId: uid });
    expect((await noticeRows()).every(r => r.sent_at != null && r.notification_id != null)).toBe(true);

    const a = await request(superA.id, query, "iphone");
    expect(a.status).toBe(200);
    expect((await a.json()).deliveries[0]).toMatchObject({ id: deliveryId, forceReview: { status: "requested", requestedBy: reviewer.name } });
    expect((await (await request(outOfScope.id, query, "web")).json()).deliveries).toEqual([]);

    // Hold the winning request after the synthetic driver credit, before the
    // final completion stamp, to exercise another real HTTP client in flight.
    complete = request(superA.id, path + "/force-complete", "iphone", {});
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        entered,
        complete.then(r => { throw new Error("Completion returned before the review entered processing: HTTP " + r.status); }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Timed out waiting for processing stage")), 10_000); }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    const inFlight = await request(superB.id, query, "android");
    expect((await inFlight.json()).deliveries[0].forceReview).toMatchObject({status: "processing", claimedBy: superA.name});
    expect((await request(superB.id, path + "/force-complete", "android", {})).status).toBe(409);
    await Promise.all([review.dispatchForceReviewEvents(), review.dispatchForceReviewEvents()]);
    unblock();
    expect((await complete).status).toBe(200);
    expect((await request(superB.id, path + "/force-complete", "android", {})).status).toBe(409);
    const final = await request(reviewer.id, query, "web");
    expect((await final.json()).deliveries[0]).toMatchObject({ status: "delivered", forceReview: {status: "completed", claimedBy: superA.name} });
    await Promise.all([review.dispatchForceReviewEvents(), review.dispatchForceReviewEvents()]);
    await review.dispatchForceReviewEvents();
    const events = await noticeRows();
    expect(events).toHaveLength(9);
    for (const uid of allowed) expect(events.filter(e => Number(e.recipient) === uid).map(e => e.event).sort()).toEqual(["completed","processing","requested"]);
    expect(events.every(e => e.sent_at != null && e.notification_id != null)).toBe(true);
    const nativeCalls = expo.mock.calls.filter(([uid, p]) => rows.includes(uid) && p.data?.url === query);
    expect(nativeCalls).toHaveLength(6);
    expect(web.mock.calls.filter(([uid, p]) => rows.includes(uid) && p.url === query)).toHaveLength(6);
    expect(nativeCalls.every(([uid, p]) => allowed.includes(uid) && p.data?.intendedUserId === uid)).toBe(true);
    await pool.query("UPDATE notifications SET is_read=true WHERE id=(SELECT min(notification_id) FROM delivery_force_review_events WHERE delivery_id=$1 AND recipient=$2)", [deliveryId, reviewer.id]);
    expect(await db.transaction(tx=>reserveStaffAlert(tx,reviewer.id))).toBe(false);
    await pool.query("UPDATE notifications SET is_read=true WHERE user_id=$1 AND type='admin_delivery_force_review'", [reviewer.id]);
    const concurrent = await Promise.all(Array.from({length:10},()=>db.transaction(async tx=>{
      const allowed = await reserveStaffAlert(tx,reviewer.id);
      await tx.insert(notificationsTable).values({userId:reviewer.id,actorId:buyer.id,type:"support",referenceId:deliveryId,message:"Synthetic QA alert"});
      return allowed;
    })));
    expect(concurrent.filter(Boolean)).toHaveLength(2);
    expect(concurrent.filter(v=>!v)).toHaveLength(8);

    const ledger = await pool.query("SELECT amount_usd,status FROM wallet_transactions WHERE payment_ref=$1", ["delivery-force-" + deliveryId]);
    expect(ledger.rows).toEqual([{ amount_usd:5, status:"completed" }]);
    expect((await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1", [driver.id])).rows[0].balance_usd).toBe(15);
    expect((await pool.query("SELECT delivery_count,earnings_total FROM drivers WHERE id=$1", [d.id])).rows[0]).toMatchObject({delivery_count:1,earnings_total:5});
    expect((await pool.query("SELECT actor_id FROM admin_audit_logs WHERE action_type='delivery_force_complete' AND target_id=$1", [deliveryId])).rows).toEqual([{actor_id:superA.id}]);
    expect(flush).toHaveBeenCalled();
  } finally {
    unblock();
    if (complete) await complete.catch(() => {});
    await new Promise<void>(resolve => server.close(() => resolve()));
    vi.restoreAllMocks();
    // Only remove the exact fixture rows, never business data or another test's rows.
    if (deliveryId !== undefined) {
      await pool.query("DELETE FROM notifications WHERE id IN (SELECT notification_id FROM delivery_force_review_events WHERE delivery_id=$1)", [deliveryId]);
      await pool.query("DELETE FROM notifications WHERE reference_id=$1 AND user_id=ANY($2::int[])", [deliveryId, rows]);
      await pool.query("DELETE FROM admin_audit_logs WHERE target_type='delivery' AND target_id=$1", [deliveryId]);
      await pool.query("DELETE FROM deliveries WHERE id=$1", [deliveryId]);
    }
    await pool.query("DELETE FROM wallet_transactions WHERE user_id=ANY($1::int[])", [rows]);
    await pool.query("DELETE FROM promo_wallets WHERE user_id=ANY($1::int[])", [rows]);
    await pool.query("DELETE FROM drivers WHERE user_id=ANY($1::int[])", [rows]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::int[])", [rows]);
  }
}, 45_000);

it.runIf(enabled)("driver decisions enforce scope and serialize competing reviewers", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa") throw new Error("Disposable QA only");
  const run = randomUUID();
  const rows: number[] = [];
  vi.spyOn(notify, "safeNotify").mockResolvedValue(true);
  const noop = () => {};
  const app = express().use(express.json()).use((req, _res, next) => {
    req.log = { info: noop, warn: noop, error: noop, debug: noop };
    next();
  }).use(deliveryRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local listener");
  const base = "http://127.0.0.1:" + address.port;
  const makeUser = async (label: string, role: string, extras: Partial<typeof usersTable.$inferInsert> = {}) => {
    const [u] = await db.insert(usersTable).values({
      name: "QA " + label, email: run + "-" + label + "@example.invalid",
      passwordHash: "!deleted!qa-fixture", country: "Haiti", preferredLanguage: "ht",
      role, isAdmin: role === "admin" || role === "superadmin", isSuperAdmin: role === "superadmin",
      ...extras,
    }).returning({ id: usersTable.id, name: usersTable.name });
    rows.push(u.id);
    return u;
  };
  try {
    const driver = await makeUser("applicant", "user");
    const outside = await makeUser("outside", "admin", { adminScopeCountry: "USA" });
    const reviewer = await makeUser("reviewer", "superadmin");
    const [application] = await db.insert(driverApplicationsTable).values({
      userId: driver.id, firstName: "QA", lastName: "Applicant", country: "Haiti", city: "Delmas",
      dateOfBirth: "1990-01-01", address: "QA", whatsappNumber: "000000000", callPhone: "000000000",
    }).returning({ id: driverApplicationsTable.id });
    const decide = (uid: number, action: string) => fetch(base + "/admin/delivery/applications/" + application.id + "/" + action, {
      method: "PATCH",
      headers: { Authorization: "Bearer " + generateToken(uid, Math.floor(Date.now() / 1000)), "Content-Type": "application/json" },
      body: JSON.stringify({ adminNote: "QA decision" }),
    });
    expect((await decide(driver.id, "approve")).status).toBe(403);
    expect((await decide(outside.id, "approve")).status).toBe(403);
    const [approved, rejected] = await Promise.all([decide(reviewer.id, "approve"), decide(reviewer.id, "reject")]);
    expect([approved.status, rejected.status].sort()).toEqual([200, 409]);
    expect((await decide(reviewer.id, "approve")).status).toBe(409);
    const result = await pool.query("SELECT status FROM driver_applications WHERE id=$1", [application.id]);
    expect(result.rows[0].status).toBe(approved.ok ? "approved" : "rejected");
    const drivers = await pool.query("SELECT status FROM drivers WHERE user_id=$1", [driver.id]);
    expect(drivers.rows).toEqual(approved.ok ? [{ status: "active" }] : []);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    vi.restoreAllMocks();
    await pool.query("DELETE FROM drivers WHERE user_id=ANY($1::int[])", [rows]);
    await pool.query("DELETE FROM driver_applications WHERE user_id=ANY($1::int[])", [rows]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::int[])", [rows]);
  }
}, 45_000);

afterAll(async () => { if (enabled) await pool.end(); });
