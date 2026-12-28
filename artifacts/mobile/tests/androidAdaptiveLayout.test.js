"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { applyAdaptiveLayout } = require("../plugins/withAndroidAdaptiveLayout");
const app = require("../app.json").expo;

function fixture() {
  return {
    "uses-permission": [{ $: { "android:name": "android.permission.CAMERA" } }],
    application: [{
      activity: [{
        $: {
          "android:name": ".MainActivity",
          "android:screenOrientation": "portrait",
          "android:resizeableActivity": "false",
          "android:maxAspectRatio": "1.8",
          "android:minAspectRatio": "1.2",
          "android:windowSoftInputMode": "adjustResize",
          "android:configChanges": "keyboard|keyboardHidden|orientation|screenSize",
        },
        "intent-filter": [{
          action: [{ $: { "android:name": "android.intent.action.MAIN" } }],
          category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }],
        }],
      }, { $: { "android:name": "ThirdPartyActivity", "android:screenOrientation": "portrait" } }],
    }],
  };
}

test("Android launcher rotates and resizes without changing keyboard, other activities or permissions", () => {
  const manifest = fixture();
  const result = applyAdaptiveLayout(manifest);
  const activity = result.application[0].activity[0].$;
  assert.equal(activity["android:screenOrientation"], "unspecified");
  assert.equal(activity["android:resizeableActivity"], "true");
  assert.equal(activity["android:maxAspectRatio"], undefined);
  assert.equal(activity["android:minAspectRatio"], undefined);
  assert.equal(activity["android:windowSoftInputMode"], "adjustResize");
  assert.equal(activity["android:configChanges"], "keyboard|keyboardHidden|orientation|screenSize|density");
  assert.equal(result.application[0].activity[1].$["android:screenOrientation"], "portrait");
  assert.deepEqual(result["uses-permission"], fixture()["uses-permission"]);
  assert.deepEqual(applyAdaptiveLayout(result), result);
});

test("density joins the size-aware React launcher once without replacing other config flags", () => {
  const m = fixture();
  const [launcher, other] = m.application[0].activity;
  const flags = "keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode";
  launcher.$["android:configChanges"] = flags;
  other.$["android:configChanges"] = "screenSize|orientation";
  applyAdaptiveLayout(m);
  applyAdaptiveLayout(m);
  assert.equal(launcher.$["android:configChanges"], flags + "|density");
  assert.equal(other.$["android:configChanges"], "screenSize|orientation");
});

test("a launcher without React size handling retains its original lifecycle", () => {
  const m = fixture();
  const launcher = m.application[0].activity[0].$;
  delete launcher["android:configChanges"];
  applyAdaptiveLayout(m);
  assert.equal(launcher["android:configChanges"], undefined);
  launcher["android:configChanges"] = "keyboardHidden|orientation";
  applyAdaptiveLayout(m);
  assert.equal(launcher["android:configChanges"], "keyboardHidden|orientation");
});

test("missing launcher is an explicit build error, not a silent ineffective patch", () => {
  assert.throws(() => applyAdaptiveLayout({ application: [{ activity: [] }] }), /launcher activity is missing/);
});

test("adaptive layout and iOS Wholesale rotation preserve portrait elsewhere", () => {
  assert.equal(app.plugins.at(-1), "./plugins/withAndroidAdaptiveLayout.js");
  assert.equal(app.orientation, "default");
  const layout = require("node:fs").readFileSync(require.resolve("../app/_layout.tsx"), "utf8");
  assert.match(layout, /Platform.OS === "ios" \? "portrait"/);
  assert.match(layout, /name="wholesale" options=\{\{ orientation: "default"/);
  assert.equal(app.ios.supportsTablet, false);
});

test("release optimization retains Android SDK settings, Stripe rules and iOS deployment target", () => {
  const plugin = app.plugins.find((entry) => Array.isArray(entry) && entry[0] === "expo-build-properties");
  assert.ok(plugin);
  const android = plugin[1].android;
  assert.equal(android.compileSdkVersion, 36);
  assert.equal(android.targetSdkVersion, 36);
  assert.equal(android.minSdkVersion, 24);
  assert.equal(android.enableMinifyInReleaseBuilds, true);
  assert.equal(android.enableShrinkResourcesInReleaseBuilds, true);
  assert.match(android.extraProguardRules, /com\.stripe\.android\.pushProvisioning/);
  assert.match(android.extraProguardRules, /com\.revenuecat\.purchases/);
  assert.match(android.extraProguardRules, /expo\.modules\.av/);
  assert.match(android.extraProguardRules, /androidx\.media3/);
  assert.match(android.extraProguardRules, /SourceFile,LineNumberTable/);
  assert.deepEqual(plugin[1].ios, { deploymentTarget: "15.1" });
});

test("music native plugin is conditional and media playback permission is not static", () => {
  assert.ok(app.plugins.includes("./plugins/withConditionalMusicNative.js"));
  assert.ok(!app.plugins.includes("./modules/flexa-music-now-playing/app.plugin.js"));
  assert.ok(!app.android.permissions.includes("android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK"));
});