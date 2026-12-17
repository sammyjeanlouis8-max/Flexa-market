import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function read(rel: string): string {
  return readFileSync(resolve(__dirname, rel), "utf8").replace(/\r\n/g, "\n");
}

describe("Production audit security & correctness hardening", () => {
  it("iOS WebViewController checks location.protocol === 'https:' with trailing colon", () => {
    const swift = read("../../../ios-native/Sources/WebViewController.swift");
    expect(swift).toContain("location.protocol === 'https:'");
    expect(swift).not.toMatch(/location\.protocol === 'https'[^:]/);
  });

  it("driverSelfie avoids empty-string ?? fallback, uses timingSafeEqual, and checks image magic bytes", () => {
    const src = read("../routes/driverSelfie.ts");
    expect(src).toContain("timingSafeEqual");
    expect(src).toContain("detectMimeFromMagic");
    expect(src).toContain(".find(Boolean)");
  });

  it("auth routes rate-limit login-temp/login-phone/recovery and restrict devCode to development/test", () => {
    const idx = read("../routes/index.ts");
    expect(idx).toContain('router.use("/auth/login-temp", authLimiter)');
    expect(idx).toContain('router.use("/auth/login-phone", authLimiter)');
    expect(idx).toContain('router.use("/recovery/start", otpLimiter)');
    expect(idx).toContain("user.tokenInvalidatedAt");

    const auth = read("../routes/auth.ts");
    expect(auth).toContain('nodeEnv === "development" || nodeEnv === "test"');
    expect(auth).not.toContain('const isDev = process.env["NODE_ENV"] !== "production"');
    expect(auth).toMatch(/\/auth\/login-temp[\s\S]*getEmergencyBlock\("logins"\)/);
  });

  it("BNPL checkout computes delivery fees server-side and parameterizes admin settings", () => {
    const bnpl = read("../routes/bnpl.ts");
    expect(bnpl).toContain("calculateDeliveryPrice");
    expect(bnpl).toContain('requiresStripePayout ? "stripe" : "fm_wallet"');
    expect(bnpl).not.toContain("sql.raw(`\n      INSERT INTO bnpl_settings");
    expect(bnpl).not.toContain("res.status(500).json({ error: err.message");
  });

  it("vehicle-images uses parameterized Drizzle queries and validates numeric ids", () => {
    const vi = read("../routes/vehicle-images.ts");
    expect(vi).not.toContain("sql.raw(query.replace");
    expect(vi).toContain("Invalid vehicle image id");
  });

  it("storage proxy blocks traversal segments and protects KYC, evidence, staging, and IDV prefixes", () => {
    const storage = read("../routes/storage.ts");
    expect(storage).toContain("authorizeStorageProxyRead");
    expect(storage).toContain("PRIVATE_DEDICATED_DOC_PREFIXES");
    expect(storage).toContain('"seller-idv/"');
    expect(storage).toContain('"beauty-idv/"');
    expect(storage).toContain('"restaurant-idv/"');
    expect(storage).toContain('"services-idv/"');
    expect(storage).toContain('"driver-docs/"');
    expect(storage).toContain('"uploads/boost-staging/"');
    expect(storage).toContain('key.startsWith("kyc/")');
    expect(storage).toContain('getRole(req.user) !== "superadmin"');
    expect(storage).toContain('key.startsWith("media-evidence/")');

    const sellerDocs = read("../lib/sellerVerificationDocs.ts");
    expect(sellerDocs).not.toMatch(/getPublicUrl\(key\)/);
    expect(sellerDocs).toContain('getRole(req.user) === "superadmin"');

    const driverDocs = read("../lib/driverDocAccess.ts");
    expect(driverDocs).not.toMatch(/getPublicUrl\(key\)/);

    const kyc = read("../routes/kyc.ts");
    expect(kyc).toContain("getSignedStreamUrl");
  });

  it("credit-score, loans, and seller-payouts enforce canonical RBAC, parameterized SQL, and atomic transitions", () => {
    const creditScore = read("../routes/credit-score.ts");
    expect(creditScore).not.toContain("super_admin");
    expect(creditScore).toContain('hasRole(req.user, "admin")');

    const loans = read("../routes/loans.ts");
    expect(loans).toContain('router.get("/admin/loans", requireAdmin');
    expect(loans).toContain('router.patch("/admin/loans/:id", requireAdmin');
    expect(loans).toContain("sql.join(allowedCountries");
    expect(loans).not.toContain("sql.raw(allowedCountries");

    const payouts = read("../routes/seller-payouts.ts");
    expect(payouts).toContain('eq(marketplaceSellerPayoutsTable.status, "pending")');
  });

  it("admin broadcast previews render HTML inside a sandboxed iframe", () => {
    const admin = read("../../../marketplace/src/pages/Admin.tsx");
    const broadcast = read("../../../marketplace/src/pages/AdminBroadcastPage.tsx");
    expect(admin).toContain('sandbox=""');
    expect(admin).toContain("srcDoc={htmlBody}");
    expect(broadcast).toContain('sandbox=""');
    expect(broadcast).toContain("srcDoc={htmlBody}");
  });

  it("restaurant delivery stays strictly merchant-managed without Flexa drivers across API, web, and mobile", () => {
    const rDeliv = read("../lib/restaurantDelivery.ts");
    expect(rDeliv).toContain("export const RESTAURANT_FLEXA_DELIVERY_ENABLED = false;");

    const rRoute = read("../routes/restaurants.ts");
    expect(rRoute).toContain("Pickup orders cannot be marked out for delivery");
    expect(rRoute).toContain("Enable Customer Pickup, Merchant Delivery, or both.");

    const webCheckout = read("../../../marketplace/src/pages/restaurant/Checkout.tsx");
    expect(webCheckout).not.toContain("flexaDriverFee");
    expect(webCheckout).not.toContain("deliveredByFlexa");

    const webSettings = read("../../../marketplace/src/pages/restaurant/OwnerSettings.tsx");
    expect(webSettings).not.toContain("flexaDeliveryGated");
    expect(webSettings).toContain("fulfillmentRequired");

    const webOrders = read("../../../marketplace/src/pages/restaurant/Orders.tsx");
    expect(webOrders).toContain('o.fulfillment === "pickup" && o.status !== "ready_for_pickup"');

    const mobCheckout = read("../../../mobile/app/restaurant/checkout.tsx");
    expect(mobCheckout).toContain('setCartMeta({ fulfillment: "delivery" })');

    const mobSettings = read("../../../mobile/app/restaurant/owner/settings.tsx");
    expect(mobSettings).toContain("flexaDeliveryEnabled: false");
    expect(mobSettings).not.toContain("Flexa Delivery");

    const mobOrders = read("../../../mobile/app/restaurant/owner/orders.tsx");
    expect(mobOrders).toContain('s === "ready_for_pickup" && o.fulfillment === "delivery"');
  });

  it("Sell redirects pending/rejected listings to valid profile/settings routes and hardens AI Guardian, Offers SSE, Driver Selfie, and Push", () => {
    const sell = read("../../../marketplace/src/pages/Sell.tsx");
    expect(sell).not.toContain('setLocation("/profile")');

    const aiGuardian = read("../routes/ai-guardian.ts");
    expect(aiGuardian).not.toContain("WHERE d.action = '");
    expect(aiGuardian).toContain("Invalid decision id");

    const offers = read("../routes/offers.ts");
    expect(offers).toContain("loadAuthUser(payload.userId)");
    expect(offers).toContain("tokenInvalidatedAt");

    const selfie = read("../routes/driverSelfie.ts");
    expect(selfie).toContain('router.post("/driver/selfie-session", requireAuth');
    expect(selfie).toContain('router.get("/driver/selfie-session/:id", requireAuth');

    const push = read("../routes/push.ts");
    expect(push).not.toContain("detail: err?.message");
  });

  it("blocks digital service upfront payments on store native apps in createBookingCore and includes iOS PrivacyInfo.xcprivacy", () => {
    const svc = read("../routes/services.ts");
    expect(svc).toContain("isDigitalServicesPaymentBlockedForUa");
    expect(svc).toContain("storeNativeUserAgent: req.get(\"user-agent\")");

    const privacy = read("../../../ios-native/Sources/PrivacyInfo.xcprivacy");
    expect(privacy).toContain("NSPrivacyAccessedAPICategoryUserDefaults");
    expect(privacy).toContain("CA92.1");
    expect(privacy).toContain("NSPrivacyTracking");
  });

  it("preserves mobile sell idempotency key, cover image control, exclusive video audio, and beauty i18n parity", () => {
    const sell = read("../../../mobile/app/sell.tsx");
    expect(sell).toContain("publishIdempotencyKeyRef");

    const editor = read("../../../mobile/components/seller/ListingEditor.tsx");
    expect(editor).toContain("moveImageEarlier");

    const player = read("../../../marketplace/src/components/media/AdaptiveVideoPlayer.tsx");
    expect(player).toContain("silenceOtherDocumentVideos");

    const overlay = read("../../../marketplace/src/components/BoostVideoOverlay.tsx");
    expect(overlay).toContain("silenceOtherDocumentVideos");

    const en = read("../../../mobile/locales/beautyBarbershopEn.ts");
    const fr = read("../../../mobile/locales/beautyBarbershopFr.ts");
    const ht = read("../../../mobile/locales/beautyBarbershopHt.ts");
    const es = read("../../../mobile/locales/beautyBarbershopEs.ts");
    for (const key of [
      "beauty_coverFirst",
      "beauty_servicePrice",
      "beauty_paymentPolicyNotice",
      "beauty_barberSub_skin-fade",
      "beauty_barberSub_other",
    ]) {
      expect(en).toContain(key);
      expect(fr).toContain(key);
      expect(ht).toContain(key);
      expect(es).toContain(key);
    }
  });

  it("offsets desktop Layout banners past sidebar, localizes push banner and PDP returns, and keeps restaurant CTA inside card", () => {
    const layout = read("../../../marketplace/src/components/Layout.tsx");
    expect(layout).toMatch(/<div className="md:pl-56">[\s\S]*PushNotificationsBanner/);

    const pushBanner = read("../../../marketplace/src/components/PushNotificationsBanner.tsx");
    expect(pushBanner).toContain("useTranslation");
    expect(pushBanner).not.toContain("Aktive notifikasyon");

    const restHome = read("../../../marketplace/src/pages/FlexaRestaurant.tsx");
    expect(restHome).not.toContain("min-h-[220px] max-h-[240px]");

    const pdp = read("../../../marketplace/src/pages/ListingDetail.tsx");
    expect(pdp).toContain("localizedReturnPolicy");

    const appSrc = read("../app.ts");
    expect(appSrc).toContain('res.sendFile("index.html", { root: publicDir })');
  });
});
