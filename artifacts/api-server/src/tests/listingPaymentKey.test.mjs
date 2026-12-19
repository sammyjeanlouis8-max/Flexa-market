import test from "node:test";
import assert from "node:assert/strict";
import { listingPaymentKey } from "../lib/listingPaymentKey.ts";

for (const kind of ["checkout", "intent"]) {
  test(kind + " distinguishes purchases and address changes while preserving retries", () => {
    const key = (attempt, street, buyer = 3) => listingPaymentKey(kind, buyer, attempt, {
      amount: 2500, metadata: { listingId: "2", shippingStreet: street },
    });
    const first = key("first", "Rue A");
    assert.equal(first, key("first", "Rue A"));
    assert.notEqual(first, key("first", "Rue B"));
    assert.notEqual(first, key("second", "Rue A"));
    assert.notEqual(first, key("first", "Rue A", 4));
    assert.notEqual(key(undefined, "Rue A"), key(undefined, "Rue B"));
    assert.ok(!first.includes("Rue A"));
  });
}
