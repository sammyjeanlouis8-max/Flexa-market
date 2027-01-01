"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Message System avatar helper prefers bundled Flexa Market logo", () => {
  const helper = read("lib/messageSystemAvatar.ts");
  assert.match(helper, /FLEXA_MARKET_LOGO/);
  assert.match(helper, /flexa-logo-v2\.png/);
  assert.match(helper, /system_notifications/);
  assert.match(helper, /resolveChatAvatarSource/);
  assert.match(helper, /MESSAGE_SYSTEM_NAME/);
  assert.ok(fs.existsSync(path.join(root, "assets/images/flexa-logo-v2.png")));
});

test("ChatHeader accepts avatarSource for local Message System logo", () => {
  const header = read("components/chat/ChatHeader.tsx");
  assert.match(header, /avatarSource\?:/);
  assert.match(header, /ImageSourcePropType/);
  assert.match(header, /chat-avatar|testID=\{`\$\{testIDPrefix\}-avatar`\}/);
});

test("chat thread + inbox wire Message System logo resolver", () => {
  const chat = read("app/chat/[id].tsx");
  const inbox = read("app/(tabs)/inbox.tsx");
  assert.match(chat, /resolveChatAvatarSource/);
  assert.match(chat, /MESSAGE_SYSTEM_SUBTITLE|Automated messages/);
  assert.match(chat, /isMessageSystemConversation/);
  assert.match(inbox, /resolveChatAvatarSource/);
});

test("native system notifications use server metadata and expose no composer or reply action", () => {
  const chat = read("app/chat/[id].tsx");
  assert.match(chat, /meta\?\.id === convId && meta\.conversationType === "system_notifications"/);
  assert.match(chat, /const canCompose = meta\?\.id === convId && !isSystemThread/);
  assert.match(chat, /\{isSystemThread \? \([\s\S]*?chat-system-read-only[\s\S]*?\) : !canCompose \?/);
  assert.match(chat, /if \(canCompose && !restricted\) buttons\.push\(\{\s*text: tr\("Reply"\)/);
  assert.match(chat, /const voiceAllowed = metaReady && canCompose/);
});
