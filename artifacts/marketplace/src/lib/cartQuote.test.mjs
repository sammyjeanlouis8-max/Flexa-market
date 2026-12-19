import test from "node:test";
import assert from "node:assert/strict";
import { quoteCart, shippingStreet } from "./cartQuote.ts";
import { cartTotalsByCurrency } from "./flexaCurrency.ts";

const items = [
  { listingId: 11, sellerId: 9, title: "A", price: 1500, currency: "HTG", quantity: 1 },
  { listingId: 12, sellerId: 9, title: "B", price: 20, currency: "USD", quantity: 2 },
  { listingId: 13, sellerId: 8, title: "C", price: 600, currency: "DOP", quantity: 1 },
];

test("separate display currencies, charge USD cents per listing even for one seller", async t => {
  assert.equal(cartTotalsByCurrency(items).length, 3);
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/stripe/checkout/quote");
    const line = JSON.parse(options.body);
    requests.push(line);
    return Response.json({ ...line, paymentCurrency: "USD", convertedSubtotal: line.quantity * 10,
      deliveryFee: 1.23, buyerFees: 0.30 * line.quantity });
  });
  const q = await quoteCart(items, " Jacmel ", "Haiti", "test", t.signal);
  assert.equal(q.total, 4489);
  assert.equal(q.fees, 120);
  assert.deepEqual(q.lines.map(x => x.total), [1153, 2183, 1153]);
  await quoteCart(items.slice(0,1), "Les Cayes", "Haiti", "test", t.signal);
  assert.deepEqual(requests.map(r => r.shippingCity), ["Jacmel","Jacmel","Jacmel","Les Cayes"]);
});

test("failed or malformed quotes never produce a payable total", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({error:"OUT_OF_STOCK"}, {status:409}));
  await assert.rejects(quoteCart(items, "Jacmel", "Haiti", "test", t.signal), /A · OUT_OF_STOCK/);
  fetch.mock.mockImplementation(async () => Response.json({}));
  await assert.rejects(quoteCart(items, "Jacmel", "Haiti", "test", t.signal), /Invalid checkout quote/);
});

test("apartment is preserved without trailing punctuation for an empty unit", () => {
  assert.equal(shippingStreet(" Rue A ", " 4B "), "Rue A, 4B");
  assert.equal(shippingStreet(" Rue A ", ""), "Rue A");
});
