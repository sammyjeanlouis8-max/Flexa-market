import { describe, it, expect } from "vitest";
import { serviceGallery, allowsLocalCountry } from "../lib/serviceMedia";
import {
  mediaList,
  moveLeft,
  videoUrl,
  phase,
  serviceCopy,
} from "../../../../lib/servicePresentation";
describe("services presentation", () => {
  it("round trips cover replacement, removal and deduplicated media", () => {
    const a = "https://example.com/a.webp",
      b = "https://example.com/b.mov?token=a";
    expect(serviceGallery([a, b, b], a)).toEqual([b]);
    expect(mediaList([a, "", null, b, a])).toEqual([a, b]);
    expect(moveLeft([a, b], 1)).toEqual([b, a]);
    expect(videoUrl(b)).toBe(true);
    expect(serviceGallery([], b)).toEqual([]);
  });
  it("rejects malformed media and excessive lists", () => {
    for (const value of [
      "x",
      ["file:///abc"],
      ["javascript:alert(1)"],
      [{}],
      Array(13).fill("https://example.com/a"),
    ])
      expect(serviceGallery(value, null)).toBeNull();
  });
  it("requires a matching local country", () => {
    expect(allowsLocalCountry("Haiti", " Haiti ")).toBe(true);
    expect(allowsLocalCountry("Haiti", undefined)).toBe(false);
    expect(allowsLocalCountry("Haiti", "Canada")).toBe(false);
  });
  it("keeps publication review separate from owner status", () => {
    expect(phase({ status: "inactive", reviewStatus: "approved" })).toBe(
      "closed",
    );
    expect(phase({ status: "active", reviewStatus: "under_review" })).toBe(
      "review",
    );
    expect(phase({ status: "published" })).toBe("active");
    expect(phase({ status: "paused" })).toBe("closed");
    expect(phase({ status: "active", reviewStatus: "rejected" })).toBe(
      "rejected",
    );
    expect(serviceCopy("ht-HT").pause).toBe("Fèmen sèvis la");
  });
});
