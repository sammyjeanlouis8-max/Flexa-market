const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const screen = read("app/checkout.tsx");

test("checkout uses localized headings and singular and plural cart labels", () => {
  for (const key of ["cart_secureStripe", "market_checkoutHow", "market_checkoutOne", "market_checkoutMany"]) {
    assert.ok(screen.includes('t("' + key + '")'), key);
    for (const lang of ["En", "Fr", "Ht", "Es"]) {
      const locale = read("locales/extra" + lang + ".ts");
      assert.match(locale, new RegExp(key + ': "[^"]+"'), lang + " " + key);
    }
  }
  assert.doesNotMatch(screen, /How checkout works|Secure Stripe payment|pay each with card/);
});
