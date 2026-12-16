import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const music = readFileSync(resolve(__dirname, "../routes/music.ts"), "utf8");
const gate = readFileSync(resolve(__dirname, "../lib/musicCopyrightGate.ts"), "utf8");
const audd = readFileSync(resolve(__dirname, "../lib/auddClient.ts"), "utf8");

describe("music copyright routes / AudD wiring (static)", () => {
  it("bulk approve enforces COPYRIGHT_BLOCK", () => {
    expect(music).toContain("COPYRIGHT_BLOCK");
    expect(music).toContain("evaluatePublish");
    expect(music).toContain("audd-scan");
    expect(music).toContain("copyright-dispute");
  });

  it("AudD client is server-only and uses AUDD_API_TOKEN", () => {
    expect(audd).toContain("AUDD_API_TOKEN");
    expect(audd).toContain("api.audd.io");
    expect(audd).toMatch(/server-side only|Never import/i);
  });

  it("gate documents no-match is never ownership", () => {
    expect(gate).toContain("unverified_no_match");
    expect(gate).toMatch(/NEVER/);
  });
});
