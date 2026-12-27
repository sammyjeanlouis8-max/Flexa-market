"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = p => fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("devis amount form and brief use keyboard-aware scroll and safe footer", () => {
  const devis = source("app/services/digital/devis.tsx");
  const detail = source("app/services/digital/[id].tsx");
  assert.match(devis, /<ChatKeyboardFrame[\s\S]+keyboardShouldPersistTaps="handled"/);
  assert.match(devis, /<\/ScrollView>\s*<View style=\{styles.actions\}/);
  assert.match(detail, /<ChatKeyboardFrame[\s\S]+keyboardShouldPersistTaps="handled"/);
  assert.match(devis, /ensureFocusedInputVisible/);
  assert.match(detail, /ensureFocusedInputVisible/);
});
test("native devis fetches authoritative balance and presents PaymentSheet with bearer credentials, never a browser", () => {
  const screen = source("app/services/digital/devis-pay.tsx");
  const api = source("lib/digitalDevisPayment.ts");
  const bubble = source("components/chat/MessageBubble.tsx");
  assert.match(screen, /fetchDigitalDevisStatus/);
  assert.match(screen, /quote.amountCents - quote.amountPaidCents/);
  assert.match(screen, /verified.amountPaidCents >= before \+ checkout.amountCents/);
  assert.match(api, /withNativeStoreHeaders/);
  assert.match(api, /initPaymentSheet/);
  assert.match(api, /presentPaymentSheet/);
  assert.match(api, /method: "stripe"/);
  assert.doesNotMatch(screen + api, /Linking.openURL|openBrowserAsync/);
  assert.doesNotMatch(bubble, /Linking\.openURL\(payment.checkoutUrl\)/);
});
