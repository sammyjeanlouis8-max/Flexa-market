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
  assert.match(src, /selectedService\.depositRequired/);
  assert.match(src, /depositType === "percent"/);
});

test("beauty slot times use the salon timezone", () => {
  const src = read("lib/beautyApi.ts");
  assert.match(src, /formatOpts\.hour = "2-digit"/);
  assert.doesNotMatch(src, /timeStyle: opts\?\.timeStyle \?\? "short"/);
});
