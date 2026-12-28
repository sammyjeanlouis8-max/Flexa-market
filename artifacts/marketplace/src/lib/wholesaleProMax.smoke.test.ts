import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Client wiring smoke for Wholesale Pro Max (Livrezon / carrier / reviews / revenue / admin). */
describe("wholesale pro max client smoke", () => {
  const root = resolve(__dirname, "../../..");
  const marketApi = readFileSync(resolve(__dirname, "./wholesaleApi.ts"), "utf8");
  const map = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleMap.tsx"), "utf8");
  const orders = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleOrders.tsx"), "utf8");
  const earnings = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleSellerEarnings.tsx"), "utf8");
  const reviews = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleSellerReviews.tsx"), "utf8");
  const settings = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleSellerSettings.tsx"), "utf8");
  const adminCats = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleAdminCategories.tsx"), "utf8");
  const adminCountries = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleAdminCountries.tsx"), "utf8");
  const adminSellers = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleAdminSellers.tsx"), "utf8");
  const adminChats = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleAdminChats.tsx"), "utf8");
  const adminReports = readFileSync(resolve(__dirname, "../pages/wholesale/WholesaleAdminReports.tsx"), "utf8");
  const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
  const adminDash = readFileSync(
    resolve(__dirname, "../components/admin/AdminControlCenterDashboard.tsx"),
    "utf8",
  );
  const fulfillment = readFileSync(resolve(root, "api-server/src/lib/wholesaleFulfillment.ts"), "utf8");
  const stripe = readFileSync(resolve(root, "api-server/src/lib/wholesaleStripe.ts"), "utf8");
  const quotes = readFileSync(resolve(root, "api-server/src/routes/wholesaleQuotes.ts"), "utf8");
  const delivery = readFileSync(resolve(root, "api-server/src/routes/delivery.ts"), "utf8");
  const mobileApi = readFileSync(resolve(root, "mobile/lib/wholesaleApi.ts"), "utf8");
  const mobileOrder = readFileSync(resolve(root, "mobile/app/wholesale/orders/[id].tsx"), "utf8");
  const mobileEarnings = readFileSync(resolve(root, "mobile/app/wholesale/seller/earnings.tsx"), "utf8");
  const mobileReviews = readFileSync(resolve(root, "mobile/app/wholesale/seller/reviews.tsx"), "utf8");
  const mobileSettings = readFileSync(resolve(root, "mobile/app/wholesale/seller/settings.tsx"), "utf8");

  it("separates order load failures from loading and provides a retry", () => {
    expect(orders).toContain("!validId || detail.isError ?");
    expect(orders).toContain('t("common.retry"');
    expect(orders).toContain("await detail.refetch()");
    expect(orders).toContain('role="status"');
  });

  it("wires page navigation for all three wholesale admin directories", () => {
    for (const [route, screen] of [["categories", adminCats], ["sellers", adminSellers], ["chats", adminChats]]) {
      expect(screen).toContain("pagination={{");
      expect(marketApi).toContain(`/wholesale/admin/${route}?page=`);
      expect(mobileApi).toContain(`/wholesale/admin/${route}?page=`);
      const native = readFileSync(resolve(root, `mobile/app/wholesale/admin/${route}.tsx`), "utf8");
      expect(native).toContain("useAdminPage(");
      expect(native).toContain("<AdminPager");
    }
  });

  it("wires map GPS, order ship/review, earnings, Connect panel", () => {
    expect(map).toContain("fetchWarehouses");
    expect(map).toContain("latitude");
    expect(map).not.toContain("items={[]}");
    expect(orders).toContain("shipWholesaleOrder");
    expect(orders).toContain("confirmWholesaleOrderDelivered");
    expect(orders).toContain("submitWholesaleOrderReview");
    expect(orders).toContain("wholesale.deliveryRuleHint");
    expect(earnings).toContain("fetchWholesaleSellerEarnings");
    expect(earnings).not.toContain("Revenue tracking unavailable");
    expect(reviews).toContain("fetchWholesaleSellerReviews");
    expect(reviews).toContain("replyWholesaleReview");
    expect(settings).toContain("StripeConnectPanel");
    expect(marketApi).toContain("shipWholesaleOrder");
    expect(marketApi).toContain("fetchWholesaleSellerEarnings");
  });

  it("wires admin live APIs + /admin/wholesale entry", () => {
    expect(adminCats).toContain("fetchWholesaleAdminCategories");
    expect(adminCountries).toContain("fetchWholesaleAdminCountries");
    expect(adminSellers).toContain("fetchWholesaleAdminSellers");
    expect(adminChats).toContain("fetchWholesaleAdminChats");
    expect(adminReports).toContain("fetchWholesaleAdminReports");
    expect(adminCats).not.toMatch(/items=\{\[\]\}/);
    expect(app).toContain('path="/admin/wholesale"');
    expect(adminDash).toContain('href="/admin/wholesale"');
  });

  it("wires Haiti Livrezon server + delivery browse filter", () => {
    expect(fulfillment).toContain("isWholesaleHaitiCountry");
    expect(fulfillment).toContain("ensureWholesaleLivrezonDelivery");
    expect(stripe).toContain("afterWholesalePaymentFulfillment");
    expect(quotes).toContain('"/wholesale/orders/:id/ship"');
    expect(delivery).toContain("wholesaleOrderId");
  });

  it("wires native ship/review/earnings/reviews/Connect", () => {
    expect(mobileApi).toContain("shipWholesaleOrder");
    expect(mobileApi).toContain("fetchWholesaleSellerReviews");
    expect(mobileOrder).toContain("wholesale-carrier-input");
    expect(mobileOrder).toContain("wholesale-tracking-input");
    expect(mobileOrder).toContain("wholesale_deliveryRuleHint");
    expect(mobileEarnings).toContain("fetchSellerEarnings");
    expect(mobileEarnings).not.toContain("Revenue tracking unavailable");
    expect(mobileReviews).toContain("fetchWholesaleSellerReviews");
    expect(mobileSettings).toContain("wholesale-settings-connect");
    expect(mobileSettings).toContain("Stripe Connect");
  });
});
