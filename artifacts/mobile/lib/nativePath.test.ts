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

assert.equal(mapWebPathToNative("/admin/live-support?thread=81"), "/admin/support/81");
assert.equal(mapWebPathToNative("/admin/live-support?thread=invalid"), "/admin");
assert.equal(mapWebPathToNative("/admin/deliveries?reviewId=81"), "/admin/deliveries?reviewId=81");
for (const [web, native] of [
  ["/terms", "/legal/terms"],
  ["/refund-policy", "/legal/refund-policy"],
  ["/beauty/booking/5", "/beauty/my-appointments"],
  ["/services/booking/5", "/services/my-bookings"],
  ["/services/bookings/5/pins", "/services/pins?bookingId=5"],
  ["/beauty/center/3/staff", "/beauty/center-staff?businessId=3"],
  ["/services/center/3", "/services/center?businessId=3"],
  ["/restaurant/2/dish/9", "/restaurant/dish/9?restaurantId=2"],
  ["/autoparts/orders/7", "/autoparts/order/7"],
  ["/autoparts/merchant/edit", "/autoparts/center"],
  ["/orders/7/label", "/orders/7"],
  ["/categories/phones", "/search?category=phones"],
]) assert.equal(mapWebPathToNative(web), native);
console.log("nativePath.test.ts OK");

for (const path of ["/music", "/music/upload", "/music/play/1", "https://flexamarket.com/music/earnings"]) {
  assert.equal(mapWebPathToNative(path), "/");
}
