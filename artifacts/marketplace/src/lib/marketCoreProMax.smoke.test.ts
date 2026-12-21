import {canPurchaseVideoBoost} from "../../../mobile/lib/videoBoostEligibility";
import {VIDEO_BOOST_STORE_PRODUCTS} from "../../../mobile/lib/videoBoostStoreProducts";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Client + API wiring smoke for Flexa Market Core Pro Max 100%. */
describe("market core pro max smoke", () => {
  const root = resolve(__dirname, "../../..");
  const mobileOrdersApi = readFileSync(resolve(root, "mobile/lib/ordersApi.ts"), "utf8");
  const mobileOffersApi = readFileSync(resolve(root, "mobile/lib/offersApi.ts"), "utf8");
  const mobileReviewsApi = readFileSync(resolve(root, "mobile/lib/reviewsApi.ts"), "utf8");
  const mobileOrder = readFileSync(resolve(root, "mobile/app/orders/[id].tsx"), "utf8");
  const mobilePdp = readFileSync(resolve(root, "mobile/components/listing/PremiumListingDetail.tsx"), "utf8");
  const mobileStripePay = readFileSync(resolve(root, "mobile/lib/marketStripePay.ts"), "utf8");
  const mobileStripeCheckout = readFileSync(resolve(root, "mobile/app/stripe-checkout.tsx"), "utf8");
  const mobileCheckout = readFileSync(resolve(root, "mobile/app/checkout.tsx"), "utf8");
  const mobilePayments = readFileSync(resolve(root, "mobile/app/settings/payments.tsx"), "utf8");
  const mobileSearch = readFileSync(resolve(root, "mobile/app/(tabs)/search.tsx"), "utf8");
  const mobileAdmin = readFileSync(resolve(root, "mobile/components/admin/AdminActionList.tsx"), "utf8");
  const mobileConnectApi = readFileSync(resolve(root, "mobile/lib/stripeConnectApi.ts"), "utf8");
  const cart = readFileSync(resolve(__dirname, "../pages/Cart.tsx"), "utf8");
  const checkoutSuccess = readFileSync(resolve(__dirname, "../pages/CheckoutSuccess.tsx"), "utf8");
  const cartStripeQueue = readFileSync(resolve(__dirname, "cartStripeQueue.ts"), "utf8");
  const marketChatCard = readFileSync(resolve(__dirname, "marketChatCard.ts"), "utf8");
  const messageThread = readFileSync(resolve(__dirname, "../pages/messages/MessageThread.tsx"), "utf8");
  const marketMap = readFileSync(resolve(__dirname, "../pages/MarketMap.tsx"), "utf8");
  const appTsx = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
  const mobileMap = readFileSync(resolve(root, "mobile/app/map.tsx"), "utf8");
  const mobileLayout = readFileSync(resolve(root, "mobile/app/_layout.tsx"), "utf8");
  const apiMessages = readFileSync(resolve(root, "api-server/src/routes/messages.ts"), "utf8");
  const apiMarketChat = readFileSync(resolve(root, "api-server/src/lib/marketChatCard.ts"), "utf8");
  const marketStripe = readFileSync(resolve(root, "api-server/src/lib/marketStripe.ts"), "utf8");
  const stripeCheckout = readFileSync(resolve(root, "api-server/src/routes/stripeCheckout.ts"), "utf8");
  const boostVideo = readFileSync(resolve(root, "mobile/app/boost-video.tsx"), "utf8");
  const boost = readFileSync(resolve(root, "mobile/app/boost.tsx"), "utf8");

  it("prohibits external billing and requires a valid native product", () => {
    expect(boostVideo).toContain("canPurchaseVideoBoost(Platform.OS, purchasesAvailability().ok, plan, product)");
    expect(boostVideo).toContain("purchaseVideoBoostProduct(user.id, product)");
    expect(boostVideo).toContain("activateNativeVideoBoost");
    expect(boostVideo).not.toMatch(/openBrowserAsync|stripeCheckout|Linking\.openURL|fakePurchase|mockSuccess/);
    expect(boost).toContain("boost-pay-blocked");
    expect(boost).toContain("boost-manage-in-app");
    expect(boost).not.toMatch(/openBrowserAsync|Linking\.openURL|purchaseStoreProduct/);
  });

  it.each(["web","windows","ios","android"])("enforces store eligibility on %s",platform=>{
    const productId=VIDEO_BOOST_STORE_PRODUCTS["1day"].ios;
    const product={productId,priceString:"$1",storeProduct:{identifier:productId}};
    expect(canPurchaseVideoBoost(platform,true,"1day",product)).toBe(platform==="ios"||platform==="android");
    expect(canPurchaseVideoBoost(platform,false,"1day",product)).toBe(false);
    expect(canPurchaseVideoBoost(platform,true,"1day")).toBe(false);
    expect(canPurchaseVideoBoost(platform,true,"7day",product)).toBe(false);
    expect(canPurchaseVideoBoost(platform,true,"1day",{...product,priceString:" "})).toBe(false);
    expect(canPurchaseVideoBoost(platform,true,"1day",{...product,storeProduct:{identifier:"unknown"}})).toBe(false);
  });

  it("wires native ship carrier + Haiti FM paths", () => {
    expect(mobileOrdersApi).toContain("registerOrderTracking");
    expect(mobileOrdersApi).toContain("fetchCarriers");
    expect(mobileOrdersApi).toContain("trackingNumber");
    expect(mobileOrdersApi).toContain("carrier");
    expect(mobileOrder).toContain("market-carrier-input");
    expect(mobileOrder).toContain("market-tracking-input");
    expect(mobileOrder).toContain("order-ship-haiti");
    expect(mobileOrder).toContain("registerOrderTracking");
    expect(mobileOrder).toContain("market_deliveryRuleHaiti");
  });

  it("wires native createOffer + Make offer UI", () => {
    expect(mobileOffersApi).toContain("export async function createOffer");
    expect(mobilePdp).toContain("createOffer");
    expect(mobilePdp).toContain('testID="pdp-make-offer"');
    expect(mobilePdp).toContain('testID="pdp-offer-submit"');
  });

  it("wires market PaymentIntent + PaymentSheet (not Checkout Session secret)", () => {
    expect(marketStripe).toContain('flexaModule: "market"');
    expect(marketStripe).toContain("markMarketOrderPaidFromStripe");
    expect(marketStripe).toContain("settleListingPaymentIntent");
    expect(stripeCheckout).toContain('"/stripe/payment-intent"');
    expect(stripeCheckout).toContain('flexaModule === "market"');
    expect(mobileStripePay).toContain("presentPaymentSheet");
    expect(mobileStripePay).toContain("paymentIntentClientSecret");
    expect(mobileStripePay).toContain("Checkout Session client_secret cannot be used");
    expect(mobileStripeCheckout).toContain("createMarketPaymentIntent");
    expect(mobileStripeCheckout).toContain("presentMarketPayment");
  });

  it("wires reviews, Connect, global search, sequential cart Stripe", () => {
    expect(mobileReviewsApi).toContain("POST");
    expect(mobileReviewsApi).toContain("/reviews");
    expect(mobileReviewsApi).toContain("orderId");
    expect(mobileOrder).toContain("createReview");
    expect(mobileOrder).toContain("order-leave-review");
    expect(mobileOrder).toContain("orderId: order.orderId");
    expect(mobileConnectApi).toContain("/stripe/connect/status");
    expect(mobileConnectApi).toContain("/stripe/connect/onboard");
    expect(mobileConnectApi).toContain("/stripe/connect/dashboard");
    expect(mobilePayments).toContain("payments-stripe-connect");
    expect(mobilePayments).not.toMatch(/FM Wallet.*re-?enable|enable.*FM Wallet/i);
    expect(mobileSearch).toContain("fetchGlobalSearch");
    expect(mobileSearch).toContain("q.length >= 2");
    expect(mobileCheckout).toContain("checkout-multi-item-hint");
    expect(mobileCheckout).toContain("market_checkoutSequentialNote");
    expect(cart).toContain('data-testid="cart-pay-stripe"');
    expect(cart).toContain("/api/stripe/checkout");
    expect(cart).toContain("handleStripeSequential");
    expect(cart).toContain("saveCartStripeQueue");
    expect(cart).not.toContain('data-testid="cart-pay-wallet"');
    expect(cartStripeQueue).toContain("CART_STRIPE_QUEUE_KEY");
    expect(cartStripeQueue).toContain("advanceCartStripeQueue");
    expect(checkoutSuccess).toContain("advanceCartStripeQueue");
    expect(checkoutSuccess).toContain("stripeResumeNext");
  });

  it("wires market chat product cards + listing map", () => {
    expect(apiMarketChat).toContain("MARKET_CARD_MESSAGE_TYPE");
    expect(apiMarketChat).toContain("serializeMarketCard");
    expect(apiMessages).toContain("ensureMarketCard");
    expect(apiMessages).toContain("MARKET_CARD_MESSAGE_TYPE");
    expect(marketChatCard).toContain("parseMarketCard");
    expect(messageThread).toContain('data-testid="market-product-card"');
    expect(messageThread).toContain("parseMarketCard");
    expect(marketMap).toContain('data-testid="market-map-page"');
    expect(appTsx).toContain('path="/map"');
    expect(mobileMap).toContain('testID="market-map-screen"');
    expect(mobileLayout).toContain('name="map"');
  });

  it("wires admin suspend + boost days and blocks unavailable store purchases", () => {
    expect(mobileAdmin).toContain("/admin/moderation/");
    expect(mobileAdmin).toContain("suspend");
    expect(mobileAdmin).toContain("days: 7");
    const english = readFileSync(resolve(root, "mobile/locales/boostEn.ts"), "utf8");
    expect(readFileSync(resolve(root, "mobile/i18n/nativeScreens.ts"), "utf8")).toContain('boost_payBlockedTitle: "Boost purchase unavailable"');
    expect(english).toContain('videoDraft_noProducts: "Purchase unavailable in app');
    expect(boostVideo).toMatch(/if \(!purchasesAvailability\(\)\.ok\) \{\s*setStoreProducts\(\{\}\);\s*Alert\.alert\(t\("boost_payBlockedTitle"\), t\("videoDraft_noProducts"\)\);\s*return;/);
    expect(boostVideo.indexOf("if (!purchasesAvailability().ok)")).toBeLessThan(boostVideo.indexOf("await checkoutVideoBoost("));
    expect(boostVideo).toContain("purchaseVideoBoostProduct");
    expect(boostVideo).not.toContain("Pay with App Store / Google Play");
    expect(boost).toContain("Boost purchase unavailable in app");
    expect(boost).toMatch(/boost-manage-web|unavailable in the store app/i);
    expect(boost).not.toContain("iapProductId");
  });
});
