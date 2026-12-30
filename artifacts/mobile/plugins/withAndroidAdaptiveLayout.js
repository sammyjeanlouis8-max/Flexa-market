"use strict";

const barcodeDelegate = "com.google.mlkit.vision.codescanner.internal.GmsBarcodeScanningDelegateActivity";

/**
 * Apply after Expo's orientation mod. Keep the existing iOS portrait policy,
 * while allowing the Android launcher activity to rotate and use multi-window.
 * Fail loudly if the generated launcher activity cannot be identified.
 */
function applyAdaptiveLayout(manifest) {
  const application = manifest.application?.[0];
  const activity = application?.activity?.find((entry) =>
    entry["intent-filter"]?.some((filter) =>
      filter.action?.some((action) => action.$?.["android:name"] === "android.intent.action.MAIN") &&
      filter.category?.some((category) => category.$?.["android:name"] === "android.intent.category.LAUNCHER"),
    ),
  );
  if (!activity?.$) throw new Error("Android launcher activity is missing; cannot apply adaptive layout");
  activity.$["android:screenOrientation"] = "unspecified";
  activity.$["android:resizeableActivity"] = "true";
  // Changing display scale recreated MainActivity mid-session while the
  // React process stayed alive. Let the existing React Native resize path
  // receive density changes as well, only on a size-aware launcher.
  const handled = (activity.$["android:configChanges"] || "").split("|");
  if (handled.includes("screenSize") && !handled.includes("density")) {
    activity.$["android:configChanges"] = [...handled, "density"].join("|");
  }
  delete activity.$["android:maxAspectRatio"];
  delete activity.$["android:minAspectRatio"];

  // Play Console identifies the portrait-only Google Code Scanner delegate in
  // the merged manifest, not MainActivity. Expo Camera supplies the delegate
  // transitively. Override only its orientation (leave theme, exported,
  // permissions and all other library attributes to the manifest merger).
  manifest.$ ??= {};
  manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
  let scanner = application.activity.find((entry) => entry.$?.["android:name"] === barcodeDelegate);
  if (!scanner) {
    scanner = { $: { "android:name": barcodeDelegate } };
    application.activity.push(scanner);
  }
  scanner.$["android:screenOrientation"] = "unspecified";
  const replace = new Set((scanner.$["tools:replace"] || "").split(",").map((part) => part.trim()).filter(Boolean));
  replace.add("android:screenOrientation");
  scanner.$["tools:replace"] = [...replace].join(",");
  return manifest;
}

function removeDeprecatedSystemBarColors(styles) {
  const appTheme = styles.resources?.style?.find((style) => style.$?.name === "AppTheme");
  if (!appTheme?.item) return styles;
  // Expo splash/prebuild can still emit a window color even without a
  // StatusBar color option. Let edge-to-edge content own the backdrop.
  const deprecated = new Set(["android:statusBarColor", "android:navigationBarColor"]);
  appTheme.item = appTheme.item.filter((item) => !deprecated.has(item.$?.name));
  return styles;
}

module.exports = function withAndroidAdaptiveLayout(config) {
  const { withAndroidManifest, withAndroidStyles } = require("expo/config-plugins");
  config = withAndroidManifest(config, (configured) => {
    applyAdaptiveLayout(configured.modResults.manifest);
    return configured;
  });
  return withAndroidStyles(config, (configured) => {
    removeDeprecatedSystemBarColors(configured.modResults);
    return configured;
  });
};
module.exports.applyAdaptiveLayout = applyAdaptiveLayout;
module.exports.removeDeprecatedSystemBarColors = removeDeprecatedSystemBarColors;
