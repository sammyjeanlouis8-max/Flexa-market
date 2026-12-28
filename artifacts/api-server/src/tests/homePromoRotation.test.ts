import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const videosSrc = readFileSync(join(here, "../routes/videos.ts"), "utf8");
const analyticsSrc = readFileSync(join(here, "../lib/boostAnalytics.ts"), "utf8");
const homeSrc = readFileSync(
  join(here, "../../../marketplace/src/pages/Home.tsx"),
  "utf8",
);
const mobileHomeSrc = readFileSync(
  join(here, "../../../mobile/app/(tabs)/index.tsx"),
  "utf8",
);
const mobileVideosApiSrc = readFileSync(
  join(here, "../../../mobile/lib/videosApi.ts"),
  "utf8",
);
const homeCss = readFileSync(
  join(here, "../../../marketplace/src/index.css"),
  "utf8",
);

describe("home personalized promo video rotation", () => {
  it("scopes home placement to max 3 videos with budget-aware soft pacing", () => {
    expect(videosSrc).toMatch(/placement === "home"/);
    expect(videosSrc).toMatch(/homeDeliveryScore/);
    expect(videosSrc).toMatch(/viewerRecencyPenalty/);
    expect(videosSrc).toMatch(/campaignRemainingCapacity|IMPRESSIONS_PER_USD/);
    expect(videosSrc).toMatch(/\.limit\(homePlacement \? 3 : limit \+ 1\)/);
    expect(videosSrc).toMatch(/MAX_AUTO_IMPRESSIONS_PER_VIEWER_24H/);
    expect(videosSrc).toMatch(/MIN_AUTO_IMPRESSION_INTERVAL_MS/);
    // Soft demote only — never hard-filter feed rows by recent impressions.
    expect(videosSrc).not.toMatch(
      /conditions\.push\(\s*sql`\s*\(\$\{recentViewerImpressions\}\)/,
    );
    expect(analyticsSrc).toMatch(/MAX_AUTO_IMPRESSIONS_PER_VIEWER_24H = 3/);
    expect(analyticsSrc).toMatch(/MIN_AUTO_IMPRESSION_INTERVAL_MS = 30 \* 60 \* 1000/);
  });

  it("web home requests placement=home with stable guest viewerKey", () => {
    expect(homeSrc).toMatch(/placement: "home"/);
    expect(homeSrc).toMatch(/sort: "all"/);
    expect(homeSrc).toMatch(/getOrCreateBoostGuestId/);
    expect(homeSrc).toMatch(/AbortController/);
    expect(homeSrc).toMatch(/fm-promo-single-row/);
    expect(homeSrc).toMatch(/promo-fill-/);
    expect(homeSrc).toMatch(/source: "homepage"/);
    expect(homeSrc).toMatch(/IntersectionObserver/);
    expect(homeSrc).toMatch(/impressionsEnabled/);
    expect(homeSrc).toMatch(/selectHomePromoFillers/);
    expect(homeSrc).toMatch(/if \(loading\) return null/);
    expect(homeSrc).toMatch(/cards\.length \+ fillers\.length === 0/);
    expect(homeSrc).not.toMatch(/videoIds\.has/);
  });

  it("fills desktop width with compact square promo tiles (no empty gutter)", () => {
    expect(homeCss).toMatch(/\.fm-promo-single-row/);
    expect(homeCss).toMatch(
      /@media \(min-width: 768px\)[\s\S]*\.fm-promo-single-row[\s\S]*repeat\(3, minmax\(0, 1fr\)\)/,
    );
    expect(homeCss).toMatch(
      /\[data-home-promo-video-card="true"\][\s\S]*aspect-ratio: 1 \/ 1/,
    );
    expect(homeCss).not.toMatch(/minmax\(0, 168px\)/);
    expect(homeCss).toMatch(
      /@media \(min-width: 768px\)[\s\S]*\.fm-home-image[\s\S]*aspect-ratio: 1 \/ 1/,
    );
    expect(homeSrc).toMatch(/aspect-\[3\/4\] md:aspect-square/);
  });

  it("native home requests placement=home and fills empty cells", () => {
    expect(mobileVideosApiSrc).toMatch(/placement\?: "home"/);
    expect(mobileVideosApiSrc).toMatch(/viewerKey\?: string/);
    expect(mobileHomeSrc).toMatch(/placement: "home"/);
    expect(mobileHomeSrc).toMatch(/getOrCreateBoostGuestId/);
    expect(mobileHomeSrc).toMatch(/homePromoFillers/);
    expect(mobileHomeSrc).toMatch(/HomePromoVideoCell/);
    expect(mobileHomeSrc).toMatch(/impressionsEnabled/);
    expect(mobileHomeSrc).toMatch(/source: "homepage"/);
    expect(mobileHomeSrc).toMatch(/measureInWindow/);
    expect(mobileHomeSrc).toMatch(/params: \{ selected: String\(video\.id\) \}/);
    expect(mobileHomeSrc).toMatch(/homePromoVideos\.length \+ homePromoFillers\.length/);
    expect(mobileHomeSrc).toContain("preparingHome || promoCount > 0");
    expect(mobileHomeSrc).not.toMatch(/homePromoVideos\.map\(\(v\) => String\(v\.id\)\)/);
  });

  it("home promo plays without a poster and falls back to its image on player error", () => {
    expect(videosSrc).toMatch(/boostImageUrl:\s*listingsTable\.boostImageUrl/);
    expect(videosSrc).toMatch(/const boostPoster = typeof r\.boostImageUrl/);
    expect(videosSrc).toMatch(/if \(boostPoster\) return boostPoster/);
    expect(mobileVideosApiSrc).toMatch(/video\.boostImageUrl/);
    expect(mobileVideosApiSrc).toMatch(/raw\.boostImageUrl/);
    expect(mobileHomeSrc).toMatch(/onError=\{\(\) => setPosterFailed\(true\)\}/);
    expect(mobileHomeSrc).toMatch(/resolvePromoVideoPoster\(video\)/);
    expect(mobileHomeSrc).toMatch(/from "expo-av"/);
    expect(mobileHomeSrc).toContain("const canPlay = Boolean(playableUrl) && failedUrl !== playableUrl");
    expect(mobileHomeSrc).toMatch(/canPlay \? \([\s\S]*?<Video[\s\S]*?setFailedUrl\(playableUrl\)[\s\S]*?\) : posterUri && !posterFailed \? \([\s\S]*?<Image/);
    expect(mobileHomeSrc).toContain("shouldPlay={shouldPlay}");
    expect(mobileHomeSrc).not.toMatch(/if \(!resolvePromoVideoPoster\(video\)\) return false/);
  });
});
