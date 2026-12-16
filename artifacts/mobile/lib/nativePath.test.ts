import assert from "node:assert/strict";
import { mapWebPathToNative } from "./nativePath.ts";

assert.equal(mapWebPathToNative("/faq"), "/help-center");
// Wallet web paths resolve to Orders (no wallet UI on native)
assert.equal(mapWebPathToNative("/wallet/transfer"), "/orders");
assert.equal(mapWebPathToNative("/bnpl"), "/orders");
assert.equal(mapWebPathToNative("/wallet"), "/orders");
assert.equal(mapWebPathToNative("/wholesale"), "/wholesale");
assert.equal(mapWebPathToNative("/restaurant"), "/restaurant");
assert.equal(mapWebPathToNative("/auto-parts"), "/autoparts");
assert.equal(mapWebPathToNative("/messages"), "/inbox");
assert.equal(mapWebPathToNative("/messages/42"), "/chat/42");
assert.equal(mapWebPathToNative("/listings/152"), "/listing/152");
assert.equal(mapWebPathToNative("/listings/152/video"), "/listing/152");
assert.equal(mapWebPathToNative("/settings/identity"), "/kyc");
assert.equal(mapWebPathToNative("/saved"), "/favorites");
assert.equal(mapWebPathToNative("/profile/9"), "/shop/9");
assert.equal(
  mapWebPathToNative("https://flexamarket.com/orders/7"),
  "/orders/7",
);
assert.equal(mapWebPathToNative("https://example.com/x"), null);
assert.equal(mapWebPathToNative("/search?category=auto-parts"), "/search?category=auto-parts");

console.log("nativePath.test.ts OK");

for (const path of ["/music", "/music/upload", "/music/play/1", "https://flexamarket.com/music/earnings"]) {
  assert.equal(mapWebPathToNative(path), "/");
}
