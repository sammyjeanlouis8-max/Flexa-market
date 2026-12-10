import assert from "node:assert/strict";
import {
  allowedCurrenciesForCountry,
  cartTotalsByCurrency,
  defaultCurrencyForCountry,
  formatCompactAmount,
  localCurrencyForCountry,
  validateSellerCurrency,
} from "./flexaCurrency.ts";

assert.equal(defaultCurrencyForCountry("Haiti"), "HTG");
assert.deepEqual(allowedCurrenciesForCountry("Dominican Republic"), ["DOP", "USD"]);
assert.deepEqual(allowedCurrenciesForCountry("USA"), ["USD"]);

assert.match(formatCompactAmount(500, "HTG"), /HTG/);
assert.match(formatCompactAmount(15.99, "USD"), /USD/);

const totals = cartTotalsByCurrency([
  { price: 10, quantity: 1, currency: "USD" },
  { price: 100, quantity: 2, currency: "HTG" },
]);
assert.deepEqual(
  totals.map((t) => t.currency).sort(),
  ["HTG", "USD"],
);

assert.equal(validateSellerCurrency("USD", "France"), "USD");
assert.equal(localCurrencyForCountry("France"), "EUR");
assert.throws(() => validateSellerCurrency("CAD", "France", { fallbackToLocal: false }));

console.log("flexaCurrency.test.ts OK");
