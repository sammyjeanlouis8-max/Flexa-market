import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readVerifiedBoostCheckout } from "../../../marketplace/src/lib/verifiedBoostCheckout";
import {
  HOME_PROMO_VIDEO_CARD_LIMIT,
  HOME_PROMO_VIDEO_PREVIEW_QUERY_LIMIT,
  resolveBoostAdCtaLabel,
  resolveBoostAdSkipInLabel,
  resolveBoostAdSkipLabel,
  selectHomePromoFillers,
  selectHomePromoVideos,
} from "../../../marketplace/src/lib/boostAdControls";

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
      expect(picked.map((v) => v.id)).toEqual(pool.slice(0, expected).map((v) => v.id));
    }
  });
});

describe("selectHomePromoFillers", () => {
  const products = [{ id: 10 }, { id: 20 }, { id: 30 }, { id: 40 }];

  it.each([
    { videos: 3, expected: [] as number[] },
    { videos: 2, expected: [10] },
    { videos: 1, expected: [10, 20] },
    { videos: 0, expected: [10, 20, 30] },
  ])("fills remaining slots for $videos videos → $expected", ({ videos, expected }) => {
    expect(selectHomePromoFillers(products, videos).map((p) => p.id)).toEqual(expected);
  });

  it("dedupes duplicate product ids", () => {
    expect(
      selectHomePromoFillers([{ id: 1 }, { id: 1 }, { id: 2 }, { id: 2 }, { id: 3 }], 0).map(
        (p) => p.id,
      ),
    ).toEqual([1, 2, 3]);
  });

  it("allows product id that equals a video id (separate entities)", () => {
    expect(selectHomePromoFillers([{ id: 10 }, { id: 11 }], 1).map((p) => p.id)).toEqual([10, 11]);
  });
});

describe("BoostVideoOverlay in-frame controls contract", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const overlaySrc = readFileSync(
    join(here, "../../../marketplace/src/components/BoostVideoOverlay.tsx"),
    "utf8",
  );
  const homeSrc = readFileSync(
    join(here, "../../../marketplace/src/pages/Home.tsx"),
    "utf8",
  );

  it("anchors Message + Skip inside the player frame and drops the bottom banner", () => {
    expect(overlaySrc).toMatch(/data-testid="boost-ad-player-frame"/);
    expect(overlaySrc).toMatch(/data-testid="boost-controls-bar"/);
    expect(overlaySrc).toMatch(/absolute inset-x-0 bottom-0/);
    expect(overlaySrc).not.toMatch(/fixed bottom-0 left-0 right-0 z-\[100\] bg-gray-900/);
    expect(overlaySrc).toMatch(/resolveBoostAdCtaLabel/);
    expect(overlaySrc).toMatch(/button-boost-view-listing/);
    expect(overlaySrc).toMatch(/button-boost-skip/);
    expect(overlaySrc).toMatch(/text-boost-skip-countdown/);
  });

  it("keeps message CTA opening a conversation with the advertiser", () => {
    expect(overlaySrc).toMatch(/type === "message" && listing\.sellerId/);
    expect(overlaySrc).toMatch(/\/api\/conversations/);
    expect(overlaySrc).toMatch(/sellerId: listing\.sellerId/);
    expect(overlaySrc).toMatch(/source: "boost_ad"/);
  });

  it("limits personalized Home promos to one responsive row", () => {
    expect(homeSrc).toMatch(/HOME_PROMO_VIDEO_CARD_LIMIT/);
    expect(homeSrc).toMatch(/HOME_PROMO_VIDEO_PREVIEW_QUERY_LIMIT/);
    expect(homeSrc).toMatch(/selectHomePromoVideos/);
    expect(homeSrc).toMatch(/sort: "all"/);
    expect(homeSrc).toMatch(/placement: "home"/);
    expect(homeSrc).toMatch(/fm-promo-single-row/);
    expect(homeSrc).toMatch(
      /selectHomePromoVideos\(\s*\(data\.videos \?\? \[\]\) as PromoVideoItem\[\],\s*HOME_PROMO_VIDEO_DESKTOP_LIMIT,\s*\)/,
    );
    expect(homeSrc).toMatch(/videos\.slice\(0, cardLimit\)/);
    expect(homeSrc).toMatch(/data-testid="home-promo-video-strip"/);
    expect(homeSrc).toMatch(/data-home-promo-video-card="true"/);
    expect(homeSrc).toMatch(/href=\{`\/videos\?video=\$\{v\.id\}`\}/);
    expect(homeSrc).toMatch(/IntersectionObserver/);
    expect(homeSrc).toMatch(/source: "homepage"/);
    expect(homeSrc).toMatch(
      /HOME PROMO STRIP[\s\S]*<VideoPromoSection[\s\S]*FEATURED PRODUCTS/,
    );
    // Promo strip must sit outside the Featured product grid.
    const featuredIdx = homeSrc.indexOf("FEATURED PRODUCTS");
    expect(featuredIdx).toBeGreaterThan(-1);
    expect(homeSrc.slice(featuredIdx)).not.toMatch(/VideoPromoSection/);
  });
});


describe("listing video reuse in web Boost flows", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const path of ["pages/Boost.tsx", "components/BoostWizard.tsx", "pages/booster/BoosterCreate.tsx"]) {
    it("reuses the listing video with sound-capable preview: " + path, () => {
      const src = readFileSync(join(here, "../../../marketplace/src", path), "utf8");
      expect(src).toContain("listingVideoUrl");
      expect(src).toContain("reuseListingVideo: true");
      expect(src).toContain("autoPlay muted={false} controls");
      expect(src).toContain("toPlayableProductVideoUrl");
    });
  }
  it("sets the creative format along with the reused video", () => {
    const route = readFileSync(join(here, "../routes/boost.ts"), "utf8");
    expect(route).toContain('boostAdFormat: photo ? "image" : "video"');
    expect(route).toContain("...creative");
    expect(route).toContain("canonicalizeReusedListingBoostVideo(rawVideo, listing.listingVideoUrl)");
  });
});


describe("video interstitial impression accounting", () => {
  it("uses actual visible playback and the capped video impression endpoint", () => {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../marketplace/src/components/BoostVideoOverlay.tsx"), "utf8");
    expect(src).toContain("vid.currentTime >= 1 && visibility >= 0.6");
    expect(src).toContain("!document.hidden && !vid.paused && !vid.seeking");
    expect(src).toContain("/api/videos/${listing.id}/impression");
    expect(src).toContain('played: "true"');
    expect(src).not.toContain('trackBoostEvent(listing.id, isImageAd ? "view" : "video_view")');
  });
});


describe("Stripe Boost return verification", () => {
  it.each([["1day", 1, true], ["3day", 3, true], ["7day", 7, false]] as const)(
    "accepts verified %s for its actual listing and duration",
    (plan, durationDays, hasVideo) => {
      expect(readVerifiedBoostCheckout({ activated: true, listingId: 42, plan, durationDays, hasVideo }, 42))
        .toEqual({ plan, durationDays, hasVideo });
    },
  );

  it.each([
    null, {},
    { activated: true },
    { activated: false, listingId: 42, plan: "1day", durationDays: 1, hasVideo: true },
    { activated: true, listingId: 99, plan: "1day", durationDays: 1, hasVideo: true },
    { activated: true, listingId: 42, plan: "7day", durationDays: 1, hasVideo: true },
    { activated: true, listingId: 42, plan: "7day", durationDays: 7 },
    { activated: true, listingId: 42, plan: "7day", durationDays: "7", hasVideo: false },
  ])("rejects unconfirmed or mismatched response %#", payload => {
    expect(readVerifiedBoostCheckout(payload, 42)).toBeNull();
  });

  it("requires real server verification before the return UI displays activation", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const page = readFileSync(join(here, "../../../marketplace/src/pages/Boost.tsx"), "utf8");
    const returnSection = page.slice(page.indexOf("const [stripeReturn"), page.indexOf("if (!allowedMethods.includes(payMethod))"));
    expect(returnSection).toContain("readVerifiedBoostCheckout(data, listingId)");
    expect(returnSection.indexOf("if (!confirmed)")).toBeGreaterThan(-1);
    expect(returnSection.indexOf('setStep("activated")')).toBeGreaterThan(returnSection.indexOf("if (!confirmed)"));
    expect(page).toContain('data-testid="button-retry-boost-verification"');
    expect(page).toContain("days, count: days");
  });

  it("requires persisted paid transaction and matching active listing before API success", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const route = readFileSync(join(here, "../routes/boost.ts"), "utf8");
    const verify = route.slice(route.indexOf('router.post("/boost/verify-stripe-payment"'));
    expect(verify).toContain('payment.status !== "succeeded"');
    expect(verify).toContain('current.paymentStatus !== "paid"');
    expect(verify).toContain("current.paymentRef !== payment.id");
    expect(verify).toContain("listing.boostExpiresAt.getTime() !== current.expiresAt.getTime()");
    expect(verify).toContain("durationDays: days");
    expect(verify.indexOf("activated: true")).toBeGreaterThan(verify.indexOf("current.paymentStatus"));
  });
});
