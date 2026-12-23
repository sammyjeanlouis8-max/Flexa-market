"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("boost-video uses real store products and never simulates a purchase", () => {
  const src = read("app/boost-video.tsx");
  const products = read("lib/videoBoostStoreProducts.ts");
  assert.match(src, /boost_videoTitle/);
  const english = read("locales/boostEn.ts");
  assert.match(src, /t\("videoDraft_promote"\)/);
  assert.match(src, /t\("videoDraft_once"\)/);
  assert.match(english, /videoDraft_promote: "Promote your video and reach more customers/);
  assert.match(english, /videoDraft_once: "One-time purchase/);
  assert.match(src, /loadVideoBoostProducts/);
  assert.match(src, /purchaseVideoBoostProduct/);
  assert.match(src, /activateNativeVideoBoost/);
  assert.match(src, /priceString/);
  assert.match(products, /com\.flexamarket\.mobile\.boost\.video\.1day/);
  assert.match(products, /com\.flexamarket\.mobile\.boost\.video\.7day/);
  assert.equal(/Purchase unavailable in app/.test(src), false);
  assert.equal(/USD · reference pricing/.test(src), false);
  assert.equal(/fakePurchase|mockSuccess|pretendPurchase/i.test(src), false);
  assert.equal(/openBrowserAsync/.test(src), false);
  assert.equal(/Manage on web/.test(src), false);
  assert.equal(/flexamarket\.com\/my-boosts/.test(src), false);
  const start = src.indexOf('step === "purchase" ?');
  const purchaseBlock = src.slice(start, src.indexOf("promoDraftTitle", start));
  assert.match(purchaseBlock, /boost-purchase/);
  assert.equal(/Save draft|promoSaveDraft|Audience targeting|Ad title/.test(purchaseBlock), false);
});

test("boost requires verified store checkout and in-app management", () => {
  assert.match(read("app/boost.tsx"), /BoostVideoScreen productFirst/);
  const src = read("app/boost-video.tsx");
  assert.doesNotMatch(src, /initiateBoostWallet|verify-stripe|Linking\.openURL/);
  assert.match(src, /videoBoostPlanIdForProduct\(product.productId\) !== plan/);
  assert.match(src, /photoOnly && !saved.nativePhotoReady/);
  assert.match(src, /boost-manage-in-app/);
  assert.equal(/Pay with App Store \/ Google Play/.test(src), false);
  assert.equal(/iapProductId/.test(src), false);
  assert.equal(/openBrowserAsync/.test(src), false);
  assert.equal(/Manage boosts on web/.test(src), false);
});

test("boostApi quarantines wallet initiate and activates only after store purchase", () => {
  const src = read("lib/boostApi.ts");
  assert.equal(/iapProductId/.test(src), false);
  assert.match(src, /Quarantined/);
  assert.match(src, /initiateBoostWallet/);
  assert.match(src, /ANDROID_DIGITAL_PURCHASE_UNAVAILABLE/);
  assert.match(src, /activateNativeVideoBoost/);
  assert.match(src, /\/boost\/native-video\/activate/);
});

test("subscription seller plans use store IAP only (no Stripe / web checkout steer)", () => {
  const src = read("app/subscription.tsx");
  assert.match(src, /purchaseNativePlan|RevenueCat|purchasesAvailability/);
  assert.match(src, /Restore Purchases|sub_restore/);
  assert.equal(/subscribe on flexamarket\.com/i.test(src), false);
  assert.equal(/stripe-checkout/i.test(src), false);
  assert.equal(/\/subscription\/wallet-pay/.test(src), false);
  assert.equal(/paymentMethod:\s*"wallet"/.test(src), false);
});

test("commission promo blocks wallet withdraw in store app", () => {
  const src = read("app/commission-promo.tsx");
  assert.match(src, /commission-withdraw-blocked/);
  assert.match(src, /Withdraw unavailable in app/);
  assert.equal(/promo-purchase-commissions\/withdraw/.test(src), false);
});

test("music now-playing has no purchase pay CTA", () => {
  const src = read("app/music/now-playing.tsx");
  assert.equal(/music-purchase-to-play/.test(src), false);
  assert.match(src, /music-stream-unavailable-info|music_purchaseUnavailable/);
  assert.equal(/Buy this track/i.test(src), false);
});

test("native API helpers send store User-Agent markers", () => {
  const ua = read("lib/nativeStoreUa.ts");
  assert.match(ua, /FlexaMarketAndroid/);
  assert.match(ua, /FlexaMarketiOS/);
  const req = read("lib/request.ts");
  assert.match(req, /withNativeStoreHeaders/);
  const boost = read("lib/boostApi.ts");
  assert.match(boost, /withNativeStoreHeaders/);
});

test("PremiumListingDetail exposes Report listing / Report seller / Block user", () => {
  const src = read("components/listing/PremiumListingDetail.tsx");
  assert.match(src, /testID="pdp-report-listing"/);
  assert.match(src, /testID="pdp-report-seller"/);
  assert.match(src, /testID="pdp-block-seller"/);
  assert.match(src, /reportListing/);
  assert.match(src, /blockUser/);
});

test("register EULA confirms 18+ age", () => {
  const src = read("screens/auth/RegisterScreen.tsx");
  const en = read("locales/extraEn.ts");
  assert.match(src, /auth_agreeAge/);
  assert.match(en, /at least 18 years old/);
});

test("fintech loans and credit-score routes redirect to orders", () => {
  for (const rel of ["app/loans.tsx", "app/credit-score.tsx"]) {
    const src = read(rel);
    assert.match(src, /Redirect/);
    assert.match(src, /\/orders/);
  }
});

test("chat thread exposes UGC report and block actions", () => {
  const src = read("app/chat/[id].tsx");
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
  assert.ok(/chat-more/.test(src) || /onMore/.test(src));
});

test("website screen does not open flexamarket.com in browser", () => {
  const src = read("app/website.tsx");
  assert.equal(/openBrowserAsync/.test(src), false);
  assert.equal(/flexamarket\.com/.test(src), false);
});

test("nativePath maps wallet and loans deep links to orders", () => {
  const src = read("lib/nativePath.ts");
  assert.match(src, /"\/wallet": "\/orders"/);
  assert.match(src, /"\/loans": "\/orders"/);
});

test("MonCash Digicel hosts are blocked in webview policy", () => {
  const src = read("security/webviewPolicy.ts");
  assert.match(src, /isMonCashHostUrl/);
  assert.match(src, /if \(isMonCashHostUrl\(url\)\) return "blocked"/);
  assert.equal(/return "moncash"/.test(src), false);
});

test("SafeWebView and legacy App WebView do not allow moncash routes", () => {
  for (const rel of ["components/SafeWebView.tsx", "App.tsx"]) {
    const src = read(rel);
    assert.equal(/route === ['"]moncash['"]/.test(src), false);
    assert.equal(/\|\| route === ['"]moncash['"]/.test(src), false);
  }
});

test("admin wallet/MonCash/FM Card tiles are hidden from store binary", () => {
  const src = read("lib/adminModules.ts");
  assert.match(src, /hideInStoreBinary:\s*true/);
  assert.match(src, /slug: "moncash"/);
  assert.match(src, /slug: "flex-card"/);
  const dash = read("components/admin/CommandCenterDashboard.tsx");
  assert.match(src, /if \(mod\.hideInStoreBinary\) return false/);
  assert.match(dash, /COMMAND_MODULES\.filter.*moduleVisible/);
  const more = read("app/admin/more.tsx");
  assert.match(more, /MORE_MODULES\.filter.*moduleVisible/);
});

test("wholesale / beauty / restaurant / services expose Report and Block", () => {
  const wholesale = read("app/wholesale/products/[id].tsx");
  assert.match(wholesale, /wholesale-report-seller/);
  assert.match(wholesale, /wholesale-block-seller/);
  assert.match(wholesale, /reportContent/);
  assert.match(wholesale, /blockUser/);

  const beauty = read("app/beauty/[id].tsx");
  assert.match(beauty, /beauty-report-business/);
  assert.match(beauty, /beauty-block-owner/);

  const restaurant = read("app/restaurant/[id].tsx");
  assert.match(restaurant, /restaurant-report/);
  assert.match(restaurant, /restaurant-block/);

  const services = read("app/services/[id].tsx");
  assert.match(services, /services-report/);
  assert.match(services, /services-block/);
});

test("digital services keep paid checkout disabled in app", () => {
  const detail = read("app/services/digital/[id].tsx");
  assert.match(detail, /Checkout is disabled/);
  assert.equal(/openBrowserAsync/.test(detail), false);
  assert.equal(/PaymentSheet/.test(detail), false);
});

test("promo videos expose report and block seller", () => {
  const src = read("app/videos.tsx");
  assert.match(src, /reportListing/);
  assert.match(src, /blockUser/);
  assert.match(src, /\["block"/);
});

test("delivery tracking does not claim FM Escrow or wallet UI", () => {
  const src = read("app/delivery-tracking.tsx");
  assert.equal(/FM Escrow System/.test(src), false);
  assert.equal(/wallet-outline/.test(src), false);
  assert.match(src, /Tracked by Flexa Delivery/);
});

test("settings privacy links to delete account and legal policies", () => {
  const src = read("app/settings/privacy.tsx");
  assert.match(src, /\/delete-account/);
  assert.match(src, /\/legal\/privacy/);
  assert.match(src, /\/legal\/terms/);
  assert.match(src, /\/legal\/eula/);
});

test("no ATT tracking SDK in native app config", () => {
  const appJson = read("app.json");
  assert.equal(/NSUserTrackingUsageDescription/.test(appJson), false);
  assert.equal(/AppTrackingTransparency/.test(appJson), false);
});

test("admin wallet/loan/agent modules blocked on deep link in store binary", () => {
  const src = read("app/admin/[module].tsx");
  assert.match(src, /admin-store-blocked-module/);
  assert.match(src, /hideInStoreBinary/);
  assert.match(src, /STORE_BLOCKED_KINDS/);
  const mods = read("lib/adminModules.ts");
  assert.match(mods, /slug: "loans"[\s\S]*?hideInStoreBinary:\s*true/);
  assert.match(mods, /slug: "agent-applications"[\s\S]*?hideInStoreBinary:\s*true/);
});

test("calculator welcome does not promote BNPL or wallet transfers", () => {
  const src = read("app/calculator.tsx");
  assert.match(src, /Wallet transfers and BNPL are not available/);
  assert.equal(/transfers, or BNPL math/.test(src), false);
});

test("not-found redirects moncash/bnpl/loans deep links to orders", () => {
  const src = read("app/+not-found.tsx");
  assert.match(src, /\/moncash/);
  assert.match(src, /\/bnpl/);
  assert.match(src, /\/loans/);
  assert.match(src, /Redirect href="\/orders"/);
});

test("admin rates UI omits MonCash and cashout rows", () => {
  const src = read("components/admin/AdminActionList.tsx");
  assert.equal(/MonCash platform #/.test(src), false);
  assert.equal(/Cashout HTG → USD/.test(src), false);
});

test("seller payout CTAs open Stripe Connect not flexamarket.com settings pages", () => {
  for (const rel of [
    "app/beauty/center-settings.tsx",
    "app/services/center-settings.tsx",
    "app/wholesale/seller/settings.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /createStripeConnectOnboardLink|createStripeConnectDashboardLink/);
    assert.equal(/flexamarket\.com\/(beauty|services|wholesale)\//.test(src), false);
  }
});

test("shop, jobs, and TV expose report actions", () => {
  const shop = read("app/shop/[id].tsx");
  assert.match(shop, /shop-report-seller/);
  assert.match(shop, /shop-block-seller/);
  const jobs = read("app/jobs.tsx");
  assert.match(jobs, /jobs-report-/);
  assert.match(jobs, /jobs-block-/);
  const tv = read("app/tv.tsx");
  assert.match(tv, /tv-report-/);
  assert.match(tv, /reportContent/);
});

test("wholesale paid plans are blocked pending IAP", () => {
  const src = read("app/wholesale/seller/plans.tsx");
  assert.match(src, /Purchase unavailable in app/);
  assert.match(src, /selectable: false/);
  assert.match(src, /wholesale-plan-\$\{p\.id\}/);
  assert.match(src, /id: "growth"/);
});
test("legacy admin-hub-OLD redirects to native admin", () => {
  const src = read("app/admin-hub-OLD.tsx");
  assert.match(src, /Redirect/);
  assert.match(src, /\/admin/);
  assert.equal(/flexamarket\.com\/admin/.test(src), false);
});

test("delivery tracking exposes report driver/seller safety actions", () => {
  const src = read("app/delivery-tracking.tsx");
  assert.match(src, /delivery-report-driver/);
  assert.match(src, /delivery-report-seller/);
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
});

test("autoparts store detail exposes report and block", () => {
  const src = read("app/autoparts/[id].tsx");
  assert.match(src, /autoparts-store-report/);
  assert.match(src, /autoparts-store-block/);
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
});

test("music purchase CTA stays unavailable (no pay steer)", () => {
  const src = read("app/music/now-playing.tsx");
  assert.match(src, /music-stream-unavailable-info/);
  assert.match(src, /music_purchaseUnavailable/);
  assert.equal(/openBrowserAsync/.test(src), false);
});

test("wholesale store page exposes report and block", () => {
  const src = read("app/wholesale/stores/[id].tsx");
  assert.match(src, /wholesale-store-report/);
  assert.match(src, /wholesale-store-block/);
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
});

test("promo video comments expose report action", () => {
  const src = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(src, /promo-comment-report-/);
  assert.match(src, /reportContent/);
});

test("native screen inventory covers all app route files", () => {
  const inv = fs.readFileSync(
    path.join(__dirname, "../../../docs/compliance/NATIVE_SCREEN_INVENTORY.md"),
    "utf8",
  );
  assert.match(inv, /Total screens: \*\*260\*\*/);
  assert.match(inv, /DEVICE\/CONSOLE remain UNVERIFIED/);
});

test("music now-playing can block artist via artist_user_id / engagement", () => {
  const trackType = read("lib/musicApi.ts");
  assert.match(trackType, /artist_user_id\?:/);
  const src = read("app/music/now-playing.tsx");
  assert.match(src, /music-block-artist/);
  assert.match(src, /blockUser/);
  assert.match(src, /artistUserId|artist_user_id/);
});

test("core listing comments expose report and block", () => {
  const src = read("components/listing/CoreCommentsSheet.tsx");
  assert.match(src, /core-comment-menu-/);
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
  assert.match(src, /Block user/);
});

test("promo comments expose report and block", () => {
  const src = read("components/videos/PromoVideoCommentsSheet.tsx");
  assert.match(src, /promo-comment-report-/);
  assert.match(src, /promo-comment-block-/);
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
});

test("wholesale terms do not steer to website wallet settlement", () => {
  const src = read("app/wholesale/terms.tsx");
  assert.match(src, /Wallet, MonCash, and FM Card are not available/);
  assert.doesNotMatch(src, /website only where offered/);
});

test("music comments expose report and block", () => {
  const src = read("app/music/now-playing.tsx");
  assert.match(src, /music-comment-report-/);
  assert.match(src, /music-comment-block-/);
  assert.match(src, /targetType: "music_comment"/);
  assert.match(src, /blockUser\(Number\(c\.user_id\)/);
});

test("beauty business reviews expose report action", () => {
  const src = read("app/beauty/[id].tsx");
  assert.match(src, /beauty-review-report-/);
  assert.match(src, /targetType: "beauty_review"/);
  assert.match(src, /reportContent/);
});

test("AdminActionList refuses store-blocked fintech kinds", () => {
  const src = read("components/admin/AdminActionList.tsx");
  assert.match(src, /admin-action-store-blocked/);
  assert.match(src, /STORE_BLOCKED_KINDS/);
  assert.match(src, /flex-card/);
  assert.match(src, /transactions/);
  assert.match(src, /loans/);
  assert.match(src, /agent-applications/);
});

test("music playlist exposes report and block for non-owners", () => {
  const src = read("app/music/playlist/[id].tsx");
  assert.match(src, /music-playlist-report/);
  assert.match(src, /music-playlist-block/);
  assert.match(src, /reportContent/);
  assert.match(src, /blockUser/);
  assert.match(src, /targetType: "music_playlist"/);
});

test("review notes draft exists for console submit prep", () => {
  const notes = fs.readFileSync(
    path.join(__dirname, "../../../docs/compliance/APP_STORE_REVIEW_NOTES_DRAFT.md"),
    "utf8",
  );
  assert.match(notes, /DRAFT for Sammy/);
  assert.match(notes, /UNVERIFIED/);
  assert.match(notes, /Stripe PaymentSheet/);
});

test("PDP seller reviews expose report and block", () => {
  const src = read("components/listing/PremiumListingDetail.tsx");
  assert.match(src, /pdp-review-report-/);
  assert.match(src, /pdp-review-block-/);
  assert.match(src, /targetType: "seller_review"/);
  assert.match(src, /blockUser/);
});

test("seller center reviews expose report (services + autoparts)", () => {
  const services = read("app/services/center-reviews.tsx");
  assert.match(services, /services-center-review-report-/);
  assert.match(services, /reportContent/);
  const parts = read("app/autoparts/center-reviews.tsx");
  assert.match(parts, /autoparts-center-review-report-/);
  assert.match(parts, /reportContent/);
});

test("community guidelines mention Report and Block", () => {
  const src = read("constants/legalContent.ts");
  assert.match(src, /"community-guidelines"/);
  assert.match(src, /Report and Block/);
  assert.match(src, /heading: "Blocking"/);
});

test("beauty and wholesale seller center reviews expose report", () => {
  const beauty = read("app/beauty/center-reviews.tsx");
  assert.match(beauty, /beauty-center-review-report-/);
  assert.match(beauty, /reportContent/);
  const wholesale = read("app/wholesale/seller/reviews.tsx");
  assert.match(wholesale, /wholesale-seller-review-report-/);
  assert.match(wholesale, /reportContent/);
});

test("delete-account copy avoids wallet balance language", () => {
  const src = read("app/delete-account.tsx");
  assert.match(src, /Promo credits/);
  assert.doesNotMatch(src, /Promo balances/);
});

test("music upload requires rights attestation before submit", () => {
  const src = read("app/music/upload.tsx");
  assert.match(src, /music-upload-rights/);
  assert.match(src, /rightsConfirmed/);
  assert.match(src, /music_rightsRequired|own or have license/);
  // Submit stays blocked until rights + active artist licensing agreement.
  assert.match(
    src,
    /disabled=\{busy \|\| !rightsConfirmed \|\| agreementSigned === false\}/,
  );
  assert.match(src, /ARTIST_AGREEMENT_REQUIRED|music\/licensing-agreement/);
});

test("commission promo withdraw copy avoids wallet balance language", () => {
  const src = read("app/commission-promo.tsx");
  assert.match(src, /commission-withdraw-blocked/);
  assert.match(src, /digital goods \/ payouts policy/);
  assert.doesNotMatch(src, /credit a wallet balance/);
});

test("checklist declares CODE_SIDE_COMPLETE pending console/device", () => {
  const checklist = fs.readFileSync(
    path.join(__dirname, "../../../docs/compliance/NATIVE_STORE_COMPLIANCE_CHECKLIST.md"),
    "utf8",
  );
  assert.match(checklist, /CODE_SIDE_COMPLETE/);
  assert.match(checklist, /Not\*\* store submission ready|Not\*\* claiming 100%|not claiming 100%|Not\*\* 100%/i);
  assert.match(checklist, /UNVERIFIED/);
});

test("referral payout does not open flexamarket.com MonCash/FM Card in Safari", () => {
  const src = read("app/referral.tsx");
  assert.doesNotMatch(src, /WebBrowser\.openBrowserAsync/);
  assert.doesNotMatch(src, /flexamarket\.com\/referral/);
  assert.match(src, /Payout unavailable|payoutWebHint|not available in the App Store/);
});

test("digital services order CTA is blocked without offline settlement", () => {
  const src = read("app/services/digital/[id].tsx");
  assert.match(src, /digital-order-now/);
  assert.match(src, /onOrderBlocked|Ordering unavailable/);
  assert.doesNotMatch(src, /createDigitalOrder\(/);
  assert.match(src, /digital-review-report-/);
});

test("restaurant dish comments expose Report and Block", () => {
  const src = read("app/restaurant/[id].tsx");
  assert.match(src, /restaurant-dish-comment-report-/);
  assert.match(src, /restaurant-dish-comment-block-/);
});

test("auth legal links stay in-app /legal routes", () => {
  const login = read("screens/auth/LoginScreen.tsx");
  const register = read("screens/auth/RegisterScreen.tsx");
  assert.match(login, /\/legal\/\$\{slug\}|\/legal\/\$\{/);
  assert.match(register, /\/legal\/\$\{slug\}|\/legal\/\$\{/);
  assert.match(register, /auth_privacyPolicy/);
  assert.match(login, /auth_privacyPolicy/);
});

test("delete-account links forgot password for re-auth", () => {
  const src = read("app/delete-account.tsx");
  assert.match(src, /delete-account-forgot-password/);
  assert.match(src, /auth\/forgot-password/);
});
