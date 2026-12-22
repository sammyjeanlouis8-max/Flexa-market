import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  inferNotificationRouting,
  stampNotificationPushData,
} from "../lib/notificationPayload";
import { mapLegacyUrlToNative, mapRoutingToNativePath } from "../lib/notificationDestination";

const routeSrc = readFileSync(resolve(__dirname, "../routes/notifications.ts"), "utf8");
const destSrc = readFileSync(resolve(__dirname, "../lib/notificationDestination.ts"), "utf8");
const pushSrc = readFileSync(resolve(__dirname, "../lib/expo-push.ts"), "utf8");

describe("notification payload schema v1", () => {
  it("stamps required routing fields without dropping legacy keys", () => {
    const stamped = stampNotificationPushData(42, {
      url: "https://flexamarket.com/messages/18",
      screen: "messages",
      params: { conversationId: "18" },
    });
    expect(stamped.schemaVersion).toBe(1);
    expect(stamped.recipientUserId).toBe(42);
    expect(stamped.intendedUserId).toBe(42);
    expect(stamped.module).toBe("messages");
    expect(stamped.resourceId).toBe("18");
    expect(stamped.url).toContain("/messages/18");
  });

  it("infers order ids from legacy urls", () => {
    const inferred = inferNotificationRouting({ url: "/orders/77" }, 9);
    expect(inferred.resourceId).toBe("77");
    expect(inferred.module).toBe("orders");
  });
});

describe("notification destination mapping", () => {
  it("maps core product types to exact native screens", () => {
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "message", referenceId: 5 }, 1))).toBe("/chat/5");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "new_order", referenceId: 9 }, 1))).toBe("/orders/9");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "order_confirmed", referenceId: 9 }, 1))).toBe("/orders/9");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "delivery_on_the_way", referenceId: 3 }, 1))).toBe("/delivery-tracking?id=3");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "card_refund", referenceId: 9 }, 1))).toBe("/orders/9");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "comment", listingId: 4, commentId: 12 }, 1))).toBe("/listing/4?commentId=12");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "listing_rejected", listingId: 4 }, 1))).toBe("/sell-edit/4");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "support_reply", referenceId: 6 }, 1))).toBe("/support/6");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "identity_verified" }, 1))).toBe("/kyc");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "subscription_welcome" }, 1))).toBe("/subscription");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "boost_approved", listingId: 8 }, 1))).toBe("/videos/watch?id=8");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "restaurant_order", module: "restaurant", referenceId: 21 }, 1))).toBe("/restaurant/my-orders?id=21");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "new_appointment", module: "beauty", referenceId: 14 }, 1))).toBe("/beauty/my-appointments?id=14");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "new_booking", module: "services", referenceId: 15 }, 1))).toBe("/services/my-bookings?id=15");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "autoparts_paid", referenceId: 16 }, 1))).toBe("/autoparts/order/16");
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "wholesale_order", module: "wholesale", referenceId: 17 }, 1))).toBe("/wholesale/orders/17");
  });

  it("does not default unknown destinations to Home", () => {
    expect(mapLegacyUrlToNative("/")).toBe("/notifications");
    expect(mapLegacyUrlToNative("/music/earnings")).toBeNull();
    expect(mapRoutingToNativePath(inferNotificationRouting({ type: "totally_unknown" }, 1))).toBe("/notifications");
  });
});

describe("notification open security contract", () => {
  it("exposes an authenticated open endpoint that never trusts payload ownership alone", () => {
    expect(routeSrc).toMatch(/router\.post\("\/notifications\/open"/);
    expect(routeSrc).toMatch(/requireAuth/);
    expect(routeSrc).toMatch(/resolveAndOpenNotification/);
    expect(destSrc).toMatch(/eq\(notificationsTable\.userId, user\.id\)/);
    expect(destSrc).toMatch(/wrong_account/);
    expect(destSrc).toMatch(/country_mismatch/);
    expect(destSrc).toMatch(/listingCountryMatchesViewer/);
    expect(destSrc).toMatch(/adminCountryAllowed/);
    expect(pushSrc).toMatch(/stampNotificationPushData/);
  });
});
