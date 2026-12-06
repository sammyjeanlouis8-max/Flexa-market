import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Client wiring smoke for Autoparts Pro Max (orders / Livrezon / reviews / admin). */
describe("autoparts pro max client smoke", () => {
  const root = resolve(__dirname, "../../..");
  const marketApi = readFileSync(resolve(__dirname, "./autopartsApi.ts"), "utf8");
  const product = readFileSync(resolve(__dirname, "../pages/autoparts/ProductDetail.tsx"), "utf8");
  const orders = readFileSync(resolve(__dirname, "../pages/autoparts/MyOrders.tsx"), "utf8");
  const orderDetail = readFileSync(resolve(__dirname, "../pages/autoparts/OrderDetail.tsx"), "utf8");
  const requests = readFileSync(resolve(__dirname, "../pages/autoparts/Requests.tsx"), "utf8");
  const verification = readFileSync(resolve(__dirname, "../pages/autoparts/Verification.tsx"), "utf8");
  const admin = readFileSync(resolve(__dirname, "../pages/AdminAutoparts.tsx"), "utf8");
  const shell = readFileSync(
    resolve(__dirname, "../components/autoparts/AutopartsShell.tsx"),
    "utf8",
  );
  const stripePay = readFileSync(
    resolve(__dirname, "../components/autoparts/AutopartsStripePay.tsx"),
    "utf8",
  );
  const mobileApi = readFileSync(resolve(root, "mobile/lib/autopartsApi.ts"), "utf8");
  const mobilePay = readFileSync(resolve(root, "mobile/lib/autopartsStripePay.ts"), "utf8");
  const mobileShell = readFileSync(
    resolve(root, "mobile/components/autoparts/AutopartsShell.tsx"),
    "utf8",
  );
  const mobileProduct = readFileSync(resolve(root, "mobile/app/autoparts/product/[id].tsx"), "utf8");
  const mobileOffers = readFileSync(resolve(root, "mobile/app/autoparts/offers.tsx"), "utf8");
  const mobileGarage = readFileSync(resolve(root, "mobile/app/autoparts/garage.tsx"), "utf8");
  const webGarage = readFileSync(resolve(__dirname, "../pages/autoparts/Garage.tsx"), "utf8");
  const adminList = readFileSync(
    resolve(root, "mobile/components/admin/AdminActionList.tsx"),
    "utf8",
  );
  const apiStripe = readFileSync(resolve(root, "api-server/src/lib/autopartsStripe.ts"), "utf8");
  const webhook = readFileSync(resolve(root, "api-server/src/routes/stripeCheckout.ts"), "utf8");
  const routes = readFileSync(resolve(root, "api-server/src/routes/autoparts.ts"), "utf8");
  const delivery = readFileSync(resolve(root, "api-server/src/routes/delivery.ts"), "utf8");

  it("wires checkout + stripe pay + orders", () => {
    expect(marketApi).toContain("export async function createAutopartsOrder");
    expect(marketApi).toContain("export async function payAutopartsOrder");
    expect(marketApi).toContain("export async function verifyAutopartsOrderPayment");
    expect(product).toContain("createAutopartsOrder");
    expect(product).toContain("autoparts-buy-now");
    expect(orders).toContain("fetchMyAutopartsOrders");
    expect(orderDetail).toContain("AutopartsStripePay");
    expect(stripePay).toContain("/autoparts/orders?paid=1");
    expect(shell).toContain('href: "/autoparts/orders"');
    expect(shell).toContain('href="/autoparts/favorites"');
  });

  it("wires offer accept, favorites, revenue, admin reports/audit", () => {
    expect(requests).toContain("acceptAutopartsOffer");
    expect(requests).toContain("declineAutopartsOffer");
    expect(verification).toContain("StripeConnectPanel");
    expect(admin).toContain('"reports"');
    expect(admin).toContain('"audit"');
    expect(admin).toContain("decideAutopartsReport");
    expect(marketApi).toContain("fetchAutopartsCenterRevenue");
    expect(marketApi).toContain("fetchAutopartsFavorites");
  });

  it("wires native orders/pay/favorites and removes market cart checkout", () => {
    expect(mobileApi).toContain("export async function createAutopartsOrder");
    expect(mobileApi).toContain("export async function fetchAutopartsFavorites");
    expect(mobileApi).toContain("export async function fetchAutopartsCenterRevenue");
    expect(mobilePay).toContain("presentAutopartsPayment");
    expect(mobilePay).toContain("/autoparts/orders/");
    expect(mobileShell).toContain('href: "/autoparts/orders"');
    expect(mobileShell).toContain('"/autoparts/favorites"');
    expect(mobileProduct).toContain("createAutopartsOrder");
    expect(mobileProduct).toContain("presentAutopartsPayment");
    expect(mobileProduct).toContain("autoparts-ship-address");
    expect(mobileProduct).toContain("autoparts_deliveryRuleHint");
    expect(mobileProduct).not.toContain("useCart");
    expect(mobileOffers).toContain("acceptAutopartsOffer");
    expect(adminList).toContain("REPORTS QUEUE");
    const mobileOrder = readFileSync(resolve(root, "mobile/app/autoparts/order/[id].tsx"), "utf8");
    expect(mobileOrder).toContain("autoparts-carrier-input");
    expect(mobileOrder).toContain("autoparts-tracking-input");
    expect(mobileOrder).toContain("readyForLivrezon");
  });

  it("wires server Stripe + Haiti Livrezon + delivery browse filter", () => {
    expect(apiStripe).toContain('flexaModule: "autoparts"');
    expect(apiStripe).toContain("ensureAutopartsLivrezonDelivery");
    expect(apiStripe).toContain("fulfillmentMode === \"livrezon\"");
    expect(webhook).toContain('flexaModule === "autoparts"');
    expect(webhook).toContain("markAutopartsOrderPaidFromStripe");
    expect(routes).toContain('"/autoparts/orders"');
    expect(routes).toContain('"/autoparts/orders/:id/pay"');
    expect(routes).toContain("resolveAutopartsFulfillmentMode");
    expect(delivery).toContain("autopartsOrderId");
    expect(delivery).toContain("isNotNull(deliveriesTable.autopartsOrderId)");
  });

  it("wires VIN decode route + garage decode UX on web and native", () => {
    expect(routes).toContain('"/autoparts/vehicles/vin/:vin"');
    expect(routes).toContain("decodeVin");
    expect(marketApi).toContain("export async function decodeAutopartsVin");
    expect(mobileApi).toContain("export async function decodeAutopartsVin");
    expect(webGarage).toContain("decodeAutopartsVin");
    expect(webGarage).toContain("autoparts-garage-decode-vin");
    expect(mobileGarage).toContain("decodeAutopartsVin");
    expect(mobileGarage).toContain("autoparts-garage-decode-vin");
    expect(mobileProduct).not.toContain("VIN decode awaits the next native build");
  });
});
