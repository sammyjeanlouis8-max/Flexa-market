import { describe, expect, it, vi } from "vitest";
import { db } from "@workspace/db";
import digitalServices from "../routes/digitalServices";

const layer = digitalServices.stack.find(l => l.route?.path === "/services/digital/listings")!;
const handler = layer.route!.stack.at(-1)!.handle as any;
async function request(query: Record<string, string>, userId?: number) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  await handler({ query, userId }, res);
  return { status: res.status.mock.calls[0]?.[0] ?? 200, data: res.json.mock.calls[0]?.[0] };
}

describe("digital listing catalog", () => {
  it("requires authentication when requesting seller inventory", async () => {
    const spy = vi.spyOn(db, "execute");
    try {
      expect((await request({ mine: "1" })).status).toBe(401);
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });

  it("distinguishes a database outage from an empty catalog", async () => {
    const spy = vi.spyOn(db, "execute").mockRejectedValueOnce(new Error("temporary DB outage"));
    try {
      expect(await request({ q: "design" })).toEqual({ status: 500, data: { error: "Could not load digital listings" } });
    } finally { spy.mockRestore(); }
  });

  it("returns actual price, seller and cover metadata from the query response", async () => {
    const spy = vi.spyOn(db, "execute").mockResolvedValueOnce({ rows: [{
      id: 42, seller_id: 5, seller_name: "QA seller", title: "Logo design", country: "Haiti",
      starting_price_cents: 799, starting_currency: "USD", cover_image: "/cover.jpg", status: "published",
      avg_rating: 4.5, review_count: 2
    }] } as any);
    try {
      const result = await request({ q: "design" });
      expect(result.status).toBe(200);
      expect(result.data.listings[0]).toMatchObject({
        id: 42, sellerName: "QA seller", title: "Logo design", startingPriceCents: 799,
        startingCurrency: "USD", coverImage: "/cover.jpg", reviewCount: 2, checkoutEnabled: false
      });
    } finally { spy.mockRestore(); }
  });
});
