import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildHomepageBanners,
  dailyRotationRank,
  getOfficialFallbackBanners,
  selectDiverseProducts,
  selectEligibleProducts,
  type MarketHeroBanner,
  type SellerProductCandidate,
} from "./marketHeroBanners";

const t = (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue || key;

function product(partial: Partial<SellerProductCandidate> & { id: string }): SellerProductCandidate {
  return {
    sellerId: partial.sellerId || `s-${partial.id}`,
    title: partial.title || `Product ${partial.id}`,
    imageUrl: partial.imageUrl || "https://example.com/a.jpg",
    countryCode: partial.countryCode || "Haiti",
    categoryId: partial.categoryId || `c-${partial.id}`,
    published: partial.published ?? true,
    approved: partial.approved ?? true,
    sellerActive: partial.sellerActive ?? true,
    stockQuantity: partial.stockQuantity ?? 3,
    promotionalConsent: partial.promotionalConsent ?? true,
    imageApproved: partial.imageApproved ?? true,
    imageQualityScore: partial.imageQualityScore ?? 90,
    imageWidth: partial.imageWidth ?? 1200,
    imageHeight: partial.imageHeight ?? 800,
    updatedAt: partial.updatedAt || new Date(),
    ...partial,
  };
}

describe("market hero banner selection", () => {
  it("filters by country, stock, consent and quality", () => {
    const eligible = selectEligibleProducts(
      [
        product({ id: "1", countryCode: "Haiti" }),
        product({ id: "2", countryCode: "DR" }),
        product({ id: "3", stockQuantity: 0 }),
        product({ id: "4", promotionalConsent: false }),
        product({ id: "5", imageQualityScore: 70 }),
        product({ id: "6", imageWidth: 500 }),
      ],
      "Haiti",
    );
    assert.deepEqual(
      eligible.map((p) => p.id),
      ["1"],
    );
  });

  it("diversifies sellers and categories", () => {
    const picked = selectDiverseProducts(
      [
        product({ id: "a", sellerId: "s1", categoryId: "c1", imageQualityScore: 99 }),
        product({ id: "b", sellerId: "s1", categoryId: "c2", imageQualityScore: 98 }),
        product({ id: "c", sellerId: "s2", categoryId: "c1", imageQualityScore: 97 }),
        product({ id: "d", sellerId: "s3", categoryId: "c3", imageQualityScore: 96 }),
      ],
      3,
      "2026-01-01",
    );
    assert.ok(picked.length <= 3);
    const sellers = new Set(picked.map((p) => p.sellerId));
    assert.equal(sellers.size, picked.length);
  });

  it("fills ten slots with one seller and nine official banners", () => {
    const official: MarketHeroBanner[] = getOfficialFallbackBanners("Haiti", t);
    assert.equal(official.length, 9);
    assert.ok(official.every((banner) => banner.id !== "official-music"));
    const banners = buildHomepageBanners(official, [product({ id: "1" })], "Haiti", t, (id) => `/listings/${id}`);
    assert.equal(banners.length, 10);
    assert.equal(banners.filter((b) => b.source === "seller").length, 1);
    assert.equal(banners.filter((b) => b.source === "official").length, 9);
    assert.equal(new Set(banners.map((b) => b.id)).size, 10);
  });

  it("caps the carousel at ten distinct slides when more are eligible", () => {
    const banners = buildHomepageBanners(
      getOfficialFallbackBanners("Haiti", t),
      [product({ id: "1" }), product({ id: "2" })],
      "Haiti",
      t,
      (id) => `/listings/${id}`,
    );
    assert.equal(banners.length, 10);
    assert.equal(new Set(banners.map((b) => b.id)).size, 10);
    assert.equal(banners.filter((b) => b.source === "seller").length, 2);
  });

  it("shows all nine non-music fallbacks without sellers before music is enabled", () => {
    const banners = buildHomepageBanners(
      getOfficialFallbackBanners("Haiti", t),
      [],
      "Haiti",
      t,
      (id) => `/listings/${id}`,
    );
    assert.equal(banners.length, 9);
    assert.equal(new Set(banners.map((b) => b.id)).size, 9);
    assert.ok(banners.every((b) => b.id !== "official-music"));
    assert.ok(banners.every((b) => b.source === "official"));
  });

  it("prioritizes boosted products ahead of non-boosted AI candidates", () => {
    const eligible = selectEligibleProducts(
      [
        product({
          id: "ai-high",
          sellerId: "s1",
          categoryId: "c1",
          imageQualityScore: 99,
          isBoosted: false,
        }),
        product({
          id: "boost-low",
          sellerId: "s2",
          categoryId: "c2",
          imageQualityScore: 40,
          imageApproved: false,
          promotionalConsent: false,
          isBoosted: true,
        }),
      ],
      "Haiti",
    );
    assert.equal(eligible[0]?.id, "boost-low");
    const picked = selectDiverseProducts(eligible, 2, "2026-06-01");
    assert.equal(picked[0]?.id, "boost-low");
  });

  it("daily rotation rank is stable for a day", () => {
    assert.equal(dailyRotationRank("42", "2026-03-01"), dailyRotationRank("42", "2026-03-01"));
    assert.notEqual(dailyRotationRank("42", "2026-03-01"), dailyRotationRank("42", "2026-03-02"));
  });
});
