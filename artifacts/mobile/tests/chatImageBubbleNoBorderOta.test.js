"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const bubble = fs.readFileSync(
  path.join(root, "components/chat/MessageBubble.tsx"),
  "utf8",
);

test("image-only chat bubbles have no orange/padded frame (OTA)", () => {
  assert.match(bubble, /bubbleMedia/);
  assert.match(bubble, /bubbleMediaMine/);
  assert.match(bubble, /isMediaOnly/);
  assert.match(bubble, /backgroundColor:\s*"transparent"/);
  assert.match(bubble, /mediaMetaOverlay/);
  assert.match(bubble, /paddingHorizontal:\s*0/);
  // Media path must not keep default bubble padding around the image.
  assert.match(bubble, /isMediaOnly && styles\.bubbleMedia/);
});

test("web media-only bubbles also drop outgoing frame color", () => {
  const web = fs.readFileSync(
    path.join(root, "..", "marketplace", "src", "pages", "messages", "MessageThread.tsx"),
    "utf8",
  );
  assert.match(web, /mediaOnly/);
  assert.match(web, /mediaOnly \? "transparent"/);
  assert.match(web, /chat-image-message/);
});
