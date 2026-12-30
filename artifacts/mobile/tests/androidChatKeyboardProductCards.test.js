"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Android chat responds to keyboard and viewport changes", () => {
  const chat = read("app/chat/[id].tsx");
  const frame = read("components/chat/ChatKeyboardFrame.tsx");
  assert.match(chat, /<ChatKeyboardFrame/);
  assert.match(frame, /keyboardDidShow/);
  assert.match(frame, /keyboardDidHide/);
  assert.match(frame, /onLayout=\{refresh\}/);
  assert.match(frame, /androidKeyboardLift/);
  assert.match(frame, /resolveAndroidKeyboardHeight/);
  assert.match(frame, /keyboardDidHide/);
  assert.match(frame, /measureInWindow/); // supplement, never replace, the viewport delta
  assert.match(chat, /barStyle="dark-content"/);
  assert.match(chat, /onPressProduct/);
});

test("MessageBubble renders compact product cards outside orange mine chrome", () => {
  const bubble = read("components/chat/MessageBubble.tsx");
  assert.match(bubble, /parseChatProductPreview/);
  assert.match(bubble, /productCard/);
  assert.match(bubble, /chat-product-card-/);
  assert.doesNotMatch(bubble, /parseWholesaleCard\(content\)/);
  // Product cards use white chrome, not bubbleMine background
  assert.match(bubble, /backgroundColor:\s*"#FFFFFF"/);
  // Full-bleed hero image (fixed aspect) — not a stretched side thumb
  assert.match(bubble, /productHero/);
  assert.match(bubble, /aspectRatio:\s*4\s*\/\s*3/);
  assert.match(bubble, /flexDirection:\s*"column"/);
  assert.doesNotMatch(bubble, /productThumb/);
});

test("chatProductCard normalizes wholesale/autoparts/services/digital/beauty/market/restaurant", () => {
  const helper = read("lib/chatProductCard.ts");
  assert.match(helper, /parseWholesaleCard/);
  assert.match(helper, /parseAutopartsCard/);
  assert.match(helper, /parseServicesCard/);
  assert.match(helper, /parseDigitalServicesCard/);
  assert.match(helper, /parseBeautyCard/);
  assert.match(helper, /parseMarketCard/);
  assert.match(helper, /parseRestaurantCard/);
  assert.match(helper, /resolveMediaUrl/);
});

test("digitalServicesChatCard parses gig JSON used in Market chat", () => {
  const src = read("lib/digitalServicesChatCard.ts");
  assert.match(src, /digital_service_card/);
  assert.match(src, /digital_services_card/);
  assert.match(src, /parseDigitalServicesCard/);
});

test("Android IME padding handles overlay, partial and full resize, closing, and rotation", async () => {
  const { chatKeyboardInset } = await import("../lib/chatKeyboardInset.ts");
  const keyboard = { screenY: 500, height: 300 };
  assert.equal(chatKeyboardInset(800, keyboard), 300);
  assert.equal(chatKeyboardInset(620, keyboard), 120);
  assert.equal(chatKeyboardInset(500, keyboard), 0);
  assert.equal(chatKeyboardInset(480, keyboard), 0);
  assert.equal(chatKeyboardInset(800, undefined), 0);
  assert.equal(chatKeyboardInset(380, { screenY: 188, height: 192 }), 192);
  assert.equal(chatKeyboardInset(820, keyboard), 300);
  assert.equal(chatKeyboardInset(800, { screenY: NaN, height: 280 }), 280);
  assert.equal(chatKeyboardInset(800, { screenY: 500, height: 0 }), 0);
});

test("audio bubbles shrink on narrow screens and keep the seek control usable", () => {
  const bubble = read("components/chat/MessageBubble.tsx");
  assert.match(bubble, /wrapAudio: \{ width: 236, maxWidth: "82%"/);
  assert.doesNotMatch(bubble, /bubbleAudio: \{ minWidth/);
  assert.match(bubble, /audioMeta: \{\s*flexDirection: "row"/);
  assert.match(bubble, /progressHit: \{\s*flex: 1/);
});

test("FlexaBot keeps its multiline draft and send control inside the measured keyboard frame", () => {
  const bot = read("app/chatbot.tsx");
  const frame = bot.match(/<ChatKeyboardFrame[\s\S]*?<\/ChatKeyboardFrame>/)?.[0] ?? "";
  assert.match(frame, /top=\{0\} bottom=\{insets\.bottom\}/);
  assert.match(frame, /<FlatList\s+style=\{\{ flex: 1 \}\}/);
  assert.match(frame, /<TextInput\s+testID="flexabot-input"[\s\S]*?value=\{draft\}[\s\S]*?multiline/);
  assert.match(frame, /onPress=\{\(\) => void send\(draft\)\}/);
  assert.match(frame, /Platform\.OS === "android" \? 8 : Math\.max\(insets\.bottom, 10\)/);
  assert.doesNotMatch(bot, /KeyboardAvoidingView/);
});

test("Android measures remaining IME height independently of a shifted window origin", async () => {
  const { remainingImeHeight } = await import("../lib/chatKeyboardInset.ts");
  assert.equal(remainingImeHeight(800, 800, 320), 320);
  assert.equal(remainingImeHeight(800, 540, 320), 60);
  assert.equal(remainingImeHeight(800, 480, 320), 0);
  assert.equal(remainingImeHeight(800, 450, 320), 0);
  assert.equal(remainingImeHeight(0, 360, 200), 0);
  assert.equal(remainingImeHeight(800, 800, 0), 0);
});

test("Android chat pad stays above the keyboard when the window does not shrink", async () => {
  const { androidChatKeyboardPad } = await import("../lib/chatKeyboardInset.ts");
  const overlay = {
    keyboardHeight: 320,
    restingHeight: 800,
    currentHeight: 800,
    frameBottom: 800,
    // adjustResize reports screenY as the visible bottom. When the window
    // does not shrink, that value matches the frame bottom and overlap is 0.
    keyboardScreenY: 800,
    bottomInset: 48,
    screenHeight: 800,
  };
  assert.equal(androidChatKeyboardPad(overlay), 368);
  assert.equal(androidChatKeyboardPad({ ...overlay, keyboardScreenY: 480 }), 368);
  assert.equal(androidChatKeyboardPad({ ...overlay, restingHeight: 0, currentHeight: 800, frameBottom: 0, keyboardScreenY: 0, bottomInset: 0, screenHeight: 0 }), 320);
  assert.equal(androidChatKeyboardPad({
    ...overlay,
    currentHeight: 480,
    frameBottom: 480,
    keyboardScreenY: 480,
  }), 0);
  assert.equal(androidChatKeyboardPad({
    ...overlay,
    currentHeight: 540,
    frameBottom: 540,
    keyboardScreenY: 480,
  }), 60);
  assert.equal(androidChatKeyboardPad({ ...overlay, keyboardHeight: 0 }), 0);
});

test("Android keyboard lift ignores a false frame shrink and recovers a zero height report", async () => {
  const { androidKeyboardLift, resolveAndroidKeyboardHeight } = await import("../lib/chatKeyboardInset.ts");
  assert.equal(resolveAndroidKeyboardHeight({ height: 320, screenY: 480 }, 800), 320);
  assert.equal(resolveAndroidKeyboardHeight({ height: 0, screenY: 470 }, 800), 330);
  assert.equal(resolveAndroidKeyboardHeight({ height: 0, screenY: 0 }, 800), 0);
  assert.equal(androidKeyboardLift({
    keyboardOpen: true,
    keyboardHeight: 320,
    restingWindowHeight: 800,
    currentWindowHeight: 800,
    bottomInset: 48,
  }), 368);
  assert.equal(androidKeyboardLift({
    keyboardOpen: true,
    keyboardHeight: 320,
    restingWindowHeight: 800,
    currentWindowHeight: 480,
    bottomInset: 48,
  }), 0);
  assert.equal(androidKeyboardLift({
    keyboardOpen: false,
    keyboardHeight: 320,
    restingWindowHeight: 800,
    currentWindowHeight: 800,
    bottomInset: 48,
  }), 0);
});

test("partial Android window resize keeps the exact uncovered keyboard height", async () => {
  const { androidKeyboardLift } = await import("../lib/chatKeyboardInset.ts");
  const base = {
    keyboardOpen: true,
    keyboardHeight: 320,
    restingWindowHeight: 800,
    bottomInset: 48,
  };
  assert.equal(androidKeyboardLift({ ...base, currentWindowHeight: 540 }), 60);
  assert.equal(androidKeyboardLift({ ...base, currentWindowHeight: 600 }), 120);
  assert.equal(androidKeyboardLift({ ...base, currentWindowHeight: 480 }), 0);
});

test("measured outer frame corrects a Samsung window resize that still covers the composer", async () => {
  const { androidKeyboardLift } = await import("../lib/chatKeyboardInset.ts");
  const base = { keyboardOpen: true, keyboardHeight: 320, restingWindowHeight: 800, currentWindowHeight: 480, bottomInset: 48, keyboardScreenY: 480 };
  assert.equal(androidKeyboardLift({ ...base, frameBottom: 530 }), 50);
  assert.equal(androidKeyboardLift({ ...base, frameBottom: 480 }), 0);
  assert.equal(androidKeyboardLift({ ...base, frameBottom: 530, keyboardOpen: false }), 0);
});

test("next signed Android build requests IME resize instead of pan", () => {
  const config = JSON.parse(read("app.json")).expo;
  assert.equal(config.android.softwareKeyboardLayoutMode, "resize");
  assert.equal(config.android.package, "com.flexamarket.app");
});
