import { expect, it } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  db, usersTable, categoriesTable, listingsTable, boostsTable,
  boostAnalyticsEventsTable, boostDailyImpressionsTable,
} from "@workspace/db";
import videos from "../routes/videos";

it.runIf(process.env.FLEXA_BOOST_DB_TEST === "1")(
  "records qualified impression requests in PostgreSQL, caps repeats, rejects unpaid/sandbox and wrong-country campaigns",
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    expect([url.hostname, url.pathname]).toEqual(["127.0.0.1", "/flexa_qa"]);
    const run = randomUUID();
    const [seller] = await db.insert(usersTable).values({
      name: "Boost integration seller", email: run + "@example.invalid", passwordHash: "disabled", country: "Haiti",
    }).returning();
    const [category] = await db.insert(categoriesTable).values({ name: "Boost integration", slug: run }).returning();
    const expiresAt = new Date(Date.now() + 48 * 3600_000);
    const [listing] = await db.insert(listingsTable).values({
      sellerId: seller.id, categoryId: category.id, title: "Boost integration fixture", description: "Disposable database only",
      price: 5, location: "Port-au-Prince", country: "Haiti", status: "available",
      images: ["https://example.invalid/fixture.jpg"],
      moderationStatus: "approved", isBoosted: true, boostExpiresAt: expiresAt,
      boostVideoUrl: "https://example.invalid/fixture.mp4", boostAudienceCountry: "Haiti",
    }).returning();
    const [boost] = await db.insert(boostsTable).values({
      listingId: listing.id, userId: seller.id, plan: "qa", price: 5, budget: 5,
      paymentMethod: "iap_sandbox", paymentStatus: "sandbox", campaignStatus: "active",
      expiresAt, videoUrl: listing.boostVideoUrl,
    }).returning();
    const server = express().use(express.json()).use("/api", videos).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No local listener");
    const send = async (viewerKey: string, country = "Haiti", device = "web") => {
      const res = await fetch("http://127.0.0.1:" + address.port + "/api/videos/" + listing.id + "/impression", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ viewerKey, country, device, source: "promo_feed", played: "true" }),
      });
      return { status: res.status, body: await res.json() };
    };
    const counters = async (n: number) => {
      const [row] = await db.select().from(boostsTable).where(eq(boostsTable.id, boost.id));
      expect(row.impressions).toBe(n);
      expect(row.videoViews).toBe(n);
      const events = await db.select().from(boostAnalyticsEventsTable).where(eq(boostAnalyticsEventsTable.boostId, boost.id));
      expect(events.filter(e => e.eventType === "impression")).toHaveLength(n);
      expect(events.filter(e => e.eventType === "video_view")).toHaveLength(n);
      const daily = await db.select().from(boostDailyImpressionsTable).where(eq(boostDailyImpressionsTable.boostId, boost.id));
      expect(daily.reduce((sum, row) => sum + row.impressionCount, 0)).toBe(n);
    };
    const viewer = run + "-web";
    const age = () => db.update(boostAnalyticsEventsTable).set({
      createdAt: sql`${boostAnalyticsEventsTable.createdAt} - interval '31 minutes'`,
    }).where(and(eq(boostAnalyticsEventsTable.boostId, boost.id), eq(boostAnalyticsEventsTable.viewerKey, viewer)));
    try {
      expect((await send(viewer)).status).toBe(404);
      await counters(0);
      await db.update(boostsTable).set({ paymentStatus: "pending" }).where(eq(boostsTable.id, boost.id));
      expect((await send(viewer)).status).toBe(404);
      await counters(0);
      // Synthetic paid campaign; does not contact a store or process money.
      await db.update(boostsTable).set({ paymentStatus: "paid", paymentMethod: "card" }).where(eq(boostsTable.id, boost.id));
      expect((await send(viewer, "USA")).status).toBe(404);
      await counters(0);
      const first = await send(viewer);
      expect(first).toMatchObject({ status: 200, body: { counted: true, blocked: false } });
      expect(await send(viewer)).toMatchObject({ status: 200, body: { counted: false, blocked: true, reason: "min_interval" } });
      await counters(1);
      // Adjust only disposable test records to exercise the rolling gap without sleeping.
      await age();
      // The route's current 30-min dedupe slot is still the same; age the slot key too.
      const previousSlotKeys = async () => db.update(boostAnalyticsEventsTable).set({ dedupeKey: null })
        .where(and(eq(boostAnalyticsEventsTable.boostId, boost.id), eq(boostAnalyticsEventsTable.viewerKey, viewer)));
      await previousSlotKeys();
      expect(await send(viewer)).toMatchObject({ status: 200, body: { counted: true } });
      await age();
      await previousSlotKeys();
      expect(await send(viewer)).toMatchObject({ status: 200, body: { counted: true } });
      await age();
      await previousSlotKeys();
      expect(await send(viewer)).toMatchObject({ status: 200, body: { counted: false, blocked: true, reason: "max_impressions_24h" } });
      await counters(3);
      for (const device of ["ios", "android"]) {
        const results = await Promise.all(Array.from({ length: 4 }, () => send(run + "-" + device, "Haiti", device)));
        expect(results.every(result => result.status === 200)).toBe(true);
        expect(results.filter(result => result.body.counted === true)).toHaveLength(1);
      }
      await counters(5);
      await db.update(boostsTable).set({ campaignStatus: "paused" }).where(eq(boostsTable.id, boost.id));
      expect((await send(run + "-paused")).status).toBe(404);
      await counters(5);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      await db.delete(boostsTable).where(eq(boostsTable.id, boost.id));
      await db.delete(listingsTable).where(eq(listingsTable.id, listing.id));
      await db.delete(categoriesTable).where(eq(categoriesTable.id, category.id));
      await db.delete(usersTable).where(eq(usersTable.id, seller.id));
    }
  }, 45000,
);
