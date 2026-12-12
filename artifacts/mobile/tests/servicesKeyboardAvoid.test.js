"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("KeyboardAwareScrollViewCompat pads for keyboard and exports ensureFocusedInputVisible", () => {
  const src = read("components/KeyboardAwareScrollViewCompat.tsx");
  assert.match(src, /export const KeyboardAwareScrollViewCompat/);
  assert.match(src, /export function ensureFocusedInputVisible/);
  assert.match(src, /keyboardDidShow|keyboardWillShow/);
  assert.match(src, /automaticallyAdjustKeyboardInsets/);
  assert.match(src, /scrollTo/);
});

test("services onboarding scrolls focused fields above the keyboard", () => {
  const src = read("app/services/onboarding.tsx");
  assert.match(src, /KeyboardAwareScrollViewCompat/);
  assert.match(src, /ensureFocusedInputVisible/);
  assert.match(src, /services-onboarding-description/);
  assert.match(src, /onFocus=\{\(\) => focusField\(descriptionRef\)\}/);
  assert.match(src, /keyboardVerticalOffset/);
});

test("services center add-service form uses keyboard-aware scroll", () => {
  const src = read("app/services/center-services.tsx");
  assert.match(src, /KeyboardAwareScrollViewCompat/);
  assert.match(src, /ensureFocusedInputVisible/);
  assert.match(src, /services-center-services-scroll/);
  assert.match(src, /onFocus=\{\(\) => focusField\(editDescRef\)\}/);
});

test("digital Créer gig description scrolls above the keyboard", () => {
  const src = read("app/services/digital/sell.tsx");
  assert.match(src, /scroll=\{false\}/);
  assert.match(src, /KeyboardAvoidingView/);
  assert.match(src, /KeyboardAwareScrollViewCompat/);
  assert.match(src, /ensureFocusedInputVisible/);
  assert.match(src, /digital-sell-description/);
  assert.match(src, /onFocus=\{\(\) => focusField\(descriptionRef\)\}/);
  assert.match(src, /keyboardVerticalOffset/);
});
