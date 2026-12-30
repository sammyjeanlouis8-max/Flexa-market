#!/usr/bin/env node
/**
 * Runs static/unit mobile regression tests that must pass before a release build.
 * Uses Node's built-in test runner + --experimental-strip-types (no tsx required in CI).
 */
import { spawnSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobileDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testsDir = path.join(mobileDir, "tests");

const PREFLIGHT_TESTS = [
  "controlDesign.test.js",
  "listingDecisions.test.js",
  "nativeModuleRefinement.test.ts",
  "searchCatalog.test.ts",
  "walletRemovalNative.test.js",
  "permissionsNative.test.js",
  "wholesaleRelease.test.mjs",
  "i18nCoverage.test.js",
  "coreNativeFlowI18n.test.js",
  "supportChatNoVoice.test.js",
  "voiceMessagingNative.test.js",
  "voiceGesture.test.ts",
  "nativePolicy.test.js",
  "criticalNativeDeepLinks.test.js",
  "nativeCartCheckout.test.js",
  "nativeTouchLayout.test.js",
  "marketOfferPricing.test.js",
  "nativeMarketplace.test.js",
  "phase3MigrationInventory.test.js",
  "phase3bWalletAddressesProfileStripe.test.js",
  "phase3cChatNotifications.test.js",
  "phase3aOrdersFavoritesNotifications.test.js",
  "phase3eKycSubscription.test.js",
  "seduireBeautyCategories.test.js",
  "seduireBeautyCategoriesImagesOta.test.js",
  "autopartsPremiumSellerOnboardingOta.test.js",
  "nativePhotoPickerAutoparts.test.js",
  "restaurantCheckoutCart.test.js",
  "restaurantDishDetails.test.js",
  "nativeScreensI18n.test.js",
  "webviewPolicy.test.ts",
  "galleryArrowNav.test.js",
  "androidHomeSafeArea.test.js",
  "musicGlobalPlayerOta.test.js",
  "musicCircularSkip.test.js",
  "androidChatKeyboardProductCards.test.js",
  "musicVinylFloatingOta.test.js",
  "musicAudioInterruptionOta.test.js",
  "socialEngagementNative.test.js",
  "proMaxPdpRedesignOta.test.js",
  "ownerPdpActionsCompactOta.test.js",
  "messageSystemFlexaLogoOta.test.js",
  "wholesaleB2bQuantities.test.js",
  "wholesaleStoreLayout.test.ts",
  "wholesaleNativeBackButton.test.js",
  "storeComplianceGaps.test.js",
  "videoBoostPurchasePreview.test.js",
  "storeReviewRegression.test.js",
  "sellerSubscriptionView.test.ts",
  "restaurantNativeUltraProMax.test.js",
  "chatImageBubbleNoBorderOta.test.js",
  "voiceLinearProgressOta.test.js",
  "homeBoostPremium.test.js",
  "nativeAdminAllCountries.test.js",
  "promoVideoTikTokNative.test.js",
  "restaurantQaIsoHide.test.js",
  "shipmentTrackingNative.test.js",
  "homeProductVideoAutoplay.test.js",
  "uploadChunkSizeParity.test.js",
  "i18nKeysDefined.test.js",
  "screenText.test.js",
  "secureTokenStorage.test.js",
  "crashReporting.test.js",
  "chunkSource.test.js",
  "iosReviewReadiness.test.js",
  "digitalDevisNative.test.js",
  "preflightRequiredFiles.test.mjs",
];

const LIB_SMOKE_TESTS = [
  "lib/nativePath.test.ts",
  "lib/orderAftercare.test.ts",
  "lib/adminRows.test.ts",
  "lib/actionAlert.test.ts",
  "lib/serviceChatDraft.test.ts",
  "lib/listingImages.test.ts",
  "lib/mediaUrl.test.ts",
  "lib/planBoosts.test.ts",
  "lib/flexaCurrency.test.ts",
  "lib/digitalServiceDetailCopy.test.ts",
];

const available = new Set(readdirSync(testsDir));
const missing = [
  ...PREFLIGHT_TESTS.filter((name) => !available.has(name)).map((name) => `tests/${name}`),
  ...LIB_SMOKE_TESTS.filter((rel) => !existsSync(path.join(mobileDir, rel))),
];
if (missing.length) {
  console.error("Required mobile preflight test files missing:", missing.join(", "));
  process.exit(1);
}
const queue = PREFLIGHT_TESTS;

function runNodeTest(file) {
  const isTs = file.endsWith(".ts") || file.endsWith(".tsx");
  const args = isTs
    ? ["--experimental-strip-types", "--test", file]
    : ["--test", file];
  // Files that are plain assert scripts (not node:test) still work under --test in Node 22
  // for many cases; fall back to direct execution if --test fails for non-test scripts.
  let result = spawnSync(process.execPath, args, {
    cwd: mobileDir,
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  if (result.status !== 0 && !isTs) {
    result = spawnSync(process.execPath, [file], {
      cwd: mobileDir,
      encoding: "utf8",
    });
  }
  if (result.status !== 0 && isTs) {
    // Some .ts files are plain scripts (not node:test)
    result = spawnSync(
      process.execPath,
      ["--experimental-strip-types", file],
      { cwd: mobileDir, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } },
    );
  }
  return result;
}

let failed = 0;
for (const name of queue) {
  const file = path.join(testsDir, name);
  const result = runNodeTest(file);
  const out = `${result.stdout || ""}${result.stderr || ""}`.trim();
  if (result.status === 0) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}`);
    if (out) console.error(out.split("\n").slice(-40).join("\n"));
  }
}

let libPassed = 0;
for (const rel of LIB_SMOKE_TESTS) {
  const file = path.join(mobileDir, rel);
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", file],
    { cwd: mobileDir, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } },
  );
  const out = `${result.stdout || ""}${result.stderr || ""}`.trim();
  if (result.status === 0) {
    libPassed += 1;
    console.log(`PASS  ${rel}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${rel}`);
    if (out) console.error(out.split("\n").slice(-30).join("\n"));
  }
}

if (failed > 0) {
  console.error(`\nMobile preflight tests failed: ${failed}`);
  process.exit(1);
}

console.log(`\nMobile preflight tests passed (${queue.length + libPassed} files).`);
