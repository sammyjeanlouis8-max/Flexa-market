import assert from "node:assert/strict";
import { resolveMediaUrl } from "./mediaUrl.ts";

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
console.log("mediaUrl.test.ts OK");
