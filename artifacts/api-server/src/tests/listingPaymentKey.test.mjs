import test from "node:test";
import assert from "node:assert/strict";
import { listingPaymentKey, resolveListingAttempt } from "../lib/listingPaymentKey.ts";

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

test("legacy retries stay stable until settlement and explicit IDs skip the database", async () => {
  let terminal;
  const key = async () => listingPaymentKey("intent", 7,
    await resolveListingAttempt(undefined, async () => terminal), { listingId: 3, amount: 1200 });
  const initial = await key();
  assert.equal(initial, await key());
  terminal = 42;
  const second = await key();
  assert.notEqual(initial, second);
  assert.equal(await key(), second);
  terminal = 48;
  assert.notEqual(second, await key());
  assert.equal(await resolveListingAttempt("attempt-1", assert.fail), "attempt-1");
});
