import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { posterCacheKeyForVideo, wasabiVideoPosterPath } from "../lib/videoPoster";

describe("wasabiVideoPosterPath", () => {
  it("builds poster URL from wasabi key / stream path", () => {
    expect(
      wasabiVideoPosterPath(
        "/api/storage/video-stream?key=uploads%2Fvideos%2F88cdd592-e402-440e-85d3-2537c4111fdb.mp4",
      ),
    ).toBe(
      "/api/storage/video-poster?key=uploads%2Fvideos%2F88cdd592-e402-440e-85d3-2537c4111fdb.mp4",
    );
    expect(wasabiVideoPosterPath("uploads/videos/demo.mp4")).toMatch(
      /\/api\/storage\/video-poster\?key=uploads%2Fvideos%2Fdemo\.mp4/,
    );
    expect(wasabiVideoPosterPath("https://res.cloudinary.com/x/video/upload/v1/a.mp4")).toBeNull();
  });

  it("uses stable cache keys", () => {
    expect(posterCacheKeyForVideo("uploads/videos/a.mp4")).toMatch(
      /^uploads\/video-posters\/[a-f0-9]{40}\.jpg$/,
    );
  });
});

describe("home feed + storage wire video posters", () => {
  it("videos feed falls back to wasabiVideoPosterPath", () => {
    const src = readFileSync(resolve(__dirname, "../routes/videos.ts"), "utf8");
    expect(src).toContain("wasabiVideoPosterPath");
    expect(src).toContain('from "../lib/videoPoster"');
  });

  it("storage exposes /storage/video-poster", () => {
    const src = readFileSync(resolve(__dirname, "../routes/storage.ts"), "utf8");
    expect(src).toContain('"/storage/video-poster"');
    expect(src).toContain("getOrCreateVideoPosterJpeg");
  });
});
