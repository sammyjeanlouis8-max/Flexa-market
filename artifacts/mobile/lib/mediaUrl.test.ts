import assert from "node:assert/strict";
import { resolveMediaUrl, adminPromoMediaSource, adminPromoVideoPosterUrl, adminAvatarSource } from "./mediaUrl.ts";

// Smoke checks — run via: npx tsx artifacts/mobile/lib/mediaUrl.test.ts
assert.equal(resolveMediaUrl(null), undefined);
assert.equal(resolveMediaUrl(""), undefined);
assert.match(
  resolveMediaUrl("/api/storage/wasabi-image?key=x") || "",
  /^https?:\/\/.+\/api\/storage\/wasabi-image\?key=x$/,
);
const avif =
  "https://res.cloudinary.com/dvkbgodbk/image/upload/v1/flexa-market/x.avif";
const jpg = resolveMediaUrl(avif) || "";
assert.match(jpg, /\/f_jpg\//);
assert.match(jpg, /\.jpg$/);
for (const local of ["file:///tmp/photo.jpg", "content://media/images/7", "ph://asset"]) {
  assert.equal(resolveMediaUrl(local), local);
}

// Admin previews use the same origin and a fresh signed, Range-capable URL.
const privatePath = "/api/storage/video-stream?key=uploads%2Fvideos%2Ftest.mp4&asset=proof.token";
const media = adminPromoMediaSource(privatePath, "staff-token", "video");
assert.ok(media);
const u = new URL(media.uri);
assert.equal(u.pathname, "/api/storage/video-stream");
assert.equal(u.searchParams.get("asset"), "proof.token");
assert.equal(media.headers?.Authorization, "Bearer staff-token");
const legacy = privatePath.replace("video-stream", "wasabi-image");
assert.equal(adminPromoMediaSource(legacy, "staff-token", "video")?.uri, media.uri);
const poster = adminPromoVideoPosterUrl(privatePath);
assert.ok(poster);
assert.equal(new URL(poster).pathname, "/api/storage/video-poster");
assert.equal(new URL(poster).searchParams.get("key"), "uploads/videos/test.mp4");
assert.equal(new URL(poster).searchParams.get("asset"), "proof.token");
assert.equal(adminPromoMediaSource(poster, "staff-token")?.headers?.Authorization, "Bearer staff-token");
assert.equal(adminPromoMediaSource("https://external.example/poster.jpg", "staff-token")?.headers, undefined);
assert.equal(adminPromoMediaSource("https://external.example" + privatePath, "staff-token", "video"), undefined);
assert.equal(adminPromoVideoPosterUrl("https://external.example" + privatePath), undefined);
assert.equal(adminPromoMediaSource("/api/storage/video-stream", "staff-token", "video"), undefined);
assert.equal(adminPromoMediaSource("file:///tmp/video.mp4", "staff-token", "video"), undefined);
assert.equal(adminPromoMediaSource("/api/admin/users", "staff-token")?.headers, undefined);
assert.equal(adminAvatarSource(""), undefined);
assert.equal(adminAvatarSource("  "), undefined);
assert.match(adminAvatarSource("https://res.cloudinary.com/demo/image/upload/v1/a.png")?.uri || "", /c_fill,w_240/);
assert.equal(adminAvatarSource("https://s3.us-east-1.wasabisys.com/bucket/uploads/a.jpg", "t")?.headers?.Authorization, "Bearer t");
assert.equal(adminAvatarSource("https://www.flexamarket.com/api/storage/wasabi-image?key=uploads%2Fa.jpg", "t")?.headers?.Authorization, "Bearer t");
assert.equal(adminAvatarSource("https://external.example/a.jpg", "t")?.headers, undefined);
console.log("mediaUrl.test.ts OK");
