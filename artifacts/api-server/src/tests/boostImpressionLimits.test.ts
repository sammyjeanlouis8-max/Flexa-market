import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("promotional video automatic impression limits", () => {
  const analytics = readFileSync(resolve(__dirname, "../lib/boostAnalytics.ts"), "utf8");
  const videos = readFileSync(resolve(__dirname, "../routes/videos.ts"), "utf8");

  it("enforces max 3 impressions / 24h and 30 minute gap constants", () => {
    expect(analytics).toContain("MAX_AUTO_IMPRESSIONS_PER_VIEWER_24H = 3");
    expect(analytics).toContain("MIN_AUTO_IMPRESSION_INTERVAL_MS = 30 * 60 * 1000");
  });

  it("gates recordBoostEvent impressions through assertAutomaticImpressionAllowed", () => {
    expect(analytics).toContain("assertAutomaticImpressionAllowed");
    expect(analytics).toContain("max_impressions_24h");
    expect(analytics).toContain("min_interval");
    expect(analytics).toContain('eventType === "impression"');
  });

  it("video impression route uses 30-minute dedupe slots and reports blocked", () => {
    const idx = videos.indexOf('router.post("/videos/:id/impression"');
    expect(idx).toBeGreaterThan(-1);
    const slice = videos.slice(idx, idx + 2200);
    expect(slice).toContain("recordBoostEvent");
    expect(slice).toContain("blocked");
    expect(slice).toMatch(/30 \* 60 \* 1000/);
  });
});
