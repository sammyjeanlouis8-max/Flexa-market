/**
 * Admin moderation routes — real Express app + real Postgres (auth middleware stubbed to a
 * super-admin). No AI is involved in these routes.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { NextFunction, Request, Response } from "express";
process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "test-only-session-secret-admin-moderation";

vi.mock("../middlewares/auth", async (original) => {
  const real = await original<typeof import("../middlewares/auth")>();
  const attach = (req: Request) => {
    const id = Number(req.headers["x-test-user"] ?? 0);
    req.userId = id;
    req.user = { id, isAdmin: true, isSuperAdmin: true, role: "superadmin", country: "Haiti" } as any;
  };
  return {
    ...real,
    requireAuth: (req: Request, _res: Response, next: NextFunction) => { attach(req); next(); },
    optionalAuth: (req: Request, _res: Response, next: NextFunction) => { attach(req); next(); },
    requireRole: () => (req: Request, _res: Response, next: NextFunction) => { attach(req); next(); },
  };
});

const { db, adminLogsTable, usersTable, categoriesTable, listingsTable, listingModerationEventsTable, notificationsTable, conversationsTable, messagesTable } =
  await import("@workspace/db");
const { eq, inArray } = await import("drizzle-orm");
const { default: adminRouter } = await import("../routes/admin");

async function withServer<T>(run: (baseUrl: string) => Promise<T>): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use("/api", adminRouter);
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const { port } = server.address() as AddressInfo;
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
let adminId = 0;
let sellerId = 0;
let categoryId = 0;
const listingIds: number[] = [];

async function makeListing(over: Record<string, unknown> = {}) {
  const [l] = await db
    .insert(listingsTable)
    .values({
      title: "Admin route test item",
      description: "desc",
      price: 5,
      categoryId,
      location: "Port-au-Prince",
      country: "Haiti",
      sellerId,
      images: ["/objects/a.jpg"],
      moderationStatus: "pending",
      status: "available",
      aiReviewState: "manual_review",
      ...over,
    } as any)
    .returning({ id: listingsTable.id });
  listingIds.push(l.id);
  return l.id;
}

beforeAll(async () => {
  const [a] = await db.insert(usersTable).values({ name: "adm", email: `adm-${stamp}@example.test`, passwordHash: "x", country: "Haiti", role: "superadmin", isAdmin: true, isSuperAdmin: true } as any).returning({ id: usersTable.id });
  const [s] = await db.insert(usersTable).values({ name: "sel", email: `sel-${stamp}@example.test`, passwordHash: "x", country: "Haiti" } as any).returning({ id: usersTable.id });
  const [c] = await db.insert(categoriesTable).values({ name: `admcat-${stamp}`, slug: `admcat-${stamp}`, icon: "x" } as any).returning({ id: categoriesTable.id });
  adminId = a.id;
  sellerId = s.id;
  categoryId = c.id;
});

afterAll(async () => {
  if (listingIds.length) {
    await db.delete(listingModerationEventsTable).where(inArray(listingModerationEventsTable.listingId, listingIds));
    await db.delete(notificationsTable).where(inArray(notificationsTable.listingId, listingIds));
    await db.delete(listingsTable).where(inArray(listingsTable.id, listingIds));
  }
  const convs = await db.select({ id: conversationsTable.id }).from(conversationsTable).where(eq(conversationsTable.buyerId, sellerId));
  if (convs.length) {
    await db.delete(messagesTable).where(inArray(messagesTable.conversationId, convs.map((c) => c.id)));
    await db.delete(conversationsTable).where(inArray(conversationsTable.id, convs.map((c) => c.id)));
  }
  await db.delete(notificationsTable).where(inArray(notificationsTable.userId, [adminId, sellerId]));
  await db.delete(adminLogsTable).where(eq(adminLogsTable.adminId, adminId));
  await db.delete(categoriesTable).where(eq(categoriesTable.id, categoryId));
  await db.delete(usersTable).where(inArray(usersTable.id, [adminId, sellerId]));
});

const post = (base: string, path: string, body?: unknown) =>
  fetch(`${base}/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-test-user": String(adminId) },
    body: JSON.stringify(body ?? {}),
  });

describe("admin moderation routes (real DB)", () => {
  it("rejecting REQUIRES a reason", async () => {
    const id = await makeListing();
    await withServer(async (base) => {
      for (const body of [{}, { reason: "" }, { reason: "  " }, { reason: "ab" }]) {
        const res = await post(base, `/admin/moderation/${id}/reject`, body);
        expect(res.status).toBe(400);
        expect((await res.json()).code).toBe("REJECTION_REASON_REQUIRED");
      }
    });
    const [row] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
    expect(row.moderationStatus).toBe("pending");
  });

  it("reject with a reason works, clears the AI state and writes history", async () => {
    const id = await makeListing();
    await withServer(async (base) => {
      const res = await post(base, `/admin/moderation/${id}/reject`, { reason: "Counterfeit brand logo visible" });
      expect(res.status).toBe(200);
      const hist = await (await fetch(`${base}/api/admin/moderation/${id}/history`, { headers: { "x-test-user": String(adminId) } })).json();
      const names = hist.events.map((e: any) => e.event);
      expect(names).toContain("admin_rejected");
      expect(hist.events.find((e: any) => e.event === "admin_rejected").reason).toBe("Counterfeit brand logo visible");
    });
    const [row] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
    expect(row.moderationStatus).toBe("rejected");
    expect(row.aiReviewState).toBeNull();
  });

  it("approve clears the manual-review state and records history", async () => {
    const id = await makeListing();
    await withServer(async (base) => {
      const res = await post(base, `/admin/moderation/${id}/approve`);
      expect(res.status).toBe(200);
    });
    const [row] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
    expect(row.moderationStatus).toBe("approved");
    expect(row.aiReviewState).toBeNull();
    const ev = await db.select().from(listingModerationEventsTable).where(eq(listingModerationEventsTable.listingId, id));
    expect(ev.map((e) => e.event)).toContain("admin_approved");
  });

  it("retry-ai re-queues a pending listing for a fresh AI pass, and refuses decided listings", async () => {
    const id = await makeListing({ aiReviewAttempts: 4 });
    const decided = await makeListing({ moderationStatus: "approved", aiReviewState: null });
    await withServer(async (base) => {
      expect((await post(base, `/admin/moderation/${id}/retry-ai`)).status).toBe(200);
      expect((await post(base, `/admin/moderation/${decided}/retry-ai`)).status).toBe(409);
    });
    const [row] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
    expect(row.aiReviewState).toBeNull();
    expect(row.aiReviewAttempts).toBe(0);
    expect(row.autoApproveAt).not.toBeNull();
    expect(row.moderationStatus).toBe("pending");
  });

  it("the queue can be filtered to manual-review items and reports the pending count", async () => {
    const id = await makeListing({ title: "ZZ manual review filter item" });
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/admin/moderation?status=manual_review&q=ZZ%20manual%20review%20filter&page=1`, {
        headers: { "x-test-user": String(adminId) },
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.items.map((i: any) => i.id)).toContain(id);
      expect(body.items.every((i: any) => i.aiReviewState === "manual_review")).toBe(true);
      expect(body.manualReviewCount).toBeGreaterThanOrEqual(1);
    });
  });
});
