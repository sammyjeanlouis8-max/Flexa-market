"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("beauty profile Message passes selected model serviceId into conversation", () => {
  const src = read("app/beauty/[id].tsx");
  assert.match(src, /selectedServiceId/);
  assert.match(src, /resolvedServiceId/);
  assert.match(src, /startBeautyConversation\(\s*\{\s*businessId,\s*serviceId:\s*resolvedServiceId/);
  assert.match(src, /beauty-model-message-/);
  assert.match(src, /beauty-service-message-/);
  assert.match(src, /selectService\(svc\)/);
});

test("chat seeds beauty model card from nav context before first send", () => {
  const src = read("app/chat/[id].tsx");
  assert.match(src, /ensureBeautySelectedModelCard/);
  assert.match(src, /readBeautyNavContext/);
  assert.match(src, /startBeautyConversation/);
  assert.match(src, /beauty_card/);
  assert.match(src, /await ensureBeautySelectedModelCard\(\)/);
});

test("beauty book can message seller with selected model serviceId", () => {
  const src = read("app/beauty/book.tsx");
  assert.match(src, /messageSeller/);
  assert.match(src, /beauty-book-message-model/);
  assert.match(src, /serviceId:\s*selectedService\.id/);
});
