/**
 * Guards for Flexa Music Now Playing / MediaSession native module prep.
 * Physical Lock Screen / Dynamic Island validation remains BLOCKED until binary.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const eng = fs.readFileSync(path.join(root, "lib/musicPlayer.ts"), "utf8");
const appJson = fs.readFileSync(path.join(root, "app.json"), "utf8");
const pkg = fs.readFileSync(path.join(root, "package.json"), "utf8");
const metro = fs.readFileSync(path.join(root, "metro.config.js"), "utf8");
const tsconfig = fs.readFileSync(path.join(root, "tsconfig.json"), "utf8");
const modIndex = fs.readFileSync(
  path.join(root, "modules/flexa-music-now-playing/src/index.ts"),
  "utf8",
);
const iosSwift = fs.readFileSync(
  path.join(root, "modules/flexa-music-now-playing/ios/FlexaMusicNowPlayingModule.swift"),
  "utf8",
);
const androidKt = fs.readFileSync(
  path.join(root, "modules/flexa-music-now-playing/android/src/main/java/expo/modules/flexamusicnowplaying/FlexaMusicNowPlayingModule.kt"),
  "utf8",
);
const androidSvc = fs.readFileSync(
  path.join(root, "modules/flexa-music-now-playing/android/src/main/java/expo/modules/flexamusicnowplaying/FlexaMusicPlaybackService.kt"),
  "utf8",
);

// Resolved via metro/tsconfig (not file: dep) so expo-doctor does not see
// modules/ + node_modules/ as duplicate native installs.
assert.doesNotMatch(pkg, /"flexa-music-now-playing"\s*:/);
assert.match(metro, /flexa-music-now-playing/);
assert.match(tsconfig, /flexa-music-now-playing/);
assert.match(appJson, /withConditionalMusicNative/);
const gate = fs.readFileSync(path.join(root, "plugins/withConditionalMusicNative.js"), "utf8");
assert.match(gate, /FLEXA_MUSIC_NATIVE/);
assert.match(gate, /flexa-music-now-playing\/app\.plugin\.js/);
assert.match(gate, /FOREGROUND_SERVICE_MEDIA_PLAYBACK/);
assert.doesNotMatch(appJson, /FOREGROUND_SERVICE_MEDIA_PLAYBACK/);
assert.match(appJson, /"audio"/); // UIBackgroundModes

assert.match(modIndex, /updateNowPlaying/);
assert.match(modIndex, /subscribeRemoteCommands/);
assert.match(modIndex, /isNowPlayingNativeAvailable/);
assert.match(modIndex, /resolveEmitter/);
// SDK 52+: native module IS the emitter — wrapping with new EventEmitter drops AVRCP events.
assert.doesNotMatch(modIndex, /new\s+expoModules\.EventEmitter\s*\(\s*native\s*\)/);
assert.match(modIndex, /mod\.addListener|typeof mod\?\.addListener/);
assert.match(modIndex, /parseRemoteEvent/);

assert.match(iosSwift, /MPNowPlayingInfoCenter/);
assert.match(iosSwift, /MPRemoteCommandCenter/);
assert.match(iosSwift, /FlexaMusicLiveActivity\.update/);
assert.match(androidKt, /MediaSessionCompat/);
assert.match(androidKt, /flushPendingToSession|hasPendingUpdate/);
assert.match(androidSvc, /mediaPlayback|MediaStyle|FOREGROUND_SERVICE_MEDIA_PLAYBACK|flexa_music_playback/);
assert.match(androidSvc, /MediaButtonReceiver|ACTION_MEDIA_BUTTON|setMediaButtonReceiver/);
assert.match(androidSvc, /MediaBrowserServiceCompat|BROWSER_ROOT|onGetRoot/);
assert.match(androidSvc, /buildTransportState|ACTION_PLAY_PAUSE|ACTION_SKIP_TO_NEXT/);
assert.match(iosSwift, /beginReceivingRemoteControlEvents/);
assert.match(iosSwift, /nextTrackCommand\.isEnabled = true/);
assert.match(
  fs.readFileSync(path.join(root, "modules/flexa-music-now-playing/app.plugin.js"), "utf8"),
  /MediaBrowserService/,
);
assert.match(
  fs.readFileSync(path.join(root, "modules/flexa-music-now-playing/app.plugin.js"), "utf8"),
  /MediaButtonReceiver/,
);
assert.match(appJson, /NSSupportsLiveActivities/);

assert.match(eng, /flexa-music-now-playing/);
assert.match(eng, /subscribeRemoteCommands/);
assert.match(eng, /updateNowPlaying/);
assert.match(eng, /clearNowPlaying/);
assert.match(eng, /lastNowPlayingTrackId = null/);
assert.match(eng, /syncNowPlaying\(snapshot\(\)\)/);
assert.match(eng, /wireRemoteCommands\(\);/);
assert.match(eng, /playbackIntent = true/);

// Continuous listening: natural end advances with wrap when playback intent is set.
assert.match(eng, /nextInternal\(true,\s*\{\s*wrap:\s*true/);
assert.match(eng, /scheduleInterruptResumeRetries/);

console.log("musicNowPlayingNative.test.js PASS");
