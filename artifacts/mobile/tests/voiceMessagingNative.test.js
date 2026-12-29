/**
 * Static + pure-function audits for P0 voice messaging.
 * Run via mobile release:check / run-mobile-tests.mjs
 */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("chat thread wires preview, stop, timeout upload, and retry", () => {
  const chat = read("app/chat/[id].tsx");
  assert.match(chat, /chat-voice-record/);
  assert.match(chat, /startVoiceRecording/);
  assert.match(chat, /uploadChatAudio/);
  assert.match(chat, /VoicePreviewBar/);
  assert.match(chat, /VoiceRecordingOverlay/);
  assert.match(chat, /uploadStatus/);
  assert.match(chat, /retryVoiceMessage/);
  assert.match(chat, /timeoutMs/);
  assert.match(chat, /enqueueVoiceRecording/);
  assert.match(chat, /isSupportChat/);
  assert.match(chat, /pauseMusic|pause as pauseMusic/);
  assert.match(chat, /onMicPressIn/);
  assert.match(chat, /onMicPressOut/);
  assert.match(chat, /createVoiceSession/);
  assert.match(chat, /nextVoiceNote/);
  assert.match(chat, /markVoiceListened/);
  assert.match(chat, /uploadQueueRef/);
  assert.match(chat, /hydrateVoiceDurations/);
  assert.match(chat, /probeVoiceDurationMs/);
});

test("uploadChatAudio normalizes m4a to audio/mp4 and uses timed mediaUpload", () => {
  const api = read("lib/chatApi.ts");
  assert.match(api, /uploadLocalFile/);
  assert.match(api, /audio\/mp4/);
  assert.match(api, /timeoutMs/);
  assert.match(api, /onProgress/);
  assert.doesNotMatch(api, /contentType: opts\.contentType \|\| "audio\/m4a"/);
});

test("voice recorder enables metering and returns waveform", () => {
  const voice = read("lib/voiceRecorder.ts");
  assert.match(voice, /isMeteringEnabled:\s*true/);
  assert.match(voice, /setOnRecordingStatusUpdate/);
  assert.match(voice, /waveform/);
  assert.match(voice, /contentType:\s*"audio\/mp4"/);
  assert.match(voice, /Audio\.requestPermissionsAsync/);
});

test("composer has single gallery shortcut and mic/send swap", () => {
  const composer = read("components/chat/ChatComposer.tsx");
  assert.match(composer, /chat-voice-record/);
  assert.match(composer, /chat-gallery/);
  assert.match(composer, /chat-attach-plus/);
  assert.match(composer, /chat-attach-camera/);
  assert.match(composer, /onPanResponderGrant/);
  assert.match(composer, /onPanResponderRelease/);
  assert.match(composer, /resolveVoiceDrag/);
  assert.match(composer, /onMicPressIn/);
  assert.equal((composer.match(/chat-gallery/g) || []).length, 1);
  assert.doesNotMatch(composer, /chat-attach-gallery|Photo library[\s\S]*sheetRow[\s\S]*image/);
});

test("recording overlay exposes stop, delete, live levels", () => {
  const overlay = read("components/chat/VoiceRecordingOverlay.tsx");
  assert.match(overlay, /chat-voice-stop/);
  assert.match(overlay, /chat-voice-delete/);
  assert.match(overlay, /chat-voice-send/);
  assert.match(overlay, /levels/);
  assert.match(overlay, /Slide to cancel/);
});

test("native voice bubbles match compact web width and persist duration", () => {
  const bubble = read("components/chat/MessageBubble.tsx");
  const cache = read("lib/voiceDurationCache.ts");
  assert.match(bubble, /wrapAudio: \{ width: 236, maxWidth: "82%"/);
  assert.match(bubble, /progressHit: \{\s*flex: 1/);
  assert.doesNotMatch(bubble, /progressHit: \{\s*height: 48/);
  assert.match(cache, /hydrateVoiceDurations/);
  assert.match(cache, /rememberVoiceDuration/);
});

test("voice preview bar exposes play and send", () => {
  const preview = read("components/chat/VoicePreviewBar.tsx");
  assert.match(preview, /chat-voice-preview-play/);
  assert.match(preview, /chat-voice-preview-send/);
  assert.match(preview, /chat-voice-preview-delete/);
});

test("message bubble shows retry on failed upload", () => {
  const bubble = read("components/chat/MessageBubble.tsx");
  assert.match(bubble, /onRetryUpload/);
  assert.match(bubble, /chat-audio-retry/);
  assert.match(bubble, /uploadStatus/);
});
