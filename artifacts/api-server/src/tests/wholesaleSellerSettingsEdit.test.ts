import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { NextFunction, Request, Response } from "express";
import { readFileSync } from "node:fs";
import { join } from "node:path";

process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "test-only-session-secret-for-wholesale-seller";

vi.mock("../middlewares/auth", async (original) => ({
  ...await original<typeof import("../middlewares/auth")>(),
  optionalAuth: (req: Request, _res: Response, next: NextFunction) => { req.userId = Number(req.headers["x-test-user"]); next(); },
  getRole: (user: { role?: string | null } | null | undefined) => user?.role ?? "user",
  requireAuth: (req: Request, _res: Response, next: NextFunction) => {
    const id = Number(req.headers["x-test-user"] ?? 0);
    req.userId = id;
    req.user = {
      id,
      isAdmin: !req.headers["x-test-member"],
      isSuperAdmin: false,
      adminScopeCountry: req.headers["x-test-country"] ?? null,
      role: req.headers["x-test-member"] ? "user" : "admin",
    } as any;
    next();
  },
}));

const { db, usersTable, wholesalePaymentRequestsTable, wholesaleOrdersTable, wholesaleQuotationsTable, wholesaleReportsTable, wholesaleProductsTable, wholesaleWarehousesTable, wholesaleSellerSettingsTable, wholesaleInventoryTable } =
  await import("@workspace/db");
const { eq, sql } = await import("drizzle-orm");
const { default: wholesaleRouter } = await import("../routes/wholesale");

const { default: commerceRouter } = await import("../routes/wholesaleQuotes");

async function withServer<T>(run: (baseUrl: string) => Promise<T>): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use("/api", wholesaleRouter);
  app.use("/api", commerceRouter);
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
let sellerA = 0;
let sellerB = 0;
let productId = 0;
let warehouseId = 0;

beforeAll(async () => {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS wholesale_seller_settings (
      seller_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      company TEXT NOT NULL,
      chat_auto BOOLEAN NOT NULL,
      show_stock BOOLEAN NOT NULL
    )
  `);

  const [a] = await db.insert(usersTable).values({
    name: "Wholesale Seller A",
    email: `ws-seller-a-${stamp}@example.com`,
    passwordHash: "x",
    country: "Haiti",
    role: "admin",
    isAdmin: true,
  } as any).returning({ id: usersTable.id });
  const [b] = await db.insert(usersTable).values({
    name: "Wholesale Seller B",
    email: `ws-seller-b-${stamp}@example.com`,
    passwordHash: "x",
    country: "Haiti",
    role: "admin",
    isAdmin: true,
  } as any).returning({ id: usersTable.id });
  sellerA = a.id;
  sellerB = b.id;

  const [wh] = await db.insert(wholesaleWarehousesTable).values({
    sellerId: sellerA,
    name: "Test Delmas Depot",
    country: "Haiti",
    city: "Delmas",
    address: "1 Test St",
    verificationStatus: "verified",
    isActive: true,
  }).returning();
  warehouseId = wh.id;

  const [product] = await db.insert(wholesaleProductsTable).values({
    sellerId: sellerA,
    warehouseId,
    title: "Original Rice Bags",
    description: "test",
    unitPrice: 28.5,
    currency: "USD",
    country: "Haiti",
    city: "Delmas",
    warehouseName: wh.name,
    warehouseCity: wh.city,
    stockQuantity: 420,
    status: "active",
  }).returning();
  productId = product.id;
});

beforeEach(async () => {
  await db.delete(wholesaleSellerSettingsTable).where(
    sql`${wholesaleSellerSettingsTable.sellerId} in (${sellerA}, ${sellerB})`,
  );
});

afterAll(async () => {
  if (productId) {
    await db.delete(wholesaleInventoryTable).where(eq(wholesaleInventoryTable.productId, productId));
    await db.delete(wholesaleProductsTable).where(eq(wholesaleProductsTable.id, productId));
  }
  if (warehouseId) {
    await db.delete(wholesaleWarehousesTable).where(eq(wholesaleWarehousesTable.id, warehouseId));
  }
  // Both temporary accounts participate as recipient and actor. Other local
  // suites can notify all test admins, so removing only disputes is insufficient.
  for (const id of [sellerA, sellerB]) {
    if (!id) continue;
    await db.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM notifications WHERE user_id = ${id} OR actor_id = ${id}`);
      await tx.delete(usersTable).where(eq(usersTable.id, id));
    });
  }
});

describe("wholesale seller product edit + stock 0", () => {
  it("persists title, price, and stock 0 across save and reload", async () => {
    await withServer(async (baseUrl) => {
      const patch = await fetch(`${baseUrl}/api/wholesale/products/${productId}`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          "x-test-user": String(sellerA),
        },
        body: JSON.stringify({
          title: "Updated Cement Bags",
          unitPrice: 19.75,
          stockQuantity: 0,
        }),
      });
      expect(patch.status).toBe(200);
      const saved: unknown = await patch.json();
      expect(saved).toEqual(
        expect.objectContaining({
          product: expect.objectContaining({
            title: "Updated Cement Bags",
            unitPrice: 19.75,
            stockQuantity: 0,
          }),
        }),
      );

      const reload = await fetch(`${baseUrl}/api/wholesale/products/${productId}`, {
        headers: { "x-test-user": String(sellerA) },
      });
      expect(reload.status).toBe(200);
      const body: unknown = await reload.json();
      expect(body).toEqual(
        expect.objectContaining({
          product: expect.objectContaining({
            title: "Updated Cement Bags",
            unitPrice: 19.75,
            stockQuantity: 0,
          }),
        }),
      );

      const [inv] = await db.select().from(wholesaleInventoryTable)
        .where(eq(wholesaleInventoryTable.productId, productId));
      expect(inv?.stockQuantity).toBe(0);
    });
  });
});

describe("wholesale seller settings isolation", () => {
  it("saves per seller and does not leak across accounts", async () => {
    await withServer(async (baseUrl) => {
      const putA = await fetch(`${baseUrl}/api/wholesale/seller/settings`, {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          "x-test-user": String(sellerA),
        },
        body: JSON.stringify({ company: "Caribbean Bulk Co", chatAuto: true, showStock: false, hours: { mon: "09:00-17:00" } }),
      });
      expect(putA.status).toBe(200);
      expect(await putA.json()).toEqual({
        settings: { logoUrl: null, coverUrl: null, company: "Caribbean Bulk Co", chatAuto: true, showStock: false, hours: { mon: "09:00-17:00" } },
      });

      const putB = await fetch(`${baseUrl}/api/wholesale/seller/settings`, {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          "x-test-user": String(sellerB),
        },
        body: JSON.stringify({ company: "Nord Supply", chatAuto: false, showStock: true }),
      });
      expect(putB.status).toBe(200);

      // Settings-only clients omit hours. Saving again must preserve the depot schedule.
      const update = await fetch(`${baseUrl}/api/wholesale/seller/settings`, {
        method: "PUT",
        headers: { "content-type": "application/json", "x-test-user": String(sellerA) },
        body: JSON.stringify({ company: "Caribbean Bulk Co", chatAuto: false, showStock: false }),
      });
      expect(update.status).toBe(200);
      const getA = await fetch(`${baseUrl}/api/wholesale/seller/settings`, {
        headers: { "x-test-user": String(sellerA) },
      });
      const getB = await fetch(`${baseUrl}/api/wholesale/seller/settings`, {
        headers: { "x-test-user": String(sellerB) },
      });
      expect(getA.status).toBe(200);
      expect(getB.status).toBe(200);
      expect(await getA.json()).toEqual({
        settings: { logoUrl: null, coverUrl: null, company: "Caribbean Bulk Co", chatAuto: false, showStock: false, hours: { mon: "09:00-17:00" } },
      });
      expect(await getB.json()).toEqual({
        settings: { logoUrl: null, coverUrl: null, company: "Nord Supply", chatAuto: false, showStock: true, hours: {} },
      });
    });
  });
});

describe("wholesale free plans + search empty UX (source)", () => {
  const root = join(import.meta.dirname, "../../..");

  it("shows free wholesale copy and drops paid plan onboarding step", () => {
    const plansWeb = readFileSync(join(root, "marketplace/src/pages/wholesale/WholesaleSellerPlans.tsx"), "utf8");
    const plansMobile = readFileSync(join(root, "mobile/app/wholesale/seller/plans.tsx"), "utf8");
    const onboarding = readFileSync(join(root, "marketplace/src/pages/wholesale/WholesaleOnboarding.tsx"), "utf8");
    const locales = readFileSync(join(root, "marketplace/src/i18n/wholesaleLocales.ts"), "utf8");
    const demo = readFileSync(join(root, "marketplace/src/lib/wholesaleDemo.ts"), "utf8");

    expect(locales).toMatch(/Flexa Wholesale is currently free/);
    expect(locales).toMatch(/Flexa Wholesale gratis pou kounye a/);
    expect(plansWeb).toMatch(/wholesale\.plansFreeLaunch/);
    expect(plansWeb).not.toMatch(/WHOLESALE_PLANS|\$29|Choose/);
    expect(plansMobile).toMatch(/id: "free".*selectable: true/);
    expect(onboarding).not.toMatch(/wholesale\/seller\/plans|stepPlan/);
    expect(demo).not.toMatch(/WHOLESALE_PLANS/);
  });

  it("shows localized empty-search copy only after a finished search", () => {
    const search = readFileSync(join(root, "mobile/app/wholesale/search.tsx"), "utf8");
    const ht = readFileSync(join(root, "mobile/locales/wholesaleHt.ts"), "utf8");
    expect(ht).toMatch(/wholesale_noSearchMatches:\s*"Pa gen pwodwi ki koresponn ak rechèch ou a\."/);
    expect(search).toMatch(/setSearched\(true\)/);
    expect(search).toMatch(/t\("wholesale_noSearchMatches"\)/);
    expect(search).toMatch(/hasMore=\{hasMore\}/);
    expect(search).not.toMatch(/No matches in/);
  });
});

it("filters active wholesale flags before pagination and returns disjoint pages", async () => {
  const rows = await db.insert(wholesaleProductsTable).values(
    Array.from({ length: 228 }, (_, i) => ({
      sellerId: sellerA,
      country: i === 27 ? "Canada" : "Haiti",
      warehouseId: i === 0 || i === 27 ? null : warehouseId,
      title: `flag-check-${stamp}-${i}`,
      unitPrice: 10,
      status: i === 26 ? "draft" : "active",
      images: i >= 1 && i <= 26 ? [] : ["https://example.com/product.jpg"],
    })),
  ).returning({ id: wholesaleProductsTable.id });
  try {
    await withServer(async base => {
      async function read(page: number) {
        const response = await fetch(`${base}/api/wholesale/admin/flags?page=${page}`, {
          headers: { "x-test-user": String(sellerA), "x-test-country": "Haiti" },
        });
        expect(response.status).toBe(200);
        return await response.json() as { products: Array<{ id: number }>; hasMore: boolean };
      }
      const first = await read(1);
      const second = await read(2);
      expect(first.hasMore).toBe(true);
      expect(first.products).toHaveLength(25);
      expect(first.products.map(p => p.id)).toEqual(rows.slice(1, 26).reverse().map(p => p.id));
      expect(second.products[0].id).toBe(rows[0].id);
    });
  } finally {
    await db.delete(wholesaleProductsTable).where(sql`${wholesaleProductsTable.sellerId} = ${sellerA}
      AND ${wholesaleProductsTable.title} LIKE ${'flag-check-' + stamp + '-%'}`);
  }
});

it("separates Connect eligibility from actual payout confirmation", async () => {
  await withServer(async base => {
    for (const [account, status, ready] of [
      [null, "active", false],
      ["acct_test", "pending", false],
      ["acct_test", "active", true],
    ] as const) {
      await db.update(usersTable).set({ stripeAccountId: account, stripeAccountStatus: status })
        .where(eq(usersTable.id, sellerA));
      const response = await fetch(`${base}/api/wholesale/seller/earnings`, {
        headers: { "x-test-user": String(sellerA) },
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ connectReady: ready, payoutsClaimed: null });
    }
  });
});

it("counts every paid order per currency while bounding only recent seller details", async () => {
  const [quote] = await db.insert(wholesaleQuotationsTable).values({
    publicRef: `earnings-quote-${stamp}`, buyerId: sellerB, sellerId: sellerA,
  }).returning({ id: wholesaleQuotationsTable.id });
  try {
    const paidAt = new Date();
    await db.insert(wholesaleOrdersTable).values(Array.from({ length: 206 }, (_, i) => ({
      publicRef: `earnings-${stamp}-${i}`,
      quotationId: quote.id,
      buyerId: i === 203 ? sellerA : sellerB,
      sellerId: i === 203 ? sellerB : sellerA,
      status: i === 204 ? "refunded" : i === 205 ? "cancelled" : i === 202 ? "awaiting_payment" : "delivered",
      paidAt: i === 202 ? null : paidAt,
      currency: i === 0 ? "HTG" : "USD",
      totalMinor: i === 0 ? 12345 : 101,
    })));
    await withServer(async base => {
      const response = await fetch(`${base}/api/wholesale/seller/earnings`, {
        headers: { "x-test-user": String(sellerA) },
      });
      expect(response.status).toBe(200);
      const data = await response.json() as {
        closedDeals: number; totals: unknown[]; deals: { publicRef: string; currency: string }[];
      };
      expect(data.closedDeals).toBe(202);
      expect(data.deals).toHaveLength(200);
      expect(data.deals[0].publicRef).toBe(`earnings-${stamp}-201`);
      expect(data.deals.every(row => row.currency === "USD")).toBe(true);
      expect(data.totals).toEqual([
        { currency: "HTG", totalMinor: 12345, total: 123.45, orderCount: 1 },
        { currency: "USD", totalMinor: 20301, total: 203.01, orderCount: 201 },
      ]);
      const pages = await Promise.all([1, 2, 3].map(async page => {
        const response = await fetch(`${base}/api/wholesale/orders?role=seller&page=${page}`, {
          headers: { "x-test-user": String(sellerA) },
        });
        expect(response.status).toBe(200);
        return await response.json() as { orders: { id: number }[]; hasMore: boolean };
      }));
      expect(pages.map(page => page.orders.length)).toEqual([80, 80, 45]);
      expect(pages.map(page => page.hasMore)).toEqual([true, true, false]);
      expect(new Set(pages.flatMap(page => page.orders.map(order => order.id))).size).toBe(205);
    });
  } finally {
    await db.delete(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.quotationId, quote.id));
    await db.delete(wholesaleQuotationsTable).where(eq(wholesaleQuotationsTable.id, quote.id));
  }
});

it("paginates reports independently of disputes and keeps the same regional counts", async () => {
  const rows = await db.insert(wholesaleReportsTable).values(Array.from({ length: 101 }, (_, i) => ({
    reporterId: sellerB, productId, sellerId: sellerA, reason: `case-${i}`,
    details: "Test report", status: i === 0 ? "resolved" : "open",
  }))).returning({ id: wholesaleReportsTable.id });
  try {
    await withServer(async base => {
      async function read(page: number) {
        const response = await fetch(`${base}/api/wholesale/admin/reports?page=${page}`, {
          headers: { "x-test-user": String(sellerA), "x-test-country": "Haiti" },
        });
        expect(response.status).toBe(200);
        return await response.json() as {
          overview: { openReports: number; totalReports: number }; reports: { id: number }[];
        };
      }
      const first = await read(1);
      const second = await read(2);
      expect(first.overview.totalReports).toBeGreaterThanOrEqual(101);
      expect(first.overview.openReports).toBeGreaterThanOrEqual(100);
      expect(first.overview).toEqual(second.overview);
      expect(first.reports).toHaveLength(100);
      expect(second.reports[0]).toMatchObject({
        id: rows[0].id, reason: "case-0", details: "Test report", status: "resolved", productId, sellerId: sellerA,
      });
      expect(first.reports.some(row => row.id === rows[0].id)).toBe(false);
    });
  } finally {
    await db.delete(wholesaleReportsTable).where(eq(wholesaleReportsTable.productId, productId));
  }
});

it("prevents stale shipping, delivery and dispute actions across order endpoints", async () => {
  const [quote] = await db.insert(wholesaleQuotationsTable).values({
    publicRef: `state-quote-${stamp}`, buyerId: sellerB, sellerId: sellerA,
  }).returning({ id: wholesaleQuotationsTable.id });
  try {
    const [order] = await db.insert(wholesaleOrdersTable).values({
      publicRef: `state-${stamp}`, quotationId: quote.id, buyerId: sellerB, sellerId: sellerA,
      status: "processing", paidAt: new Date(), fulfillmentMode: "carrier", totalMinor: 100,
    }).returning();
    await withServer(async base => {
      const send = async (action: string, user: number, body: object = {}, admin = false) => {
        const response = await fetch(`${base}/api/wholesale/orders/${order.id}/${action}`, {
          method: action === "status" ? "PATCH" : "POST",
          headers: { "content-type": "application/json", "x-test-user": String(user),
            ...(!admin ? { "x-test-member": "1" } : {}) },
          body: JSON.stringify(body),
        });
        return response.status;
      };
      const race = async (action: string, user: number, body: object) =>
        (await Promise.all([send(action, user, body), send(action, user, body)])).sort();
      const tracking = { carrier: "Parcel", trackingNumber: "123" };
      expect(await send("confirm-delivered", sellerB)).toBe(409);
      expect(await send("review", sellerB, { overallRating: 5 })).toBe(400);
      expect(await race("ship", sellerA, tracking)).toEqual([200, 409]);
      expect(await send("status", sellerB, { status: "out_for_delivery" })).toBe(403);
      expect(await race("confirm-delivered", sellerB, {})).toEqual([200, 409]);
      expect(await race("disputes", sellerB, { reason: "Broken" })).toEqual([201, 409]);
      expect(await send("status", sellerB, { status: "delivered" })).toBe(403);
      expect(await send("status", sellerA, { status: "refunded" }, true)).toBe(200);
      expect(await send("ship", sellerA, tracking)).toBe(409);
      expect(await send("confirm-delivered", sellerB)).toBe(409);
      expect(await send("disputes", sellerB, { reason: "Again" })).toBe(409);
      const events = await db.execute(sql`select to_status from wholesale_order_events where order_id = ${order.id} order by id`);
      expect(events.rows.map(row => row.to_status)).toEqual(["shipped", "delivered", "disputed", "refunded"]);
      const disputes = await db.execute(sql`select status from wholesale_disputes where order_id = ${order.id}`);
      expect(disputes.rows).toEqual([{ status: "resolved" }]);
    });
  } finally {
    await db.delete(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.quotationId, quote.id));
    await db.delete(wholesaleQuotationsTable).where(eq(wholesaleQuotationsTable.id, quote.id));
  }
});

it("cancels only untouched pending payment requests with their buyer order", async () => {
  const [quote] = await db.insert(wholesaleQuotationsTable).values({
    publicRef: `cancel-quote-${stamp}`, buyerId: sellerB, sellerId: sellerA,
  }).returning({ id: wholesaleQuotationsTable.id });
  try {
    await withServer(async base => {
      for (const started of [false, true]) {
        const common = { quotationId: quote.id, sellerId: sellerA, buyerId: sellerB };
        const [payment] = await db.insert(wholesalePaymentRequestsTable).values({
          ...common, publicRef: `payment-${stamp}-${started}`, amountMinor: 100,
          termsAcceptedAt: started ? new Date() : null,
        }).returning();
        const [order] = await db.insert(wholesaleOrdersTable).values({
          ...common, publicRef: `cancel-${stamp}-${started}`, paymentRequestId: payment.id, totalMinor: 100,
        }).returning();
        const response = await fetch(`${base}/api/wholesale/orders/${order.id}/status`, {
          method: "PATCH", body: JSON.stringify({ status: "cancelled" }),
          headers: { "content-type": "application/json", "x-test-user": String(sellerB), "x-test-member": "1" },
        });
        expect(response.status).toBe(started ? 409 : 200);
        const [result] = await db.select().from(wholesalePaymentRequestsTable).where(eq(wholesalePaymentRequestsTable.id, payment.id));
        const [updated] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, order.id));
        expect(result.status).toBe(started ? "pending" : "cancelled");
        expect(updated.status).toBe(started ? "awaiting_payment" : "cancelled");
      }
    });
  } finally {
    await db.delete(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.quotationId, quote.id));
    await db.delete(wholesalePaymentRequestsTable).where(eq(wholesalePaymentRequestsTable.quotationId, quote.id));
    await db.delete(wholesaleQuotationsTable).where(eq(wholesaleQuotationsTable.id, quote.id));
  }
});

it("blocks participation on both sides of a quote, including legacy self-payments", async () => {
  const [quote] = await db.insert(wholesaleQuotationsTable).values({
    publicRef: `self-quote-${stamp}`, buyerId: sellerA, sellerId: sellerA, status: "accepted",
  }).returning();
  try {
    const [payment] = await db.insert(wholesalePaymentRequestsTable).values({
      quotationId: quote.id, buyerId: sellerA, sellerId: sellerA,
      publicRef: `self-payment-${stamp}`, amountMinor: 100,
    }).returning();
    await withServer(async base => {
      for (const path of [
        `quotations/${quote.id}/respond`,
        `quotations/${quote.id}/payment-request`,
        `payment-requests/${payment.id}/checkout`,
      ]) {
        const response = await fetch(`${base}/api/wholesale/${path}`, {
          method: "POST",
          headers: { "x-test-user": String(sellerA) },
        });
        expect(response.status).toBe(403);
        expect(await response.json()).toMatchObject({ code: "SELF_INTERACTION_NOT_ALLOWED" });
      }
    });
  } finally {
    await db.delete(wholesalePaymentRequestsTable).where(eq(wholesalePaymentRequestsTable.quotationId, quote.id));
    await db.delete(wholesaleQuotationsTable).where(eq(wholesaleQuotationsTable.id, quote.id));
  }
});

it("rejects fractional, overflowing and below-minimum custom quote lines", async () => {
  await withServer(async base => {
    for (const quantity of [2.5, 2147483648, 1]) {
      const response = await fetch(`${base}/api/wholesale/quotations`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-user": String(sellerA) },
        body: JSON.stringify({
          buyerId: sellerB,
          items: [{ title: "Bulk package", quantity, minOrderQty: 2, unitPrice: 3 }],
        }),
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: "INVALID_WHOLESALE_QUANTITY" });
    }
  });
});
