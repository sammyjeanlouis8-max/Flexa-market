import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { NextFunction, Request, Response } from "express";
process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "test-only-session-secret-for-wholesale-showstock";

vi.mock("../middlewares/auth", () => ({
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
