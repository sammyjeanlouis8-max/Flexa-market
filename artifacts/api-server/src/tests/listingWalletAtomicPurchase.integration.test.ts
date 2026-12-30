import { afterAll, expect, it, vi } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import {
  db, pool, usersTable, categoriesTable, listingsTable, transactionsTable,
  promoWalletTable, walletTransactionsTable, notificationsTable,
} from "@workspace/db";
import { generateToken } from "../lib/auth";
import listingRouter from "../routes/listings";
import * as webPush from "../lib/push";
import * as expoPush from "../lib/expo-push";

const enabled = process.env.FLEXA_LISTING_WALLET_DB_TEST === "1";

it.runIf(enabled)("failed listing purchase rolls back stock, locked promo, real balance, referral surcharge and wallet ledger", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa") {
    throw new Error("Only disposable loopback flexa_qa is permitted");
  }
  const stamp = randomUUID();
  const users: number[] = [];
  let categoryId: number | undefined;
  let listingId: number | undefined;
  const noop = () => {};
  const web = vi.spyOn(webPush, "sendPushToUser").mockResolvedValue(undefined);
  const expo = vi.spyOn(expoPush, "sendExpoPushToUser").mockResolvedValue({
    devicesFound: 0, attemptedDevices: 0, acceptedDevices: 0, failedDevices: 0, skippedByPreference: false,
  });
  const sellerAlert = vi.spyOn(expoPush, "sendNewOrderAlertsForSeller").mockResolvedValue(undefined);
  const app = express().use(express.json()).use((req, _res, next) => {
    req.log = { info: noop, warn: noop, error: noop, debug: noop };
    next();
  }).use(listingRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const makeUser = async (label: string, referredByUserId?: number) => {
      const [user] = await db.insert(usersTable).values({
        name: "QA " + label, email: stamp + "-" + label + "@example.invalid",
        country: "Haiti", passwordHash: "!deleted!qa-fixture", referredByUserId,
      }).returning({ id: usersTable.id });
      users.push(user.id);
      return user.id;
    };
    const referrer = await makeUser("referrer");
    const buyer = await makeUser("buyer", referrer);
    const seller = await makeUser("seller");
    const [category] = await db.insert(categoriesTable).values({ name: "QA test", slug: "qa-" + stamp }).returning();
    categoryId = category.id;
    const [listing] = await db.insert(listingsTable).values({
      title: "QA item", description: "synthetic fixture", price: 20, currency: "USD", country: "Haiti",
      location: "Delmas", city: "Delmas", categoryId, sellerId: seller, stockQuantity: 2,
      status: "available", moderationStatus: "approved", images: ["https://example.invalid/qa-listing.jpg"],
    }).returning();
    listingId = listing.id;
    await db.insert(promoWalletTable).values({ userId: buyer, balanceUsd: 100, promoBalance: 3 });
    const paymentRef = "qa-duplicate-" + stamp;
    // Reserve the unique reference before the request. The actual order INSERT
    // will fail inside PostgreSQL after the wallet debit and stock update.
    await db.insert(transactionsTable).values({ userId: buyer, type: "purchase", amount: 20,
      paymentMethod: "wallet", paymentStatus: "completed", paymentRef });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No local listener");
    const response = await fetch("http://127.0.0.1:" + address.port + "/listings/" + listingId + "/purchase", {
      method: "POST",
      headers: { Authorization: "Bearer " + generateToken(buyer), "Content-Type": "application/json", "User-Agent": "FlexaMarket QA Web" },
      body: JSON.stringify({ paymentMethod: "wallet", paymentRef, deliveryMethod: "pickup",
        shipping: { name: "QA buyer", phone: "50900000000", street: "QA street", city: "Delmas", region: "Ouest" } }),
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "This payment reference has already been used" });
    const [wallet] = await db.select().from(promoWalletTable).where(eq(promoWalletTable.userId, buyer));
    expect(wallet).toMatchObject({ balanceUsd: 100, promoBalance: 3 });
    expect(await db.select().from(walletTransactionsTable).where(eq(walletTransactionsTable.userId, buyer))).toHaveLength(0);
    const [unchanged] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
    expect(unchanged).toMatchObject({ status: "available", stockQuantity: 2 });
    expect(await db.select().from(transactionsTable).where(eq(transactionsTable.paymentRef, paymentRef))).toHaveLength(1);
    expect(web).not.toHaveBeenCalled();
    expect(expo).not.toHaveBeenCalled();
    expect(sellerAlert).not.toHaveBeenCalled();
  } finally {
    server.close();
    vi.restoreAllMocks();
    if (users.length) {
      await db.delete(notificationsTable).where(inArray(notificationsTable.userId, users));
      await db.delete(walletTransactionsTable).where(inArray(walletTransactionsTable.userId, users));
      await db.delete(transactionsTable).where(inArray(transactionsTable.userId, users));
      await db.delete(promoWalletTable).where(inArray(promoWalletTable.userId, users));
    }
    if (listingId) await db.delete(listingsTable).where(eq(listingsTable.id, listingId));
    if (categoryId) await db.delete(categoriesTable).where(eq(categoriesTable.id, categoryId));
    if (users.length) await db.delete(usersTable).where(inArray(usersTable.id, users));
  }
}, 45000);

afterAll(async () => { if (enabled) await pool.end(); });
