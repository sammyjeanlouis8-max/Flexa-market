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
  const { startedAt, ...saved } = await restart.pendingActivation(db, 1);
  assert.ok(startedAt > 0);
  assert.deepEqual(saved, record);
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

test("a verified duplicate receipt never opens checkout or reactivates a second campaign", async () => {
  const db = storage();
  let purchases = 0, activations = 0;
  const conflict = Object.assign(Error("already used"), {status:409, code:"STORE_PURCHASE_ALREADY_USED", data:{previousBoostId:124,draftCreatedAt:Date.now()}});
  const outcome = await checkoutVideoBoost(db, 125, async () => ({...record, boostId:125, buy: async () => { purchases++; return record; }}), async () => {activations++;throw conflict;});
  assert.equal(outcome.duplicate, true);
  assert.equal(outcome.alreadyAppliedTo,124);
  const restart = await import("../lib/videoBoostCheckout.ts?duplicate");
  const pending = await restart.pendingActivation(db,125);
  assert.equal(pending.alreadyAppliedTo,124);
  const retry = await restart.checkoutVideoBoost(db,125,assert.fail,assert.fail,async()=>record.transactionId);
  assert.equal(retry.duplicate,true);
  assert.equal(purchases,1);
  assert.equal(activations,1);
  const fresh = await restart.checkoutVideoBoost(db,125,assert.fail,async body=> {
    assert.deepEqual(body,{boostId:125,productId:record.productId,transactionId:"new-receipt"});
    return {status:"sandbox"};
  },async()=> "new-receipt");
  assert.equal(fresh.sandbox,true);
  assert.equal(await restart.pendingActivation(db,125),null);
});
test("an undisclosed other-owner receipt conflict never clears or reassigns a pending purchase", async () => {
  const db = storage();
  const conflict = Object.assign(Error("already used"),{status:409,code:"STORE_PURCHASE_ALREADY_USED",data:{}});
  await assert.rejects(checkoutVideoBoost(db,126,async()=>({...record,buy:async()=>record}),async()=>{throw conflict;}),/already used/);
  const pending=await pendingActivation(db,126);
  assert.equal(pending.transactionId,record.transactionId);
  assert.equal(pending.alreadyAppliedTo,undefined);
});

test("My Boost recovery cannot open store or use another campaign's pending record", async () => {
  const db = storage();
  let calls = 0;
  await assert.rejects(checkoutVideoBoost(db, 2027, async () => ({
    ...record, boostId: 125, buy: async () => record,
  }), async () => { throw Error("offline"); }));
  const retry = (boostId) => checkoutVideoBoost(db, 2027, assert.fail, async body => {
    assert.equal(body.boostId, 125);
    calls++;
  }, undefined, boostId);
  assert.equal(await retry(124), null);
  assert.equal(calls, 0);
  await retry(125);
  assert.equal(calls, 1);
  assert.equal(await retry(125), null);
  assert.equal(calls, 1);
});
test("My Boost recovery shows sandbox 124 and draft 125, excludes paid and deduplicates IDs", () => {
  const { selectRecoveryCampaigns } = require("../lib/ownerBoostRecovery.ts");
  const records = [
    { boostId: 125, paymentStatus: "draft" },
    { boostId: 124, paymentStatus: "sandbox", status: "completed" },
    { boostId: 125, paymentStatus: "draft" },
    { boostId: 123, paymentStatus: "paid" },
    { boostId: 122, status: "completed" },
    { boostId: 121, paymentStatus: "pending" },
  ];
  assert.deepEqual(selectRecoveryCampaigns(records).map(row => row.boostId), [125, 124, 121]);
});
test("owner dashboard keeps test and draft cards outside paid totals and does not launch a purchase", () => {
  const source = require("node:fs").readFileSync(require.resolve("../app/my-boosts.tsx"), "utf8");
  assert.match(source, /setRecovery\(selectRecoveryCampaigns\(campaigns\)\)/);
  assert.match(source, /tab === "all" \? recovery\.map/);
  assert.match(source, /sandbox \? t\("boost_testVerified"\)/);
  assert.match(source, /AsyncStorage, user.id, async \(\) => null/);
  assert.doesNotMatch(source, /purchaseVideoBoostProduct/);
  assert.match(source, /const availableBudget = useMemo\(\(\) => \{\s*const list = rows \|\| \[\]/);
});
