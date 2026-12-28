"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("MessageBubble uses linear emerald progress (no waveform bars)", () => {
  const src = read("components/chat/MessageBubble.tsx");
  assert.match(src, /progressTrack/);
  assert.match(src, /progressFill/);
  assert.match(src, /progressThumb/);
  assert.match(src, /#065F46|T\.emerald/);
  assert.match(src, /chat-audio-linear/);
  assert.doesNotMatch(src, /barSeg/);
  assert.doesNotMatch(src, /synthWave/);
  assert.doesNotMatch(src, /styles\.wave\b/);
});

test("recording + preview overlays use linear progress", () => {
  const rec = read("components/chat/VoiceRecordingOverlay.tsx");
  const preview = read("components/chat/VoicePreviewBar.tsx");
  assert.match(rec, /chat-voice-record-progress/);
  assert.match(rec, /progressTrack/);
  assert.doesNotMatch(rec, /barSeg/);
  assert.match(preview, /chat-voice-preview-progress/);
  assert.doesNotMatch(preview, /barSeg/);
});

test("hold-to-record composer keeps slide-to-cancel chrome", () => {
  const composer = read("components/chat/ChatComposer.tsx");
  assert.match(composer, /VoiceRecordingOverlay/);
  assert.match(composer, /holdRecording/);
  assert.match(composer, /chat_slideToCancel/);
  assert.match(composer, /resolveVoiceDrag/);
  assert.match(composer, /PanResponder/);
});

test("native playback resets on finish and supports pause/resume", () => {
  const chat = read("app/chat/[id].tsx");
  assert.match(chat, /didJustFinish[\s\S]{0,160}setPlaybackProgress\(0\)/);
  assert.match(chat, /pb\.finished/);
  assert.match(chat, /activeAudioId/);
  assert.match(chat, /pauseAsync/);
});

test("web AudioBubble uses linear progress seek track", () => {
  const web = fs.readFileSync(
    path.join(root, "..", "marketplace", "src", "pages", "messages", "MessageThread.tsx"),
    "utf8",
  );
  assert.match(web, /chat-audio-progress/);
  assert.match(web, /chat-audio-linear/);
  assert.match(web, /#065F46/);
  assert.match(web, /seekFromClientX/);
  assert.match(web, /fillRef/);
  assert.match(web, /chat-voice-record-progress/);
});
