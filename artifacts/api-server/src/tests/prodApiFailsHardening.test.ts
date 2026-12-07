import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("prod API FAIL hardening", () => {
  const ratings = readFileSync(resolve(__dirname, "../routes/ratings.ts"), "utf8");
  const wallet = readFileSync(resolve(__dirname, "../routes/walletMonitor.ts"), "utf8");
  const tv = readFileSync(resolve(__dirname, "../routes/tv.ts"), "utf8");
  const translation = readFileSync(resolve(__dirname, "../routes/translation.ts"), "utf8");

  it("rating-status uses rowsOf (drizzle execute shape)", () => {
    expect(ratings).toMatch(/rating-status[\s\S]*rowsOf\(await db\.execute/);
    expect(ratings).not.toMatch(/const \[rows\] = await db\.execute/);
  });

  it("wallet-monitor analyze uses completeChat and never 503", () => {
    expect(wallet).toContain('completeChat');
    expect(wallet).toContain('isFlexaAiMasterEnabled');
    expect(wallet).not.toMatch(/res\.status\(503\)/);
    expect(wallet).not.toContain("@anthropic-ai/sdk");
  });

  it("disables unauthorized YTS/vidsrc/Jikan TV catalogs", () => {
    expect(tv).toContain("UNAUTHORIZED_SOURCE_DISABLED");
    expect(tv).toContain("UNAUTHORIZED_TV_SOURCE");
    expect(tv).not.toContain("fetchYtsListMovies");
    expect(tv).not.toContain("YTS_API_BASES");
    expect(tv).toMatch(/tv\/movies[\s\S]*UNAUTHORIZED_TV_SOURCE/);
    expect(tv).toMatch(/admin\/tv\/import\/yts[\s\S]*UNAUTHORIZED_TV_SOURCE/);
    expect(tv).toMatch(/admin\/tv\/import\/anime[\s\S]*UNAUTHORIZED_TV_SOURCE/);
  });

  it("translate soft failures stay on non-gateway status", () => {
    expect(translation).toContain("TRANSLATE_UNAVAILABLE_STATUS = 500");
    expect(translation).not.toMatch(/TRANSLATE_UNAVAILABLE_STATUS = 502/);
  });

  it("music like/dislike inserts without fragile ON CONFLICT", () => {
    const music = readFileSync(resolve(__dirname, "../routes/music.ts"), "utf8");
    expect(music).toContain("INSERT INTO music_likes (track_id, user_id) VALUES");
    expect(music).not.toMatch(/INSERT INTO music_likes[\s\S]{0,120}ON CONFLICT/);
  });

  it("defaults Gemini away from retired gemini-2.5-flash", () => {
    const gemini = readFileSync(resolve(__dirname, "../lib/geminiProvider.ts"), "utf8");
    expect(gemini).toContain('GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite"');
    expect(gemini).toContain("DEPRECATED_GEMINI_MODELS");
  });
});
