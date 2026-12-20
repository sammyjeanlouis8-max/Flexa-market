import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { NextFunction, Request, Response } from "express";
process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "test-only-session-secret-for-wholesale-showstock";

vi.mock("../middlewares/auth", async (original) => ({
  ...await original<typeof import("../middlewares/auth")>(),
  getRole: (user: { role?: string | null } | null | undefined) => user?.role ?? "user",
  requireAuth: (req: Request, _res: Response, next: NextFunction) => {
    const id = Number(req.headers["x-test-user"] ?? 0);
    req.userId = id;
    req.user = {
      id,
      isAdmin: false,
      isSuperAdmin: false,
      role: "user",
      country: "Haiti",
    } as any;
    next();
  },
  optionalAuth: (req: Request, _res: Response, next: NextFunction) => {
    const id = Number(req.headers["x-test-user"] ?? 0);
    if (id > 0) {
      req.userId = id;
      req.user = {
        id,
        isAdmin: false,
        isSuperAdmin: false,
        role: "user",
        country: "Haiti",
      } as any;
    }
    next();
  },
}));

const {
  db,
  usersTable,
  wholesaleProductsTable,
  wholesaleWarehousesTable,
  wholesaleSellerSettingsTable,
} = await import("@workspace/db");
const { eq, sql } = await import("drizzle-orm");
const { default: wholesaleRouter } = await import("../routes/wholesale");

async function withServer<T>(run: (baseUrl: string) => Promise<T>): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use("/api", wholesaleRouter);
  app.use("/api", (await import("../routes/wholesaleQuotes")).default);
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const { port } = server.address() as AddressInfo;
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

const stamp = Date.now();
let sellerId = 0;
let buyerId = 0;
let productId = 0;

beforeAll(async () => {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS wholesale_seller_settings (
      seller_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      company TEXT NOT NULL,
      chat_auto BOOLEAN NOT NULL,
      show_stock BOOLEAN NOT NULL
    )
  `);

  const [seller] = await db.insert(usersTable).values({
    name: "ShowStock Seller",
    email: `ws-showstock-seller-${stamp}@example.com`,
    passwordHash: "x",
    country: "Haiti",
    role: "user",
  } as any).returning({ id: usersTable.id });
  const [buyer] = await db.insert(usersTable).values({
    name: "ShowStock Buyer",
    email: `ws-showstock-buyer-${stamp}@example.com`,
    passwordHash: "x",
    country: "Haiti",
    role: "user",
  } as any).returning({ id: usersTable.id });
  sellerId = seller.id;
  buyerId = buyer.id;

  const [wh] = await db.insert(wholesaleWarehousesTable).values({
    sellerId,
    name: `Depot ${stamp}`,
    country: "Haiti",
    city: "Port-au-Prince",
    address: "1 Test Rd",
    verificationStatus: "verified",
    verifiedAt: new Date(),
    isActive: true,
  } as any).returning({ id: wholesaleWarehousesTable.id });

  const [product] = await db.insert(wholesaleProductsTable).values({
    sellerId,
    warehouseId: wh.id,
    title: `Hidden Stock Product ${stamp}`,
    description: "test",
    unitPrice: 12,
    currency: "USD",
    images: ["https://example.com/p.jpg"],
    category: "Food & Grocery",
    country: "Haiti",
    city: "Port-au-Prince",
    warehouseName: `Depot ${stamp}`,
    warehouseCity: "Port-au-Prince",
    minOrderQty: 5,
    wholesaleUnitType: "bag",
    stockQuantity: 777,
    status: "active",
    contactOnly: true,
  } as any).returning({ id: wholesaleProductsTable.id });
  productId = product.id;

  await db.insert(wholesaleSellerSettingsTable).values({
    sellerId,
    company: "Hidden Stock Co",
    chatAuto: false,
    showStock: false,
  }).onConflictDoUpdate({
    target: wholesaleSellerSettingsTable.sellerId,
    set: { company: "Hidden Stock Co", chatAuto: false, showStock: false },
  });
});

afterAll(async () => {
  if (productId) await db.delete(wholesaleProductsTable).where(eq(wholesaleProductsTable.id, productId));
  if (sellerId) {
    await db.delete(wholesaleSellerSettingsTable).where(eq(wholesaleSellerSettingsTable.sellerId, sellerId));
    await db.delete(wholesaleWarehousesTable).where(eq(wholesaleWarehousesTable.sellerId, sellerId));
    await db.delete(usersTable).where(eq(usersTable.id, sellerId));
  }
  if (buyerId) await db.delete(usersTable).where(eq(usersTable.id, buyerId));
});

describe("wholesale showStock redaction", () => {
  it("hides stockQuantity from buyers when showStock=false", async () => {
    await withServer(async (baseUrl) => {
      const buyerRes = await fetch(`${baseUrl}/api/wholesale/products/${productId}`, {
        headers: { "x-test-user": String(buyerId) },
      });
      expect(buyerRes.status).toBe(200);
      const buyerBody: unknown = await buyerRes.json();
      expect(buyerBody).toEqual(
        expect.objectContaining({
          product: expect.objectContaining({
            stockQuantity: null,
            stockVisible: false,
          }),
        }),
      );

      const sellerRes = await fetch(`${baseUrl}/api/wholesale/products/${productId}`, {
        headers: { "x-test-user": String(sellerId) },
      });
      expect(sellerRes.status).toBe(200);
      const sellerBody: unknown = await sellerRes.json();
      expect(sellerBody).toEqual(
        expect.objectContaining({
          product: expect.objectContaining({
            stockQuantity: 777,
            stockVisible: true,
          }),
        }),
      );
    });
  });

});

it("rolls back the product decrement if depot stock cannot be reserved", async () => {
  const { wholesaleQuotationsTable: quotes, wholesaleQuotationItemsTable: items,
    wholesalePaymentRequestsTable: payments } = await import("@workspace/db");
  const { markWholesalePaymentPaid } = await import("../lib/wholesaleStripe");
  const [quote] = await db.insert(quotes).values({ buyerId, sellerId, publicRef: "QT" + stamp }).returning();
  try {
    await db.insert(items).values({ quotationId: quote.id, productId, title: "Test", quantity: 5, unitPrice: 12 });
    const [request] = await db.insert(payments).values({
      buyerId, sellerId, publicRef: "PR" + stamp, quotationId: quote.id,
      amountMinor: 6000, currency: "USD", stripePaymentIntentId: "pi_test_" + stamp,
    }).returning();
    const input = { paymentRequestId: request.id, amountMinor: 6000, method: "stripe" as const };
    expect(await markWholesalePaymentPaid({...input, currency: "HTG"})).toMatchObject({ok:false, error:"Payment currency mismatch"});
    const failed = await markWholesalePaymentPaid({...input, currency: "usd"});
    expect(failed).toMatchObject({ok:false});
    const [product] = await db.select().from(wholesaleProductsTable).where(eq(wholesaleProductsTable.id, productId));
    expect(product.stockQuantity).toBe(777);
    const [pr] = await db.select().from(payments).where(eq(payments.id, request.id));
    expect(pr.status).toBe("failed");
    expect(pr.orderId).toBeNull();
  } finally {
    await db.delete(payments).where(eq(payments.quotationId, quote.id));
    await db.delete(quotes).where(eq(quotes.id, quote.id));
  }
});

it("reports a comment without deleting it and rejects another user's delete", async () => {
  const { wholesaleProductCommentsTable: comments, wholesaleReportsTable: reports } = await import("@workspace/db");
  const [row] = await db.insert(comments).values({userId: sellerId, productId, body: "Test"}).returning();
  try {
    await withServer(async base => {
      const send = (action: string, actor: number) => fetch(`${base}/api/wholesale/products/${productId}/social`, {
        method: "POST", headers: {"content-type":"application/json", "x-test-user":String(actor)},
        body: JSON.stringify({action, commentId: row.id, country:"Haiti"}),
      });
      expect((await send("delete", buyerId)).status).toBe(403);
      expect((await send("report", sellerId)).status).toBe(400);
      expect((await send("report", buyerId)).status).toBe(200);
      expect((await send("report", buyerId)).status).toBe(200);
      expect(await db.select().from(reports).where(eq(reports.productId, productId))).toHaveLength(1);
      expect(await db.select().from(comments).where(eq(comments.id, row.id))).toHaveLength(1);
    });
  } finally {
    await db.delete(reports).where(eq(reports.productId, productId));
    await db.delete(comments).where(eq(comments.id, row.id));
  }
});

it("creates only one order for concurrent payment requests and exposes only published rating totals", async () => {
  const { wholesaleQuotationsTable: quotes, wholesaleOrdersTable: orders,
    wholesaleReviewsTable: reviews, wholesalePaymentRequestsTable: payments } = await import("@workspace/db");
  const [quote] = await db.insert(quotes).values({ buyerId, sellerId, publicRef: "CQ" + stamp,
    status: "accepted", totalMinor: 6000, currency: "USD" }).returning();
  const byQuote = eq(orders.quotationId, quote.id);
  try {
    await withServer(async base => {
      const send = (actor:number) => fetch(`${base}/api/wholesale/quotations/${quote.id}/payment-request`, {
        method:"POST", headers:{"x-test-user":String(actor)},
      });
      expect((await send(buyerId)).status).toBe(403);
      const responses = await Promise.all([send(sellerId),send(sellerId)]);
      expect(responses.map(r => r.status).sort()).toEqual([200,201]);
      const saved = await db.select().from(orders).where(byQuote);
      expect(saved).toHaveLength(1);
      expect(await db.select().from(payments).where(eq(payments.quotationId, quote.id))).toHaveLength(1);
      await db.update(orders).set({status:"delivered",paidAt:new Date()}).where(byQuote);
      const rate = (overallRating:number) => fetch(`${base}/api/wholesale/orders/${saved[0].id}/review`, {
        method:"POST", headers:{"x-test-user":String(buyerId),"content-type":"application/json"},
        body:JSON.stringify({overallRating,comment:"private test text"}),
      });
      expect((await rate(9)).status).toBe(400);
      expect((await rate(4)).status).toBe(201);
      expect((await rate(5)).status).toBe(409);
      const ratings = async () => {
        const response = await fetch(`${base}/api/wholesale/stores/${sellerId}?country=Haiti`);
        expect(response.status).toBe(200);
        return (await response.json() as {ratings: unknown[]}).ratings;
      };
      expect(await ratings()).toEqual([{stars:4,count:1}]);
      await db.update(reviews).set({status:"hidden"}).where(eq(reviews.sellerId,sellerId));
      expect(await ratings()).toEqual([]);
    });
  } finally {
    await db.delete(reviews).where(eq(reviews.sellerId,sellerId));
    await db.delete(payments).where(eq(payments.quotationId, quote.id));
    await db.delete(orders).where(byQuote);
    await db.delete(quotes).where(eq(quotes.id,quote.id));
  }
});

it("sends revised quantities, deduplicates retries and keeps private stock out of chat", async () => {
  const { conversationsTable, messagesTable, wholesaleInquiriesTable } = await import("@workspace/db");
  await withServer(async base => {
    let conversationId = 0;
    try {
      for (const [qty, inserted] of [[5, true], [6, true], [6, false], [5, true]] as const) {
        const response = await fetch(`${base}/api/wholesale/conversations`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-test-user": String(buyerId) },
          body: JSON.stringify({ sellerId, productId, qty }),
        });
        expect(response.ok).toBe(true);
        const result = await response.json() as { id: number; cardInserted: boolean };
        conversationId ||= result.id;
        expect(result).toMatchObject({ id: conversationId, cardInserted: inserted });
      }
      const messages = await db.select().from(messagesTable)
        .where(eq(messagesTable.conversationId, conversationId)).orderBy(messagesTable.id);
      const cards = messages.map(row => JSON.parse(row.content));
      expect(cards.map(card => card.qty)).toEqual([5, 6, 5]);
      expect(cards.every(card => card.stockQuantity == null)).toBe(true);
    } finally {
      if (conversationId) {
        await db.delete(wholesaleInquiriesTable).where(eq(wholesaleInquiriesTable.conversationId, conversationId));
        await db.delete(messagesTable).where(eq(messagesTable.conversationId, conversationId));
        await db.delete(conversationsTable).where(eq(conversationsTable.id, conversationId));
      }
    }
  });
});
