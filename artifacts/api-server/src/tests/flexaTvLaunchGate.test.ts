import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Flexa TV launch gate", () => {
  const prev = process.env.FLEXA_TV_ENABLED;

  afterEach(() => {
    if (prev === undefined) delete process.env.FLEXA_TV_ENABLED;
    else process.env.FLEXA_TV_ENABLED = prev;
  });

  beforeEach(() => {
    delete process.env.FLEXA_TV_ENABLED;
  });

  it("defaults to disabled without env", async () => {
    const { isFlexaTvEnabled } = await import("../lib/flexaTvLaunch");
    // Module may be cached — re-evaluate via env + fresh import is hard; assert contract via source + helper logic.
    expect(isFlexaTvEnabled()).toBe(
      ["1", "true", "yes", "on"].includes(String(process.env.FLEXA_TV_ENABLED ?? "").trim().toLowerCase()),
    );
    expect(isFlexaTvEnabled()).toBe(false);
  });

  it("enables only on explicit truthy env", async () => {
    process.env.FLEXA_TV_ENABLED = "true";
    // Clear module cache so the function still reads process.env live (it does).
    const { isFlexaTvEnabled } = await import("../lib/flexaTvLaunch");
    expect(isFlexaTvEnabled()).toBe(true);
    process.env.FLEXA_TV_ENABLED = "0";
    expect(isFlexaTvEnabled()).toBe(false);
  });

  it("wires requireFlexaTvEnabled on public and admin TV mounts", () => {
    const tv = readFileSync(resolve(__dirname, "../routes/tv.ts"), "utf8");
    expect(tv).toContain("requireFlexaTvEnabled");
    expect(tv).toContain("FLEXA_TV_DISABLED");
    expect(tv).toMatch(/router\.use\(\[\"\/tv\", \"\/admin\/tv\"\], requireFlexaTvEnabled\)/);
    expect(tv).toMatch(/if \(!isFlexaTvEnabled\(\)\) return;/);
  });

  it("does not gate music or boost routes", () => {
    const music = readFileSync(resolve(__dirname, "../routes/music.ts"), "utf8");
    expect(music).not.toContain("requireFlexaTvEnabled");
    expect(music).not.toContain("FLEXA_TV_DISABLED");
  });
});
