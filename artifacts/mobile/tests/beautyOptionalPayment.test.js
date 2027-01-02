"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("beauty booking lets the customer choose pay at location, deposit, or full", () => {
  const src = read("app/beauty/book.tsx");
  assert.match(src, /const offered: PayMode\[\] = \["pay_at_location", "full", "deposit"\]/);
  assert.match(src, /useState<"full" \| "deposit" \| "pay_at_location">\("pay_at_location"\)/);
  assert.doesNotMatch(src, /selectedService\.acceptedPaymentModes/);
  // Configuration now lives in the shared preview calculator, not the screen.
  assert.match(src, /estimateBeautyServicePayment\(selectedService, mode\)/);
  assert.match(src, /estimateBeautyServicePayment\(selectedService, paymentMode\)/);
  assert.match(src, /beautyDepositAvailable\(selectedService\)/);
  const policy = read("lib/beautyPaymentPolicy.ts");
  assert.match(policy, /service\.depositRequired/);
  assert.match(policy, /depositType === "percent"/);
  assert.match(policy, /depositMinor < flexaFeeMinor/);
});

test("beauty slot times use the salon timezone", () => {
  const src = read("lib/beautyApi.ts");
  assert.match(src, /formatOpts\.hour = "2-digit"/);
  assert.doesNotMatch(src, /timeStyle: opts\?\.timeStyle \?\? "short"/);
});
