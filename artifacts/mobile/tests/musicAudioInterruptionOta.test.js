"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("musicPlayer exposes soft interruption pause/resume without clearing queue", () => {
  const eng = read("lib/musicPlayer.ts");
  assert.match(eng, /export async function pauseForInterruption/);
  assert.match(eng, /export async function resumeAfterInterruption/);
  assert.match(eng, /export function isMusicResumeEligible/);
  assert.match(eng, /resumeEligible/);
  assert.match(eng, /interruptHeld/);
  assert.match(eng, /clearInterruptResume/);
  // Soft yield must not hard-clear playback intent the way user pause does.
  assert.match(eng, /yieldToExternalAudio[\s\S]*pauseForInterruption/);
  assert.match(eng, /Explicit user\/engine pause — never auto-resume/);
  // Background minimize/lock must not be treated as soft interrupt.
  assert.match(eng, /Minimize \/ lock must keep background playback/);
  assert.match(eng, /maybeResumeAfterInterruption\("appstate-active"\)/);
  // OS interrupt detection via shouldPlay staying true while isPlaying false.
  assert.match(eng, /st\.shouldPlay === true/);
  assert.match(eng, /staysActiveInBackground:\s*true/);
  assert.match(eng, /InterruptionModeIOS\.DoNotMix/);
  assert.match(eng, /InterruptionModeAndroid\.DoNotMix/);
});

test("manual pause / stop cancel auto-resume latch", () => {
  const eng = read("lib/musicPlayer.ts");
  assert.match(eng, /export async function pause\(\)[\s\S]*clearInterruptResume\(\)/);
  assert.match(eng, /export async function stopPlayer\(\)[\s\S]*clearInterruptResume\(\)/);
  assert.match(eng, /interrupted: interruptHeld && playbackIntent/);
  assert.match(
    eng,
    /While interrupted, chrome shows Pause[\s\S]*cancel auto-resume/,
  );
});

test("mini + full player expose interrupted pause affordance", () => {
  const mini = read("components/music/GlobalMiniPlayer.tsx");
  const full = read("app/music/now-playing.tsx");
  assert.match(mini, /state\.isPlaying \|\| state\.interrupted/);
  assert.match(full, /state\.isPlaying \|\| state\.interrupted/);
});

test("resumeAfterInterruption seeks to saved position instead of restarting track", () => {
  const eng = read("lib/musicPlayer.ts");
  assert.match(eng, /setPositionAsync\(resumeAt\)/);
  assert.match(eng, /loadIndex\(index, true, resumeAt\)/);
  assert.doesNotMatch(
    eng,
    /resumeAfterInterruption[\s\S]{0,400}loadIndex\(index \+ 1/,
  );
});

test("voice recorder soft-pauses and resumes Flexa Music around mic focus", () => {
  const voice = read("lib/voiceRecorder.ts");
  assert.match(voice, /pauseForInterruption/);
  assert.match(voice, /resumeAfterInterruption/);
  assert.match(voice, /voice-recording/);
});

test("chat voice playback soft-pauses music and resumes when finished/stopped", () => {
  const chat = read("app/chat/[id].tsx");
  assert.match(chat, /pauseForInterruption as pauseMusicForFocus/);
  assert.match(chat, /resumeAfterInterruption as resumeMusicAfterFocus/);
  assert.match(chat, /chat-voice-playback/);
  assert.match(chat, /releaseChatVoiceFocus/);
  assert.match(chat, /chat-voice-playback-pause/);
  assert.match(chat, /chat-unmount/);
  // Must not hard-pause music before recording (would clear resume latch).
  assert.doesNotMatch(chat, /pause as pauseMusic/);
});

test("voice preview soft-pauses music and resumes on end/pause/delete", () => {
  const preview = read("components/chat/VoicePreviewBar.tsx");
  assert.match(preview, /pauseForInterruption/);
  assert.match(preview, /resumeAfterInterruption/);
  assert.match(preview, /voice-preview-end/);
  assert.match(preview, /voice-preview-pause/);
  assert.match(preview, /voice-preview-delete/);
});

test("promo video surfaces soft-yield and resume on leave", () => {
  const feed = read("app/videos.tsx");
  const watch = read("app/videos/watch.tsx");
  assert.match(feed, /yieldToExternalAudio/);
  assert.match(feed, /resumeAfterInterruption/);
  assert.match(watch, /yieldToExternalAudio/);
  assert.match(watch, /resumeAfterInterruption/);
});

test("OTA scope: interruption handling uses existing expo-av only", () => {
  const pkg = read("package.json");
  assert.match(pkg, /"expo-av"/);
  assert.doesNotMatch(pkg, /react-native-track-player/);
  assert.doesNotMatch(pkg, /"expo-audio"/);
  assert.doesNotMatch(pkg, /react-native-music-control/);
  const eng = read("lib/musicPlayer.ts");
  assert.match(eng, /from "expo-av"/);
});
