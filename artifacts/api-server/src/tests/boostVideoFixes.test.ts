import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://user:pass@localhost:5432/flexa_test";
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret-for-boost-fixes";

vi.mock("../middlewares/auth", () => ({ hasRole: () => false }));
vi.mock("@workspace/db", () => ({
  db: {},
  boostsTable: {},
  listingsTable: {},
  mediaReviewsTable: {},
  notificationsTable: {},
  usersTable: {},
}));
vi.mock("../lib/mediaModeration", () => ({
  blurEvidenceApprox: vi.fn(),
  formatTimestamp: vi.fn(),
  moderateMediaFromUrl: vi.fn(),
  storeEvidenceImage: vi.fn(),
}));

const { boostActivationLifecycle, isVideoOnlyBoostListing } = await import("../lib/boostCheckout");
const { isMediaReviewPubliclyAllowed, storageKeyMatchPatterns } = await import("../lib/mediaReviewService");
const { adminVideoMedia } = await import("../lib/adminBoostVideo");
const { videoThumbnailPath } = await import("../lib/videoPoster");

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const video = "/api/storage/wasabi-image?key=uploads%2Fvideos%2Fclip_1.mp4";

describe("boost video lifecycle", () => {
  it("publishes a paid video-only draft", () => {
    expect(boostActivationLifecycle({ status: "hidden", lifecycleStatus: "draft" })).toEqual({ lifecycleStatus: "published" });
    expect(boostActivationLifecycle({ status: "available", lifecycleStatus: "published" })).toEqual({});
    expect(source("../routes/boost.ts")).toContain("...boostActivationLifecycle(listing)");
  });

  it("keeps drafts through the startup backfill", () => {
    expect(source("../lib/migrations.ts")).toContain("WHEN lifecycle_status = 'draft' AND status = 'hidden'");
  });

  it("recognizes video-only listings after suspension", () => {
    expect(isVideoOnlyBoostListing({ status: "removed", price: 0, images: [], boostVideoUrl: video })).toBe(true);
    expect(isVideoOnlyBoostListing({ status: "removed", price: 0, images: [] }, true)).toBe(true);
    expect(isVideoOnlyBoostListing({ status: "available", price: 20, images: ["x"], boostVideoUrl: video }, true)).toBe(false);
  });
});

describe("boost video media review", () => {
  it("holds promotional videos until approval", () => {
    expect(isMediaReviewPubliclyAllowed({ scope: "boost_video", status: "pending" })).toBe(false);
    expect(isMediaReviewPubliclyAllowed({ scope: "boost_video", status: "approved" })).toBe(true);
    expect(isMediaReviewPubliclyAllowed({ scope: "listing_image", status: "pending" })).toBe(true);
    expect(isMediaReviewPubliclyAllowed(undefined)).toBe(true);
  });

  it("matches URL-encoded storage keys", () => {
    expect(storageKeyMatchPatterns("uploads/videos/clip_1.mp4")).toContain("%uploads\\%2Fvideos\\%2Fclip\\_1.mp4%");
  });
});

describe("boost video thumbnails", () => {
  it("derives a still from the stored video", () => {
    expect(videoThumbnailPath(video)).toBe("/api/storage/video-poster?key=uploads%2Fvideos%2Fclip_1.mp4");
    const media = adminVideoMedia(video, 1);
    expect(media.videoUrl).toContain("/api/storage/video-stream?key=");
    expect(media.posterUrl).toContain("/api/storage/video-poster?key=");
    expect(media.posterUrl).toContain("&asset=");
  });
});
