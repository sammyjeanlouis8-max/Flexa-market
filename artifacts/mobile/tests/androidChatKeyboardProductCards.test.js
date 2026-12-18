"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Android chat lifts composer by keyboard height (OTA)", () => {
  const chat = read("app/chat/[id].tsx");
  assert.match(chat, /keyboardDidShow/);
  assert.match(chat, /androidKeyboardPad/);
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
