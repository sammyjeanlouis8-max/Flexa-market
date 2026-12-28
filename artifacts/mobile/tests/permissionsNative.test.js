/**
 * Static audit of camera / gallery / mic / location permission strings.
 * Run: node artifacts/mobile/tests/permissionsNative.test.js
 */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
const info = appJson.expo.ios.infoPlist;
const androidPerms = appJson.expo.android.permissions || [];

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

assert(info.NSCameraUsageDescription, "missing NSCameraUsageDescription");
assert(info.NSPhotoLibraryUsageDescription, "missing NSPhotoLibraryUsageDescription");
assert(info.NSPhotoLibraryAddUsageDescription, "missing NSPhotoLibraryAddUsageDescription");
assert(info.NSLocationWhenInUseUsageDescription, "missing NSLocationWhenInUseUsageDescription");
assert(info.NSMicrophoneUsageDescription, "missing NSMicrophoneUsageDescription");
assert(
  /voice/i.test(info.NSMicrophoneUsageDescription),
  "NSMicrophoneUsageDescription should mention voice messages",
);
assert(
  Array.isArray(info.UIBackgroundModes) && info.UIBackgroundModes.includes("audio"),
  "UIBackgroundModes must include audio for music/voice",
);

for (const p of [
  "android.permission.CAMERA",
  "android.permission.RECORD_AUDIO",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
]) {
  assert(androidPerms.includes(p), `Android missing ${p}`);
}

const safeWeb = fs.readFileSync(path.join(root, "components/SafeWebView.tsx"), "utf8");
assert(safeWeb.includes("Audio.requestPermissionsAsync"), "SafeWebView must request iOS mic via expo-av");

const chat = fs.readFileSync(path.join(root, "app/chat/[id].tsx"), "utf8");
const composer = fs.readFileSync(path.join(root, "components/chat/ChatComposer.tsx"), "utf8");
assert(chat.includes("startVoiceRecording"), "chat must wire voice recording");
assert(
  chat.includes("chat-voice-record") || composer.includes("chat-voice-record"),
  "chat missing voice record control",
);
assert(chat.includes("isSupportChat"), "chat must disable voice for support conversations");

const voice = fs.readFileSync(path.join(root, "lib/voiceRecorder.ts"), "utf8");
assert(voice.includes("Audio.requestPermissionsAsync"), "voiceRecorder must request mic permission");

console.log("permissionsNative.test.js OK");
