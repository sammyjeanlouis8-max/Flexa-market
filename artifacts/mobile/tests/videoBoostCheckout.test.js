const test = require("node:test");
const assert = require("node:assert/strict");
const { checkoutVideoBoost, pendingActivation } = require("../lib/videoBoostCheckout.ts");
function storage() {
  const data = new Map();
  return {
    getItem: async key => data.get(key) ?? null,
    setItem: async (key, value) => data.set(key, value),
    removeItem: async key => data.delete(key),
  };
}
const record = { boostId: 34, productId: "com.flexamarket.mobile.boost.video.7day" };

test("failed activation survives restart without another purchase", async () => {
  const db = storage();
  let charges = 0;
  const buy = async () => { charges++; return record; };
  await assert.rejects(checkoutVideoBoost(db, 1, buy, async () => { throw Error("offline"); }), /offline/);
  delete require.cache[require.resolve("../lib/videoBoostCheckout.ts")];
  const restart = require("../lib/videoBoostCheckout.ts");
  assert.equal(await restart.pendingActivation(db, 2), null);
  assert.deepEqual(await restart.pendingActivation(db, 1), record);
  await restart.checkoutVideoBoost(db, 1, buy, async body => assert.deepEqual(body, record));
  assert.equal(charges, 1);
  assert.equal(await restart.pendingActivation(db, 1), null);
});
test("double taps only purchase once and cancellation does not activate", async () => {
  const db = storage();
  let attempts = 0;
  const tap = () => checkoutVideoBoost(db, 3, async () => { attempts++; return null; }, assert.fail);
  await Promise.all([tap(), tap()]);
  assert.equal(attempts, 1);
  assert.equal(await pendingActivation(db, 3), null);
});
test("unreadable local state blocks checkout", async () => {
  await assert.rejects(checkoutVideoBoost({getItem: async () => "bad"}, 4, assert.fail, assert.fail), SyntaxError);
});
