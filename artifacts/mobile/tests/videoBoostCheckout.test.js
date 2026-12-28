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
const record = { boostId: 34, transactionId: "tx-34", productId: "com.flexamarket.mobile.boost.video.7day" };

test("failed activation survives restart without another purchase", async () => {
  const db = storage();
  let charges = 0;
  const buy = async () => ({ ...record, buy: async () => { charges++; return record; } });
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
  const tap = () => checkoutVideoBoost(db, 3, async () => ({ ...record, buy: async () => { attempts++; return "cancelled"; } }), assert.fail);
  await Promise.all([tap(), tap()]);
  assert.equal(attempts, 1);
  assert.equal(await pendingActivation(db, 3), null);
});
test("unreadable local state blocks checkout", async () => {
  await assert.rejects(checkoutVideoBoost({getItem: async () => "bad"}, 4, assert.fail, assert.fail), SyntaxError);
});
test("full storage prevents opening store", async () => {
  const db = storage();
  db.setItem = async () => { throw Error("full"); };
  await assert.rejects(checkoutVideoBoost(db, 6, async () => ({ ...record, buy: assert.fail }), assert.fail), /full/);
});
test("lost receipt after payment and restart cannot trigger a second charge", async () => {
  const db = storage();
  let charges = 0;
  const prepare = async () => ({ ...record, buy: async () => {
    charges++;
    db.setItem = async () => { throw Error("full"); };
    return record;
  } });
  await assert.rejects(checkoutVideoBoost(db, 7, prepare, async () => { throw Error("offline"); }), /offline/);
  const cold = await import("../lib/videoBoostCheckout.ts?cold");
  await assert.rejects(cold.checkoutVideoBoost(db, 7, prepare, assert.fail), /reconciliation/);
  assert.equal(charges, 1);
});
test("both native draft flows declare receipt support and mode changes reset product data", () => {
  const src = require("node:fs").readFileSync(require.resolve("../app/boost-video.tsx"), "utf8");
  assert.equal(src.match(/pricingChannel: "native_video",\s+receiptVersion: 1/g)?.length, 1);
  assert.equal(src.match(/await prepareDraft\(token\)/g)?.length, 2);
  assert.match(src, /photoOnly && !saved.nativePhotoReady/);
  assert.match(src, /adFormat: photoOnly \? "image" : "video"/);
  const reset = src.slice(src.indexOf("if (m.id === mode) return;"), src.indexOf("setMode(m.id)"));
  for (const clear of ['setAdTitle("")', 'setListingId(null)', 'setVideoUri(null)', 'setRemoteVideoUrl(null)'])
    assert.ok(reset.includes(clear));
  assert.ok(src.includes('router.push("/support"'));
});

test("a missing receipt can be checked after restart without a second charge", async () => {
  const db = storage();
  const prepare = async () => ({ ...record, buy: async () => ({transactionId:""}) });
  await assert.rejects(checkoutVideoBoost(db, 91, prepare, assert.fail, async () => null), /reconciliation/);
  const restart = await import("../lib/videoBoostCheckout.ts?check");
  let verified = 0;
  await restart.checkoutVideoBoost(db, 91, assert.fail, async body => {
    assert.deepEqual(body, record);
    verified++;
  }, async (id, start) => {
    assert.equal(id, record.productId);
    assert.ok(start > 0);
    return record.transactionId;
  });
  assert.equal(verified, 1);
  assert.equal(await restart.pendingActivation(db, 91), null);
});

test("only a definitive store refusal clears a failed attempt", async () => {
  const db = storage();
  await assert.rejects(checkoutVideoBoost(db, 92, async () => ({...record, buy: async () => "unavailable"}), assert.fail));
  assert.equal(await pendingActivation(db, 92), null);
  await assert.rejects(checkoutVideoBoost(db, 92, async () => ({...record, buy: async () => { throw Error("offline"); }}), assert.fail));
  await assert.rejects(checkoutVideoBoost(db, 92, assert.fail, assert.fail, async () => null), /reconciliation/);
  assert.equal((await pendingActivation(db, 92)).boostId, record.boostId);
});
