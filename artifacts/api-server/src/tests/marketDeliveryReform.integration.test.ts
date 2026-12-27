import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { and, eq, sql } from "drizzle-orm";
import {
  db,
  pool,
  usersTable,
  categoriesTable,
  listingsTable,
  userAddressesTable,
  marketDeliverySettingsTable,
} from "@workspace/db";
import { generateToken } from "../lib/auth";
import { MARKET_DELIVERY_SETTINGS_MIGRATION } from "../lib/marketDeliveryReformSchema";
import { verifiedPreviewRoad } from "../lib/marketDeliveryRoad";
import router from "../routes/marketDeliveryReform";

vi.mock("../lib/marketDeliveryRoad", () => ({ verifiedPreviewRoad: vi.fn() }));
const roadMock = vi.mocked(verifiedPreviewRoad);

// This suite creates fixtures and runs DDL: hard guard against production/shared DB.
const enabled = process.env.MARKET_DELIVERY_REFORM_DB_TEST === "1";
if (enabled) {
  const url = new URL(process.env.DATABASE_URL!);
  if (
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.pathname !== "/flexa_delivery_reform"
  ) {
    throw new Error(
      "Delivery integration tests require a disposable loopback flexa_delivery_reform database.",
    );
  }
}
const suite = enabled ? describe : describe.skip;

suite("market delivery settings / preview on disposable PostgreSQL", () => {
  let appServer: Server;
  let base: string;
  let sellerA: number,
    sellerB: number,
    unverified: number,
    buyer: number,
    foreignBuyer: number;
  let aOrigin: number,
    bOrigin: number,
    unverifiedOrigin: number,
    destination: number,
    foreignDestination: number;
  let listingA: number,
    listingA2: number,
    listingB: number,
    foreignListing: number;
  const userIds: number[] = [];
  let categoryId: number;
  const stamp = Date.now();
  const addUser = async (name: string, country = "USA", verified = true) => {
    const [u] = await db
      .insert(usersTable)
      .values({
        name,
        country,
        email: `delivery-${name}-${stamp}@example.invalid`,
        passwordHash: "test-only",
      })
      .returning({ id: usersTable.id });
    userIds.push(u!.id);
    if (verified)
      await db.execute(
        sql`UPDATE users SET kyc_status='approved' WHERE id=${u!.id}`,
      );
    return u!.id;
  };
  const addAddress = async (
    userId: number,
    kind: "ship_from" | "delivery",
    country = "USA",
  ) => {
    const [address] = await db
      .insert(userAddressesTable)
      .values({
        userId,
        kind,
        country,
        label: "Test",
        fullName: "Fixture User",
        phone: "5550000000",
        street: "100 Fixture Rd",
        city: "Fixture City",
        region: "Florida",
        postalCode: "12345",
      })
      .returning({ id: userAddressesTable.id });
    return address!.id;
  };
  const addListing = async (sellerId: number, country = "USA") => {
    const [listing] = await db
      .insert(listingsTable)
      .values({
        sellerId,
        country,
        title: "Fixture product",
        description: "Test only",
        price: 10,
        categoryId,
        location: "Fixture City",
        stockQuantity: 5,
        currency: "USD",
      })
      .returning({ id: listingsTable.id });
    return listing!.id;
  };
  const config = (originAddressId: number, feeMinor = 500) => ({
    originAddressId,
    enabled: true,
    maxMiles: 5,
    freeMiles: 1,
    currency: "USD",
    tiers: [{ fromMiles: 1, toMiles: 5, feeMinor }],
  });
  async function request(
    path: string,
    userId: number | null,
    method = "GET",
    body?: unknown,
  ) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(userId ? { Authorization: `Bearer ${generateToken(userId)}` } : {}),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: response.status,
      body: (await response.json()) as any,
      cache: response.headers.get("cache-control"),
    };
  }

  beforeAll(async () => {
    // Existing KYC field is added by startup migrations. Create it only in the test DB.
    await db.execute(
      sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_status TEXT DEFAULT 'pending'`,
    );
    // Prove the additive startup migration is safe to repeat, even with schema already pushed.
    await db.execute(sql.raw(MARKET_DELIVERY_SETTINGS_MIGRATION));
    await db.execute(sql.raw(MARKET_DELIVERY_SETTINGS_MIGRATION));
    sellerA = await addUser("seller-a");
    sellerB = await addUser("seller-b");
    unverified = await addUser("no-id", "USA", false);
    buyer = await addUser("buyer");
    foreignBuyer = await addUser("foreign", "Haiti");
    aOrigin = await addAddress(sellerA, "ship_from");
    bOrigin = await addAddress(sellerB, "ship_from");
    unverifiedOrigin = await addAddress(unverified, "ship_from");
    destination = await addAddress(buyer, "delivery");
    foreignDestination = await addAddress(foreignBuyer, "delivery", "Haiti");
    const [category] = await db
      .insert(categoriesTable)
      .values({ name: "Test", slug: `delivery-reform-${stamp}` })
      .returning();
    categoryId = category!.id;
    listingA = await addListing(sellerA);
    listingA2 = await addListing(sellerA);
    listingB = await addListing(sellerB);
    foreignListing = await addListing(sellerB, "Canada");
    const app = express();
    app.use(express.json());
    app.use("/api", router);
    appServer = await new Promise<Server>((resolve) => {
      const server = app.listen(0, "127.0.0.1", () => resolve(server));
    });
    base = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}/api`;
  });

  beforeEach(async () => {
    vi.stubEnv("MARKET_DELIVERY_REFORM_PREVIEW", "1");
    roadMock.mockResolvedValue({
      source: "osrm",
      distanceMeters: 3200,
      measuredAt: new Date().toISOString(),
    });
    await db
      .delete(marketDeliverySettingsTable)
      .where(eq(marketDeliverySettingsTable.sellerId, sellerA));
    await db
      .delete(marketDeliverySettingsTable)
      .where(eq(marketDeliverySettingsTable.sellerId, sellerB));
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (appServer)
      await new Promise<void>((resolve) => appServer.close(() => resolve()));
    if (categoryId) {
      await db
        .delete(listingsTable)
        .where(eq(listingsTable.categoryId, categoryId));
      await db
        .delete(categoriesTable)
        .where(eq(categoriesTable.id, categoryId));
    }
    for (const id of userIds)
      await db.delete(usersTable).where(eq(usersTable.id, id));
    await pool.end();
  });

  it("requires real authentication and rejects forged seller IDs", async () => {
    expect((await request("/market/delivery/settings", null)).status).toBe(401);
    expect(
      (
        await request("/market/delivery/settings", sellerA, "PUT", {
          ...config(aOrigin),
          sellerId: sellerB,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(
          "/market/delivery/settings",
          sellerA,
          "PUT",
          config(bOrigin),
        )
      ).body.code,
    ).toBe("INVALID_ORIGIN");
    expect(
      (
        await request(
          "/market/delivery/settings",
          sellerA,
          "PUT",
          config(destination),
        )
      ).status,
    ).toBe(400);
  });
  it("does not grant personal delivery to an unverified seller", async () => {
    expect(
      (
        await request(
          "/market/delivery/settings",
          unverified,
          "PUT",
          config(unverifiedOrigin),
        )
      ).body.code,
    ).toBe("VERIFY_IDENTITY");
  });
  it("validates currency server-side and stores exactly one row per seller", async () => {
    expect(
      (
        await request("/market/delivery/settings", sellerA, "PUT", {
          ...config(aOrigin),
          currency: "HTG",
        })
      ).body.code,
    ).toBe("INVALID_CURRENCY");
    expect(
      (
        await request(
          "/market/delivery/settings",
          sellerA,
          "PUT",
          config(aOrigin),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          "/market/delivery/settings",
          sellerA,
          "PUT",
          config(aOrigin, 800),
        )
      ).status,
    ).toBe(200);
    const rows = await db
      .select()
      .from(marketDeliverySettingsTable)
      .where(eq(marketDeliverySettingsTable.sellerId, sellerA));
    expect(rows).toHaveLength(1);
    const loaded = await request("/market/delivery/settings", sellerA);
    expect(loaded.body.settings.tiers[0].feeMinor).toBe(800);
    expect(loaded.cache).toBe("no-store");
    const other = await request("/market/delivery/settings", sellerB);
    expect(other.body.settings).toBeNull();
    expect(other.body.origins.map((x: any) => x.id)).toEqual([bOrigin]);
  });
  it("does not expose seller origins or accept client delivery methods / fee / distance", async () => {
    await request("/market/delivery/settings", sellerA, "PUT", config(aOrigin));
    const data = {
      addressId: destination,
      items: [{ listingId: listingA, quantity: 1 }],
    };
    for (const injection of [
      { feeMinor: 1 },
      { distanceMeters: 1 },
      { deliveryMethod: "self_delivery" },
      { originAddressId: bOrigin },
    ]) {
      expect(
        (
          await request("/market/delivery/preview", buyer, "POST", {
            ...data,
            ...injection,
          })
        ).status,
      ).toBe(400);
    }
    const result = await request(
      "/market/delivery/preview",
      buyer,
      "POST",
      data,
    );
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      previewOnly: true,
      totalFeeMinor: 500,
      currency: "USD",
    });
    expect(JSON.stringify(result.body)).not.toContain("Fixture Rd");
    expect(result.body.groups[0]).toEqual({ sellerId: sellerA, feeMinor: 500 });
    expect(result.body.quoteId).toBeUndefined();
  });
  it("rejects foreign and unowned destination, listing, self-buy and out-of-stock", async () => {
    const data = {
      addressId: destination,
      items: [{ listingId: listingA, quantity: 1 }],
    };
    expect(
      (await request("/market/delivery/preview", foreignBuyer, "POST", data))
        .body.code,
    ).toBe("INVALID_DESTINATION");
    expect(
      (
        await request("/market/delivery/preview", buyer, "POST", {
          ...data,
          addressId: foreignDestination,
        })
      ).body.code,
    ).toBe("INVALID_DESTINATION");
    expect(
      (
        await request("/market/delivery/preview", buyer, "POST", {
          ...data,
          items: [{ listingId: foreignListing, quantity: 1 }],
        })
      ).body.code,
    ).toBe("LISTINGS_UNAVAILABLE");
    expect(
      (
        await request("/market/delivery/preview", buyer, "POST", {
          ...data,
          items: [{ listingId: listingA, quantity: 6 }],
        })
      ).body.code,
    ).toBe("LISTINGS_UNAVAILABLE");
    const sellerDest = await addAddress(sellerA, "delivery");
    expect(
      (
        await request("/market/delivery/preview", sellerA, "POST", {
          ...data,
          addressId: sellerDest,
        })
      ).body.code,
    ).toBe("LISTINGS_UNAVAILABLE");
  });
  it("groups listings per seller, requires all groups, and fails closed without a route", async () => {
    await request("/market/delivery/settings", sellerA, "PUT", config(aOrigin));
    const data = {
      addressId: destination,
      items: [
        { listingId: listingA, quantity: 1 },
        { listingId: listingA2, quantity: 2 },
        { listingId: listingB, quantity: 1 },
      ],
    };
    expect(
      (await request("/market/delivery/preview", buyer, "POST", data)).body
        .code,
    ).toBe("DELIVERY_UNAVAILABLE");
    await request(
      "/market/delivery/settings",
      sellerB,
      "PUT",
      config(bOrigin, 700),
    );
    const result = await request(
      "/market/delivery/preview",
      buyer,
      "POST",
      data,
    );
    expect(result.body.totalFeeMinor).toBe(1200);
    expect(result.body.groups).toHaveLength(2);
    roadMock.mockResolvedValue(null);
    expect(
      (await request("/market/delivery/preview", buyer, "POST", data)).body
        .code,
    ).toBe("DELIVERY_UNAVAILABLE");
    vi.stubEnv("MARKET_DELIVERY_REFORM_PREVIEW", "0");
    expect(
      (await request("/market/delivery/preview", buyer, "POST", data)).body
        .code,
    ).toBe("PREVIEW_DISABLED");
  });
  it("does not expose deleted origins as a usable configuration", async () => {
    const tempOrigin = await addAddress(sellerA, "ship_from");
    await request(
      "/market/delivery/settings",
      sellerA,
      "PUT",
      config(tempOrigin),
    );
    await db
      .delete(userAddressesTable)
      .where(
        and(
          eq(userAddressesTable.id, tempOrigin),
          eq(userAddressesTable.userId, sellerA),
        ),
      );
    const result = await request("/market/delivery/settings", sellerA);
    expect(result.body).toMatchObject({ settings: null, needsReview: true });
  });
});
