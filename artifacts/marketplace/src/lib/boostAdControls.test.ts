import { describe, expect, it } from "vitest";
import {
  HOME_PROMO_VIDEO_CARD_LIMIT,
  HOME_PROMO_VIDEO_PREVIEW_QUERY_LIMIT,
  resolveBoostAdCtaLabel,
  resolveBoostAdSkipInLabel,
  resolveBoostAdSkipLabel,
  selectHomePromoFillers,
  selectHomePromoVideos,
} from "./boostAdControls";

function makeT(map: Record<string, string>) {
  return (key: string, options?: Record<string, unknown>) => {
    const count = typeof options?.count === "number" ? options.count : undefined;
    if (count === 1 && map[`${key}_one`]) return map[`${key}_one`].replace("{{count}}", "1");
    if (count !== undefined && map[`${key}_other`]) {
      return map[`${key}_other`].replace("{{count}}", String(count));
    }
    if (map[key]) {
      return map[key]
        .replace("{{count}}", String(count ?? options?.seconds ?? ""))
        .replace("{{seconds}}", String(options?.seconds ?? count ?? ""));
    }
    if (typeof options?.defaultValue === "string" && options.defaultValue) {
      return options.defaultValue;
    }
    return key;
  };
}

describe("boostAdControls labels", () => {
  it("translates the interstitial Message CTA with the selected locale", () => {
    const t = makeT({
      "boostAd.messageOnFlexa": "Mesaj sou Flexa",
      "booster.cta.message": "Mesaj sou Flexa",
    });
    expect(resolveBoostAdCtaLabel({ ctaType: "message", t })).toBe("Mesaj sou Flexa");
    expect(
      resolveBoostAdCtaLabel({
        ctaType: "message",
        t: makeT({ "boostAd.messageOnFlexa": "Message on Flexa" }),
      }),
    ).toBe("Message on Flexa");
    expect(
      resolveBoostAdCtaLabel({
        ctaType: "message",
        customText: "Custom CTA",
        t: makeT({ "boostAd.messageOnFlexa": "Mesaj sou Flexa" }),
      }),
    ).toBe("Custom CTA");
  });

  it("resolves Skip Ad and Skip in {seconds} s with plural keys", () => {
    const t = makeT({
      "boostAd.skipAd": "Skip Ad",
      "boostAd.skipInSeconds_one": "Skip in {{count}} s",
      "boostAd.skipInSeconds_other": "Skip in {{count}} s",
    });
    expect(resolveBoostAdSkipLabel(t)).toBe("Skip Ad");
    expect(resolveBoostAdSkipInLabel(t, 1)).toBe("Skip in 1 s");
    expect(resolveBoostAdSkipInLabel(t, 7)).toBe("Skip in 7 s");
  });

  it("falls back to English Skip in when keys are missing", () => {
    expect(resolveBoostAdSkipInLabel(makeT({}), 3)).toBe("Skip in 3 s");
  });
});

describe("selectHomePromoVideos", () => {
  it("exports a hard Home card limit of exactly three", () => {
    expect(HOME_PROMO_VIDEO_CARD_LIMIT).toBe(3);
    expect(HOME_PROMO_VIDEO_PREVIEW_QUERY_LIMIT).toBe(3);
  });

  it("preserves server order and drops expired / not-yet-started videos", () => {
    const now = Date.parse("2026-11-10T12:00:00.000Z");
    const picked = selectHomePromoVideos(
      [
        { id: 1, boostStartAt: "2026-11-01T00:00:00.000Z", boostEndAt: "2026-12-01T00:00:00.000Z" },
        { id: 2, boostStartAt: "2026-11-09T00:00:00.000Z", boostEndAt: "2026-12-01T00:00:00.000Z" },
        { id: 3, boostStartAt: "2026-11-08T00:00:00.000Z", boostEndAt: "2026-11-09T00:00:00.000Z" },
        { id: 4, boostStartAt: "2026-11-11T00:00:00.000Z", boostEndAt: "2026-12-01T00:00:00.000Z" },
        { id: 5, boostStartAt: "2026-11-05T00:00:00.000Z", boostEndAt: "2026-12-01T00:00:00.000Z" },
      ],
      HOME_PROMO_VIDEO_CARD_LIMIT,
      now,
    );
    // Server order kept; expired (#3) and future (#4) removed; cap 3.
    expect(picked.map((v) => v.id)).toEqual([1, 2, 5]);
  });

  it.each([
    { eligible: 0, expected: 0 },
    { eligible: 1, expected: 1 },
    { eligible: 2, expected: 2 },
    { eligible: 3, expected: 3 },
    { eligible: 4, expected: 3 },
    { eligible: 10_000, expected: 3 },
  ])("caps Home cards at 3 for $eligible eligible videos → $expected", ({ eligible, expected }) => {
    const now = Date.parse("2026-11-10T12:00:00.000Z");
    const pool = Array.from({ length: eligible }, (_, i) => ({
      id: i + 1,
      boostStartAt: new Date(now - (eligible - i) * 60_000).toISOString(),
      boostEndAt: "2026-12-01T00:00:00.000Z",
    }));
    const picked = selectHomePromoVideos(pool, HOME_PROMO_VIDEO_CARD_LIMIT, now);
    expect(picked).toHaveLength(expected);
    if (expected > 0) {
      expect(picked.map((v) => v.id)).toEqual(
        pool.slice(0, expected).map((v) => v.id),
      );
    }
  });
});

describe("selectHomePromoFillers", () => {
  const products = [
    { id: 10 },
    { id: 20 },
    { id: 30 },
    { id: 40 },
  ];

  it.each([
    { videos: 3, expected: [] as number[] },
    { videos: 2, expected: [10] },
    { videos: 1, expected: [10, 20] },
    { videos: 0, expected: [10, 20, 30] },
  ])("fills remaining slots for $videos videos → $expected", ({ videos, expected }) => {
    expect(selectHomePromoFillers(products, videos).map((p) => p.id)).toEqual(expected);
  });

  it("dedupes duplicate product ids without fabricating extras", () => {
    const dupes = [{ id: 1 }, { id: 1 }, { id: 2 }, { id: 2 }, { id: 3 }];
    expect(selectHomePromoFillers(dupes, 0).map((p) => p.id)).toEqual([1, 2, 3]);
    expect(selectHomePromoFillers(dupes, 1).map((p) => p.id)).toEqual([1, 2]);
  });

  it("keeps a product whose numeric id matches a video id (separate entities)", () => {
    // Video cards may use id=10; fillers must still allow product id=10.
    const pool = [{ id: 10 }, { id: 11 }, { id: 12 }];
    expect(selectHomePromoFillers(pool, 1).map((p) => p.id)).toEqual([10, 11]);
  });

  it("shows only available items when the product pool is short", () => {
    expect(selectHomePromoFillers([{ id: 7 }], 0).map((p) => p.id)).toEqual([7]);
    expect(selectHomePromoFillers([], 0)).toEqual([]);
  });
});
