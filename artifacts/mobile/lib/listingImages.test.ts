import assert from "node:assert/strict";
import { cleanListingImageUrls, resolveListingImageUrl } from "./listingImages.ts";

assert.equal(resolveListingImageUrl(null), undefined);
assert.equal(resolveListingImageUrl(""), undefined);

const relative = resolveListingImageUrl("/api/storage/wasabi-image?key=listings/abc.jpg");
assert.ok(relative);
assert.match(relative!, /^https?:\/\//);
assert.match(relative!, /\/api\/storage\/wasabi-image\?key=/);

const cleaned = cleanListingImageUrls([
  "/api/storage/objects/foo.jpg",
  "/api/storage/objects/foo.jpg",
  "https://placehold.co/100",
  "https://flexamarket.com/api/storage/objects/bar.jpg",
]);
assert.ok(cleaned.length >= 1);
assert.ok(cleaned.every((u) => /^https?:\/\//.test(u)));
assert.equal(cleaned.filter((u) => u.includes("foo.jpg")).length, 1);

console.log("listingImages.test.ts: ok");
