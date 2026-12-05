/**
 * Support chat must not expose voice recording controls.
 * Run: node artifacts/mobile/tests/supportChatNoVoice.test.js
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const chat = fs.readFileSync(path.join(root, "app/chat/[id].tsx"), "utf8");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

assert(chat.includes("isSupportChat"), "chat must detect support conversations");
assert(chat.includes("voiceAllowed"), "voice control must wait for meta + non-support");
assert(chat.includes("metaReady"), "mic must stay hidden until conversation meta loads");
assert(chat.includes("!voiceAllowed") || chat.includes("|| !voiceAllowed"), "onToggleRecord must early-return when voice disallowed");
assert(
  /conversationType/.test(chat),
  "support detection must use conversationType",
);

const supportThread = fs.readFileSync(path.join(root, "app/support/[id].tsx"), "utf8");
assert(!/startVoiceRecording|chat-voice-record/.test(supportThread), "support ticket UI must not record voice");

console.log("supportChatNoVoice.test.js OK");
