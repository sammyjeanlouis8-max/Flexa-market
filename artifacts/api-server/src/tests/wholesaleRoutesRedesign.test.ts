import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { db, wholesaleProductsTable, wholesaleWarehousesTable } from "@workspace/db";

// Exercise the actual HTTP routes without creating records or using production credentials.
vi.mock("../middlewares/auth", async (original) => ({
  ...(await original<typeof import("../middlewares/auth")>()),
  requireAuth(req: Request, _res: Response, next: NextFunction) {
    const role = req.get("x-test-role") || "user";
    req.userId = Number(req.get("x-test-id"));
    req.user = {
      id: req.userId,
      role,
      country: "Haiti",
      adminScopeCountry: req.get("x-test-country"),
      isAdmin: role === "admin",
    } as Request["user"];
    next();
  },
}));

let server: Server;
let url: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api", (await import("../routes/wholesale")).default);
  app.use("/api", (await import("../routes/wholesaleQuotes")).default);
  server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/wholesale/";
}, 120000);
afterAll(() => {
  server?.close();
  vi.restoreAllMocks();
});

function request(path: string, body: object, id = 7, role = "user", country = "Haiti") {
  return fetch(url + path, {
    method: path.startsWith("products/") ? "PATCH" : "POST",
    headers: {
      "Content-Type": "application/json",
      "x-test-id": String(id),
      "x-test-role": role,
      "x-test-country": country,
    },
    body: JSON.stringify(body),
  });
}

describe("Wholesale HTTP guards", () => {
  it.each(["conversations", "inquiries", "quote-requests"])(
    "prevents self messaging via %s",
    async (path) => {
      const response = await request(path, { sellerId: 7, productId: 3, qty: 12 });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "SELF_INTERACTION_NOT_ALLOWED" });
    },
  );
  it.each(["conversations", "inquiries"])("rejects fractional quantities via %s", async (path) => {
    const response = await request(path, { sellerId: 8, productId: 3, qty: 2.5 });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "INVALID_WHOLESALE_QUANTITY" });
  });
  it("checks actor and country before edits, hide, publish and archive", async () => {
    // Only the persistence boundary is stubbed. Scope, validation and review logic are real.
    let product = {
      id: 3,
      sellerId: 7,
      warehouseId: 5,
      country: "Haiti",
      status: "active",
      reviewStatus: "approved",
      minOrderQty: 12,
      quantityIncrement: 1,
      itemsPerPackage: 1,
      wholesaleUnitType: "bag",
      unitPrice: 20,
      images: ["https://example.invalid/photo"],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const warehouse = {
      id: 5,
      sellerId: 7,
      country: "Haiti",
      isActive: true,
      verificationStatus: "verified",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const select = () => ({
      from: (table: unknown) => ({
        where: () => {
          const rows =
            table === wholesaleProductsTable
              ? [product]
              : table === wholesaleWarehousesTable
                ? [warehouse]
                : [];
          return Object.assign(Promise.resolve(rows), { limit: async () => rows });
        },
      }),
    });
    vi.spyOn(db, "select").mockImplementation(select as unknown as typeof db.select);
    const tx = {
      select,
      update: () => ({
        set: (patch: Partial<typeof product>) => ({
          where: () => ({
            returning: async () => {
              product = { ...product, ...patch };
              return [product];
            },
          }),
        }),
      }),
      delete: () => ({ where: async () => [] }),
    };
    vi.spyOn(db, "transaction").mockImplementation(async (callback) =>
      callback(tx as unknown as Parameters<typeof callback>[0]),
    );
    try {
      const path = "products/3";
      expect((await request(path, { status: "archived" }, 8)).status).toBe(403);
      expect((await request(path, { status: "hidden" }, 8, "admin", "Canada")).status).toBe(403);
      expect((await request(path, { stockQuantity: 1.2 })).status).toBe(400);
      expect((await request(path, { unitPrice: 21 }, 8, "admin")).status).toBe(200);
      expect(product.unitPrice).toBe(21);
      for (const status of ["hidden", "active", "archived"]) {
        const response = await request(path, { status });
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({ product: { status, viewerIsOwner: true } });
      }
    } finally {
      vi.restoreAllMocks();
    }
  });
});
