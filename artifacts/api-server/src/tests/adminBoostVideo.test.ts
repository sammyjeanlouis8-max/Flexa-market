import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@workspace/db", () => {
  const state = {
    boost: null as any,
    review: null as any,
  };
  const chain = (result: any) => {
    const api: any = {
      from: () => api,
      innerJoin: () => api,
      where: () => api,
      orderBy: () => api,
      limit: async () => result,
      select: () => api,
    };
    return api;
  };
  return {
    db: {
      select: (shape?: any) => {
        // Heuristic: boost join query returns boost row; review returns review
        if (shape && "boostId" in (shape || {})) {
          return chain(state.boost ? [state.boost] : []);
        }
        if (shape && "status" in (shape || {}) && !("boostId" in (shape || {}))) {
          return chain(state.review ? [state.review] : []);
        }
        return chain(state.boost ? [state.boost] : []);
      },
      __state: state,
    },
    boostsTable: { id: "id", listingId: "listingId", videoUrl: "videoUrl" },
    listingsTable: { id: "id", boostVideoUrl: "boostVideoUrl", images: "images", title: "title", country: "country" },
    mediaReviewsTable: { id: "id", status: "status", assetUrl: "assetUrl" },
  };
});

vi.mock("../lib/s3", () => ({
  extractWasabiKey: (raw: string) => {
    if (!raw) return null;
    if (raw.includes("missing")) return null;
    if (raw.includes("uploads/videos/")) {
      const m = raw.match(/uploads\/videos\/[A-Za-z0-9._\/-]+/);
      return m ? m[0] : "uploads/videos/demo.mp4";
    }
    return null;
  },
}));

vi.mock("../lib/boostVideoAsset", () => ({
  createVideoAssetProof: () => "proof.token",
}));

describe("resolveAdminBoostVideo", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("resolves campaign #120 video from boost.videoUrl (not listing alone)", async () => {
    const dbMod = await import("@workspace/db");
    (dbMod as any).db.__state.boost = {
      boostId: 120,
      listingId: 175,
      boostVideoUrl: "/api/storage/wasabi-image?key=uploads/videos/campaign-120.mp4",
      listingBoostVideoUrl: "/api/storage/wasabi-image?key=uploads/videos/listing-shared.mp4",
      listingImage: ["https://cdn.example/poster.jpg"],
      listingTitle: "test boots",
    };
    (dbMod as any).db.__state.review = { status: "pending" };

    const { resolveAdminBoostVideo } = await import("../lib/adminBoostVideo");
    const result = await resolveAdminBoostVideo({ boostId: 120, adminUserId: 1 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.boostId).toBe(120);
    expect(result.listingId).toBe(175);
    expect(result.source).toBe("boost");
    expect(result.playUrl).toContain(encodeURIComponent("uploads/videos/campaign-120.mp4"));
    expect(result.playUrl).toContain("asset=");
    expect(result.mediaReviewStatus).toBe("pending");
  });

  it("falls back to listing video when campaign has no video_url yet", async () => {
    const dbMod = await import("@workspace/db");
    (dbMod as any).db.__state.boost = {
      boostId: 117,
      listingId: 165,
      boostVideoUrl: null,
      listingBoostVideoUrl: "/api/storage/wasabi-image?key=uploads/videos/legacy.mp4",
      listingImage: [],
      listingTitle: "Boost Video draft",
    };
    (dbMod as any).db.__state.review = null;

    const { resolveAdminBoostVideo } = await import("../lib/adminBoostVideo");
    const result = await resolveAdminBoostVideo({ boostId: 117, adminUserId: 1 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.source).toBe("listing");
    expect(result.playUrl).toContain(encodeURIComponent("uploads/videos/legacy.mp4"));
  });

  it("returns VIDEO_UNAVAILABLE when file key cannot be resolved", async () => {
    const dbMod = await import("@workspace/db");
    (dbMod as any).db.__state.boost = {
      boostId: 1,
      listingId: 2,
      boostVideoUrl: "missing-file",
      listingBoostVideoUrl: null,
      listingImage: [],
      listingTitle: "x",
    };

    const { resolveAdminBoostVideo } = await import("../lib/adminBoostVideo");
    const result = await resolveAdminBoostVideo({ boostId: 1, adminUserId: 1 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("VIDEO_UNAVAILABLE");
  });

  it("returns NOT_FOUND for unknown boost id", async () => {
    const dbMod = await import("@workspace/db");
    (dbMod as any).db.__state.boost = null;

    const { resolveAdminBoostVideo } = await import("../lib/adminBoostVideo");
    const result = await resolveAdminBoostVideo({ boostId: 999, adminUserId: 1 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("NOT_FOUND");
  });
});

describe("admin boost video route guards (source check)", () => {
  it("registers GET /admin/boosts/:boostId/video behind requireAdmin", async () => {
    const fs = await import("node:fs/promises");
    const src = await fs.readFile(
      new URL("../routes/admin.ts", import.meta.url),
      "utf8",
    );
    expect(src).toContain('router.get("/admin/boosts/:boostId/video", requireAdmin');
    expect(src).toContain("countsAsImpression: false");
    expect(src).toContain("usesSellerBudget: false");
  });
});
