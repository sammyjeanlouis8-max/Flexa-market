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

test("quote PaymentSheet enables platform-specific wallets using the existing merchant and test-key mode", () => {
  const api = source("lib/digitalDevisPayment.ts");
  const config = JSON.parse(source("app.json")).expo;
  const stripePlugin = config.plugins.find(p => Array.isArray(p) && p[0] === "@stripe/stripe-react-native")[1];
  assert.equal(stripePlugin.merchantIdentifier, "merchant.com.flexamarket.mobile");
  assert.equal(stripePlugin.enableGooglePay, true);
  assert.match(api, /merchantIdentifier: "merchant\.com\.flexamarket\.mobile"/);
  assert.match(api, /Platform\.OS === "ios" \? \{ applePay: \{ merchantCountryCode: "US" \}/);
  assert.match(api, /Platform\.OS === "android" \?/);
  assert.match(api, /googlePay: \{ merchantCountryCode: "US", testEnv: checkout\.publishableKey\.startsWith\("pk_test_"\)/);
  assert.match(api, /returnURL: "flexamarket:\/\/stripe-redirect"/);
  assert.match(source("app/+native-intent.tsx"), /handleURLCallback\(path\)/);
});

test("native quote payment uses the correct wallet, cancellation and error handling", async () => {
  const { stripTypeScriptTypes } = require("node:module");
  const vm = require("node:vm");
  const code = stripTypeScriptTypes(source("lib/digitalDevisPayment.ts"))
    .replace(/^import .*;$/gm, "")
    .replace(/^export /gm, "") + "\nmodule.exports = { presentDigitalDevisPayment };";
  for (const [platform, testKey] of [["ios", false], ["android", false], ["android", true]]) {
    const initCalls = [], sheetCalls = [];
    let result = {}, initResult = {};
    const stripe = {
      initStripe: async p => { initCalls.push(p); },
      initPaymentSheet: async p => { sheetCalls.push(p); return initResult; },
      presentPaymentSheet: async () => result,
    };
    const context = { Platform: { OS: platform }, require: () => stripe, module: { exports: {} } };
    vm.runInNewContext(code, context);
    const present = context.module.exports.presentDigitalDevisPayment;
    const checkout = { clientSecret: "pi_test_secret_mock", publishableKey: testKey ? "pk_test_mock" : "pk_live_mock", currency: "USD", amountCents: 2500 };
    assert.equal(await present(checkout), "completed");
    assert.equal(initCalls[0].merchantIdentifier, "merchant.com.flexamarket.mobile");
    assert.equal(sheetCalls[0].paymentIntentClientSecret, checkout.clientSecret);
    assert.equal(sheetCalls[0].applePay?.merchantCountryCode, platform === "ios" ? "US" : undefined);
    assert.equal(sheetCalls[0].googlePay?.testEnv, platform === "android" ? testKey : undefined);
    result = { error: { code: "Canceled" } };
    assert.equal(await present(checkout), "canceled");
    result = { error: { code: "Failed", message: "declined" } };
    await assert.rejects(present(checkout), /declined/);
    initResult = { error: { message: "init failed" } };
    await assert.rejects(present(checkout), /init failed/);
  }
});
test("web quote enables eligible express wallets, keeps card and FM Card, and confirms only on user action", () => {
  const web = source("../marketplace/src/pages/services/digital/DigitalDevisPay.tsx");
  assert.match(web, /<ExpressCheckoutElement/);
  assert.match(web, /applePay: "auto", googlePay: "auto", link: "never"/);
  assert.match(web, /hidden=\{!walletsAvailable\}/);
  assert.match(web, /onConfirm=\{\(\) => void confirm\(\)\}/);
  assert.match(web, /<PaymentElement/);
  assert.match(web, /redirect: "if_required"/);
  assert.match(web, /methods.includes\("fm_card"\)/);
  assert.match(web, /confirm: true, idempotencyKey/);
  assert.match(web, /onBusyChange=\{setStripeBusy\}/);
});
