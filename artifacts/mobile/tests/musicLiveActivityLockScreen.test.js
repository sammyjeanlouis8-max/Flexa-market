/**
 * Guards: Lock Screen Now Playing + Dynamic Island Live Activity wiring.
 * Physical device QA still requires a new iOS/Android native binary.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const appJson = read("app.json");
const iosSwift = read("modules/flexa-music-now-playing/ios/FlexaMusicNowPlayingModule.swift");
const androidKt = read(
  "modules/flexa-music-now-playing/android/src/main/java/expo/modules/flexamusicnowplaying/FlexaMusicNowPlayingModule.kt",
);
const androidSvc = read(
  "modules/flexa-music-now-playing/android/src/main/java/expo/modules/flexamusicnowplaying/FlexaMusicPlaybackService.kt",
);
const eng = read("lib/musicPlayer.ts");
const targetCfg = read("targets/FlexaMusicLiveActivity/expo-target.config.js");
const attrs = read("targets/FlexaMusicLiveActivity/_shared/FlexaMusicAttributes.swift");
const widget = read("targets/FlexaMusicLiveActivity/FlexaMusicLiveActivityWidget.swift");
const pkg = read("package.json");

assert.match(appJson, /NSSupportsLiveActivities/);
assert.match(appJson, /@bacons\/apple-targets/);
assert.match(pkg, /@bacons\/apple-targets/);

assert.match(targetCfg, /type:\s*"widget"/);
assert.match(targetCfg, /ActivityKit/);
assert.match(attrs, /FlexaMusicAttributes/);
assert.match(attrs, /ActivityAttributes/);
assert.match(widget, /DynamicIsland/);
assert.match(widget, /ActivityConfiguration/);
assert.match(widget, /VinylBadge/);

assert.match(iosSwift, /FlexaMusicLiveActivity\.update/);
assert.match(iosSwift, /MPNowPlayingInfoCenter/);
assert.match(iosSwift, /playing \? "pause" : "play"/); // togglePlayPause fixed
assert.match(
  read("targets/FlexaMusicLiveActivity/_shared/FlexaMusicLiveActivityController.swift"),
  /Activity\.request/,
);

assert.match(androidKt, /startForegroundService/);
assert.match(androidKt, /METADATA_KEY_ALBUM_ART/);
assert.match(androidKt, /flushPendingToSession|hasPendingUpdate/);
assert.match(androidSvc, /onArtwork/);
assert.match(androidSvc, /MediaButtonReceiver|setMediaButtonReceiver/);
assert.match(androidSvc, /MediaBrowserServiceCompat|onGetRoot/);
assert.match(iosSwift, /beginReceivingRemoteControlEvents/);

assert.match(eng, /trackId:\s*Number\(track\.id\)/);

console.log("musicLiveActivityLockScreen.test.js PASS");
