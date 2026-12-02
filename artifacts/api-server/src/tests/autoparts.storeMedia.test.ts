import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  sanitizeAutopartsMediaList,
  sanitizeAutopartsMediaUrl,
  sanitizeAutopartsPrivateKeys,
} from "../lib/autoparts";

describe("autoparts store media sanitization", () => {
  it("accepts Wasabi/CDN image URLs and rejects unsafe values", () => {
    expect(sanitizeAutopartsMediaUrl("/api/storage/objects/uploads/logo.jpg")).toBe(
      "/api/storage/objects/uploads/logo.jpg",
    );
    expect(sanitizeAutopartsMediaUrl("https://cdn.example.com/cover.jpg")).toBe(
      "https://cdn.example.com/cover.jpg",
    );
    expect(sanitizeAutopartsMediaUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeAutopartsMediaUrl("data:image/png;base64,abc")).toBeNull();
    expect(sanitizeAutopartsMediaUrl("https://placehold.co/600x400")).toBeNull();
    expect(sanitizeAutopartsMediaUrl("not-a-url")).toBeNull();
  });

  it("dedupes and caps gallery lists", () => {
    const urls = sanitizeAutopartsMediaList(
      [
        "/api/storage/objects/a.jpg",
        "/api/storage/objects/a.jpg",
        "javascript:bad",
        "/api/storage/objects/b.jpg",
      ],
      2,
    );
    expect(urls).toEqual(["/api/storage/objects/a.jpg", "/api/storage/objects/b.jpg"]);
  });

  it("sanitizes optional private license keys", () => {
    expect(sanitizeAutopartsPrivateKeys(["uploads/docs/license.pdf", "../etc/passwd", ""])).toEqual([
      "uploads/docs/license.pdf",
    ]);
  });

  it("wires sanitizers into registration create/patch routes", () => {
    const routes = readFileSync(resolve(__dirname, "../routes/autoparts.ts"), "utf8");
    expect(routes).toContain("sanitizeAutopartsMediaUrl");
    expect(routes).toContain("sanitizeAutopartsMediaList");
    expect(routes).toContain("sanitizeAutopartsPrivateKeys");
    expect(routes).toContain("Invalid logo image URL");
    expect(routes).toContain("Invalid cover image URL");
    expect(routes).toContain("Invalid gallery image URLs");
  });
});
