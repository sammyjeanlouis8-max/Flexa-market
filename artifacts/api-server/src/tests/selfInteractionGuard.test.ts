import { beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "test-only-session-secret-for-self-interaction";

const mockAuthState = vi.hoisted(() => ({
  user: {
    id: 42,
    role: "user",
    isAdmin: false,
    isSuperAdmin: false,
    country: "Haiti",
    isBanned: false,
    isSuspended: false,
    isRestricted: false,
  } as Record<string, any>,
}));

const dbMock = vi.hoisted(() => ({
  selectRows: [] as any[],
  insertedTables: [] as string[],
}));

const pushSpies = vi.hoisted(() => ({
  sendPushToUser: vi.fn().mockResolvedValue(undefined),
  sendExpoPushToUser: vi.fn().mockResolvedValue({}),
}));

vi.mock("../middlewares/auth", async () => {
  const actual = await vi.importActual<typeof import("../middlewares/auth")>("../middlewares/auth");
  const injectUser = (req: any, _res: any, next: any) => {
    req.user = mockAuthState.user;
    req.userId = mockAuthState.user.id;
    next();
  };
  return {
    ...actual,
    requireAuth: injectUser,
    optionalAuth: injectUser,
    requireNotRestricted: (_req: any, _res: any, next: any) => next(),
    requireWholesaleAuthAccess: injectUser,
    requireAutopartsAccess: injectUser,
  };
});

vi.mock("../lib/push", () => ({
  sendPushToUser: pushSpies.sendPushToUser,
  getVapidPublicKey: vi.fn().mockResolvedValue("pub"),
  isAllowedPushEndpoint: vi.fn().mockReturnValue(true),
}));

vi.mock("../lib/expo-push", () => ({
  sendExpoPushToUser: pushSpies.sendExpoPushToUser,
  sendNewOrderAlertsForSeller: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@workspace/db", async () => {
  const actual = await vi.importActual<typeof import("@workspace/db")>("@workspace/db");
  const makeSelectChain = () => {
    const chain: any = {
      from: () => chain,
      where: () => chain,
      leftJoin: () => chain,
      innerJoin: () => chain,
      orderBy: () => chain,
      limit: () => Promise.resolve(dbMock.selectRows),
      then: (resolve: any, reject: any) => Promise.resolve(dbMock.selectRows).then(resolve, reject),
    };
    return chain;
  };
  return {
    ...actual,
    db: {
      select: () => makeSelectChain(),
      insert: (table: any) => {
        dbMock.insertedTables.push(String(table?.[Symbol.for("drizzle:Name")] ?? "unknown"));
        return {
          values: () => ({
            onConflictDoNothing: () => ({ returning: () => Promise.resolve([{ id: 1 }]) }),
            returning: () => Promise.resolve([{ id: 1 }]),
          }),
        };
      },
      update: () => ({
        set: () => ({
          where: () => Promise.resolve([]),
        }),
      }),
    },
  };
});

let wholesaleRouter: typeof import("../routes/wholesale").default;
let wholesaleQuotesRouter: typeof import("../routes/wholesaleQuotes").default;
let messagesRouter: typeof import("../routes/messages").default;

beforeAll(async () => {
  ({ default: wholesaleRouter } = await import("../routes/wholesale"));
  ({ default: wholesaleQuotesRouter } = await import("../routes/wholesaleQuotes"));
  ({ default: messagesRouter } = await import("../routes/messages"));
});

async function withApp<T>(run: (baseUrl: string) => Promise<T>): Promise<T> {
  const app = express();
  app.use(express.json());
  app.use("/api", wholesaleRouter);
  app.use("/api", wholesaleQuotesRouter);
  app.use("/api", messagesRouter);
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

describe("P0 self-interaction & self-notification guards across roles", () => {
  it.each([
    { label: "regular buyer/seller", role: "user", isAdmin: false, isSuperAdmin: false },
    { label: "admin", role: "admin", isAdmin: true, isSuperAdmin: false },
    { label: "superadmin", role: "superadmin", isAdmin: true, isSuperAdmin: true },
  ])("blocks self wholesale conversation, inquiry, quote-request, and quotation for $label", async (actor) => {
    mockAuthState.user = {
      id: 42,
      role: actor.role,
      isAdmin: actor.isAdmin,
      isSuperAdmin: actor.isSuperAdmin,
      country: "Haiti",
    };
    dbMock.selectRows = [];
    dbMock.insertedTables = [];

    await withApp(async (baseUrl) => {
      const chatRes = await fetch(`${baseUrl}/api/wholesale/conversations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sellerId: 42, productId: 99, qty: 2 }),
      });
      expect(chatRes.status).toBe(400);
      expect(await chatRes.json()).toMatchObject({ code: "SELF_INTERACTION_NOT_ALLOWED" });

      const inqRes = await fetch(`${baseUrl}/api/wholesale/inquiries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sellerId: 42, productId: 99, qty: 2 }),
      });
      expect(inqRes.status).toBe(400);
      expect(await inqRes.json()).toMatchObject({ code: "SELF_INTERACTION_NOT_ALLOWED" });

      const quoteReqRes = await fetch(`${baseUrl}/api/wholesale/quote-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sellerId: 42, productId: 99, qty: 2 }),
      });
      expect(quoteReqRes.status).toBe(400);
      expect(await quoteReqRes.json()).toMatchObject({ code: "SELF_INTERACTION_NOT_ALLOWED" });

      const quoteRes = await fetch(`${baseUrl}/api/wholesale/quotations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buyerId: 42, items: [{ title: "Test", quantity: 1, unitPrice: 10 }] }),
      });
      expect(quoteRes.status).toBe(400);
      expect(await quoteRes.json()).toMatchObject({ code: "SELF_INTERACTION_NOT_ALLOWED" });
    });

    expect(dbMock.insertedTables).toHaveLength(0);
  });

  it("blocks sending messages into an existing invalid self-conversation and emits zero push/notification", async () => {
    mockAuthState.user = {
      id: 42,
      role: "superadmin",
      isAdmin: true,
      isSuperAdmin: true,
      country: "Haiti",
    };
    dbMock.selectRows = [{ id: 700, buyerId: 42, sellerId: 42, conversationType: "wholesale" }];
    dbMock.insertedTables = [];
    pushSpies.sendPushToUser.mockClear();
    pushSpies.sendExpoPushToUser.mockClear();

    await withApp(async (baseUrl) => {
      const msgRes = await fetch(`${baseUrl}/api/conversations/700/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "self test" }),
      });
      expect(msgRes.status).toBe(400);
      expect(await msgRes.json()).toMatchObject({ code: "SELF_INTERACTION_NOT_ALLOWED" });
    });

    expect(dbMock.insertedTables).toHaveLength(0);
    expect(pushSpies.sendPushToUser).not.toHaveBeenCalled();
    expect(pushSpies.sendExpoPushToUser).not.toHaveBeenCalled();
  });
});

describe("P0 cross-module self-chat & Wholesale PDP source contracts", () => {
  const apiSrcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const repoRoot = path.resolve(apiSrcRoot, "../../..");

  it("enforces SELF_INTERACTION_NOT_ALLOWED across all marketplace conversation endpoints", () => {
    for (const rel of [
      "routes/messages.ts",
      "routes/wholesale.ts",
      "routes/wholesaleQuotes.ts",
      "routes/autoparts.ts",
      "routes/beauty.ts",
      "routes/services.ts",
      "routes/restaurants.ts",
      "routes/digitalServices.ts",
      "routes/agents.ts",
    ]) {
      const src = readFileSync(path.join(apiSrcRoot, rel), "utf8");
      expect(src, `${rel} missing SELF_INTERACTION_NOT_ALLOWED`).toContain("SELF_INTERACTION_NOT_ALLOWED");
    }
    const autoparts = readFileSync(path.join(apiSrcRoot, "routes/autoparts.ts"), "utf8");
    expect(autoparts).not.toMatch(/buyerId === sellerId && !isStaff/);
  });

  it("fixes Wholesale PDP heading, owner controls, and removes SuperAdmin self-chat bypass on Web & Mobile", () => {
    const mobilePdp = readFileSync(path.join(repoRoot, "artifacts/mobile/app/wholesale/products/[id].tsx"), "utf8");
    expect(mobilePdp).not.toContain("wholesale_description");
    expect(mobilePdp).toContain("wholesale_productDescription");
    expect(mobilePdp).not.toContain("FM Card");
    expect(mobilePdp).toContain("wholesale-pdp-toggle-visibility");
    expect(mobilePdp).toContain("wholesale-pdp-delete");

    const webPdp = readFileSync(path.join(repoRoot, "artifacts/marketplace/src/pages/WholesaleProduct.tsx"), "utf8");
    expect(webPdp).not.toMatch(/user\?\.id === product\.sellerId && !isSa/);
    expect(webPdp).toContain("wholesale.productDescription");
    expect(webPdp).toContain("wholesale-pdp-toggle-visibility");
    expect(webPdp).toContain("wholesale-pdp-delete");
  });
});

describe("Official Message System is read-only", () => {
  it.each(["text", "image", "video", "audio"])("rejects %s replies before any message or push is created", async (messageType) => {
    mockAuthState.user = { id: 42, role: "user", isAdmin: false, isSuperAdmin: false };
    dbMock.selectRows = [{ id: 701, buyerId: 42, sellerId: 99, conversationType: "system_notifications" }];
    dbMock.insertedTables = [];
    pushSpies.sendPushToUser.mockClear();
    pushSpies.sendExpoPushToUser.mockClear();
    await withApp(async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/conversations/701/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: "reply", messageType, mediaUrl: "/test-media", replyToMessageId: 1 }),
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "SYSTEM_NOTIFICATIONS_READ_ONLY" });
    });
    expect(dbMock.insertedTables).toHaveLength(0);
    expect(pushSpies.sendPushToUser).not.toHaveBeenCalled();
    expect(pushSpies.sendExpoPushToUser).not.toHaveBeenCalled();
  });
});

// Guard both UI entry points in the release gate that already runs this suite.
it("keeps official notifications readable while hiding reply entry points on native and web", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
  const native = readFileSync(path.join(root, "artifacts/mobile/app/chat/[id].tsx"), "utf8");
  const web = readFileSync(path.join(root, "artifacts/marketplace/src/pages/messages/MessageThread.tsx"), "utf8");
  expect(native).toContain('testID="chat-system-read-only"');
  expect(native).toContain("if (canCompose && !restricted) buttons.push");
  expect(web).toContain("const canCompose = !!conv && !isSystemNotifications");
  expect(web).toContain("!canCompose || !navigator.onLine || isRestricted");
});
