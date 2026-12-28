import { test } from "node:test";
import assert from "node:assert/strict";
import { access, paid, catalog, validPrice, marketLimitPayload } from "./webPlans.ts";
process.env.FLEXA_SELLER_SUBSCRIPTIONS = "1";
for (const [id, cents, limit, modules] of [
  ["free", 0, 3, false],
  ["web_basic", 500, 15, false],
  ["web_business", 799, 3, true],
  ["web_professional", 1499, 100, true],
]) {
  test(id, () => {
    const p = access(id, new Date(1000), 999);
    assert.deepEqual([p.cents, p.limit, p.modules], [cents, limit, modules]);
    assert.equal(access(id, new Date(1000), 1000).id, "free");
    assert.equal(access(id, null).id, "free");
    assert.equal(Boolean(paid(id)), cents > 0);
  });
}
test("legacy", () => assert.equal(access("premium", null).id, "legacy"));
test("reject forged plans", () => {
  for (const id of ["__proto__", "vip", "constructor", null, 500])
    assert.equal(paid(id), undefined);
});
test("validate recurring USD price, quantity and ID", () => {
  const price = {
    id: "p",
    currency: "usd",
    unit_amount: 500,
    recurring: { interval: "month", interval_count: 1 },
  };
  const ok = (patch = {}, quantity = 1) =>
    validPrice(catalog[1], { price: { ...price, ...patch }, quantity }, "p");
  assert.ok(ok());
  for (const patch of [
    { id: "x" },
    { unit_amount: 1 },
    { currency: "eur" },
    { recurring: null },
  ])
    assert.ok(!ok(patch));
  assert.ok(!ok({}, 2));
});
test("localized market limit payload", () => {
  const ht = marketLimitPayload(3, "ht");
  assert.equal(ht.code, "MARKET_LIMIT");
  assert.match(ht.message, /limit 3/);
  assert.equal(ht.listingLimit, 3);
});
