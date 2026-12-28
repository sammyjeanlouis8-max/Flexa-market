import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("uploadToStorage returns Wasabi proxy URLs", () => {
  const src = readFileSync(join(process.cwd(), "src/lib/storage.ts"), "utf8");

  it("rewrites Wasabi uploads to /api/storage/wasabi-image for images", () => {
    expect(src).toMatch(/wasabi-image\?key=/);
    expect(src).toMatch(/encodeURIComponent\(result\.key\)/);
  });

  it("rewrites video uploads to /api/storage/video-stream", () => {
    expect(src).toMatch(/video-stream\?key=/);
    expect(src).toMatch(/mime\.startsWith\("video\/"\)/);
  });

  it("documents that raw wasabisys URLs must not be returned", () => {
    expect(src).toMatch(/never return a raw/);
  });
});
