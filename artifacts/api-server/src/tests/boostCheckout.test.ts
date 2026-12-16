import { describe, expect, it, vi } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { isDigitalPurchaseInitiation } from "../middlewares/androidDigitalPurchaseGuard";

vi.mock("../middlewares/auth", async (original) => ({
  ...await original<typeof import("../middlewares/auth")>(),
  requireAuth(req: Request, _res: Response, next: NextFunction) {
    req.userId = Number(req.get("x-test-user"));
    next();
  },
  requireCardNotBlocked: (_req: Request, _res: Response, next: NextFunction) => next(),
  requireNotRestricted: (_req: Request, _res: Response, next: NextFunction) => next(),
}));

it("classifies the real renewal endpoint as digital, leaving draft creation available", () => {
  expect(isDigitalPurchaseInitiation("POST", "/booster/campaigns/21/renew")).toBe(true);
  expect(isDigitalPurchaseInitiation("POST", "/booster/campaigns", "draft")).toBe(false);
  expect(isDigitalPurchaseInitiation("POST", "/booster/campaigns")).toBe(true);
  expect(isDigitalPurchaseInitiation("POST", "/api/booster/campaigns/", "launch")).toBe(true);
  expect(isDigitalPurchaseInitiation("POST", "/booster/campaigns/21/renew", "draft")).toBe(true);
});

describe.skipIf(process.env.BOOST_TEST_DATABASE !== "local")("local Boost Wallet integration", () => {
  it("blocks native payments, rolls back failed activation and charges once on concurrent renewal", async () => {
    const { db, usersTable, categoriesTable, listingsTable, boostsTable, promoWalletTable, walletTransactionsTable } = await import("@workspace/db");
    const { deductWalletHybrid } = await import("../routes/wallet");
    const { default: router } = await import("../routes/boosterPro");
    const app = express();
    app.use(express.json(), router);
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const stamp = Date.now();
    const [seller] = await db.insert(usersTable).values({
      name: "Boost test", email: `boost-${stamp}@example.com`, country: "Haiti", passwordHash: "x",
    }).returning();
    const [category] = await db.insert(categoriesTable).values({ name: "test", slug: `boost-${stamp}` }).returning();
    try {
      const [listing] = await db.insert(listingsTable).values({
        title: "Test video", description: "Promo", sellerId: seller.id, categoryId: category.id,
        country: "Haiti", location: "Haiti", price: 0, status: "hidden", moderationStatus: "approved",
        boostVideoUrl: "/test/video.mp4", lifecycleStatus: "published",
      }).returning();
      const [boost] = await db.insert(boostsTable).values({
        userId: seller.id, listingId: listing.id, paymentStatus: "paid", plan: "1day",
        price: 2, budget: 2, expiresAt: new Date(Date.now() - 60000),
      }).returning();
      await db.insert(promoWalletTable).values({ userId: seller.id, balanceUsd: 100, promoBalance: 3 });
      const renew = (ua = "Browser", confirmedUsd = 10) => fetch(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}/booster/campaigns/${boost.id}/renew`,
        { method: "POST", headers: { "content-type": "application/json", origin: "https://flexamarket.com",
          "user-agent": ua, "x-test-user": String(seller.id) },
          body: JSON.stringify({ durationDays: 7, confirmedUsd }) },
      ).then(res => res.status);
      expect(await renew("FlexaMarketAndroid/1")).toBe(403);
      expect(await renew("FlexaMarketiOS/1")).toBe(403);
      expect(await renew("Browser", 2)).toBe(409);
      await expect(deductWalletHybrid(seller.id, 10, "test", "boost_debit", seller.id, async () => {
        throw new Error("activation failed");
      })).rejects.toThrow("activation failed");
      const balance = async () => (await db.select().from(promoWalletTable).where(eq(promoWalletTable.userId, seller.id)))[0];
      expect(await balance()).toMatchObject({ balanceUsd: 100, promoBalance: 3 });
      expect((await Promise.all([renew(), renew()])).sort()).toEqual([201, 409]);
      expect(await balance()).toMatchObject({ balanceUsd: 93, promoBalance: 0 });
      const rows = await db.select().from(boostsTable).where(eq(boostsTable.userId, seller.id));
      expect(rows).toHaveLength(2);
      expect(rows.find(row => row.id !== boost.id)).toMatchObject({ budget: 10, durationDays: 7, campaignStatus: "active" });
    } finally {
      server.close();
      await db.delete(walletTransactionsTable).where(eq(walletTransactionsTable.userId, seller.id));
      await db.delete(promoWalletTable).where(eq(promoWalletTable.userId, seller.id));
      await db.delete(boostsTable).where(eq(boostsTable.userId, seller.id));
      await db.delete(listingsTable).where(eq(listingsTable.sellerId, seller.id));
      await db.delete(categoriesTable).where(eq(categoriesTable.id, category.id));
      await db.delete(usersTable).where(eq(usersTable.id, seller.id));
    }
  }, 20000);
});
