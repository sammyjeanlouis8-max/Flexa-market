import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("market core pro max api smoke", () => {
  const root = resolve(__dirname, "..");
  const marketStripe = readFileSync(resolve(root, "lib/marketStripe.ts"), "utf8");
  const stripeCheckout = readFileSync(resolve(root, "routes/stripeCheckout.ts"), "utf8");
  const shipping = readFileSync(resolve(root, "routes/shipping.ts"), "utf8");
  const tracking = readFileSync(resolve(root, "routes/trackingCenter.ts"), "utf8");
  const offers = readFileSync(resolve(root, "routes/offers.ts"), "utf8");
  const reviews = readFileSync(resolve(root, "routes/reviews.ts"), "utf8");
  const connect = readFileSync(resolve(root, "routes/stripeConnect.ts"), "utf8");
  const messages = readFileSync(resolve(root, "routes/messages.ts"), "utf8");
  const marketChat = readFileSync(resolve(root, "lib/marketChatCard.ts"), "utf8");

  it("exposes market PI create + webhook settle string", () => {
    expect(marketStripe).toContain('flexaModule: "market"');
    expect(marketStripe).toContain("createMarketPaymentIntent");
    expect(marketStripe).toContain("markMarketOrderPaidFromStripe");
    expect(stripeCheckout).toContain('"/stripe/payment-intent"');
    expect(stripeCheckout).toContain("markMarketOrderPaidFromStripe");
    expect(stripeCheckout).toContain('pi.metadata?.flexaModule === "market"');
  });

  it("keeps carrier tracking + offers + reviews + Connect routes", () => {
    expect(shipping).toContain("/orders/:id/tracking");
    expect(tracking).toContain("registerShipmentForOrder");
    expect(offers).toContain('router.post("/offers"');
    expect(reviews).toContain('router.post("/reviews"');
    expect(reviews).toContain("REVIEW_PURCHASE_REQUIRED");
    expect(reviews).toContain("REVIEW_DUPLICATE");
    expect(reviews).toContain("REVIEW_ORDER_REQUIRED");
    expect(reviews).toContain("orderId");
    expect(reviews).toContain("reviews_order_uidx");
    expect(reviews).toContain("delivered");
    expect(connect).toContain("/stripe/connect/status");
    expect(connect).toContain("/stripe/connect/onboard");
    expect(connect).toContain("/stripe/connect/dashboard");
  });

  it("seeds durable market listing chat cards on create conversation", () => {
    expect(marketChat).toContain("MARKET_CARD_MESSAGE_TYPE");
    expect(marketChat).toContain("serializeMarketCard");
    expect(messages).toContain("ensureMarketCard");
    expect(messages).toContain("MARKET_CARD_MESSAGE_TYPE");
  });
});
