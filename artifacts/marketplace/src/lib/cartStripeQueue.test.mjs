import test from "node:test";
import assert from "node:assert/strict";
import { advanceCartStripeQueue, readCartStripeQueue, saveCartStripeQueue, remainingCartIds } from "./cartStripeQueue.ts";
import { quoteCart } from "./cartQuote.ts";

const items = [{listingId: 10, quantity: 2}, {listingId: 20, quantity: 1}];
const paid = {transaction: {id: 44, listingId: 10}, status: "paid", buyerUserId: 7, quantity: 2};
function start(t) {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: key => store.get(key),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  t.after(() => { delete globalThis.sessionStorage; });
  assert.ok(saveCartStripeQueue({sessionId: "first", buyerId: 7, index: 0, items}));
}

test("only a verified payment matching buyer, session, listing and quantity advances", t => {
  start(t);
  for (const change of [{paymentState:"pending"}, {paymentState:"failed"}, {buyerUserId:8},
      {transaction:null}, {transaction:{id:44,listingId:20}}, {quantity:1}]) {
    advanceCartStripeQueue("first", 7, {...paid,...change}, assert.fail);
  }
  advanceCartStripeQueue("other",7,paid,assert.fail);
  advanceCartStripeQueue("first",8,paid,assert.fail);
  assert.deepEqual(remainingCartIds(7),[10,20]);
  assert.deepEqual(remainingCartIds(8),[]);
});

test("failed continuation and repeated success page preserve only unpaid selections", t => {
  start(t);
  const consumed = [];
  const consume = (...args) => consumed.push(args);
  const next = advanceCartStripeQueue("first",7,paid,consume);
  assert.equal(next.sessionId,null);
  advanceCartStripeQueue("first",7,paid,consume);
  assert.deepEqual(remainingCartIds(7),[20]);
  saveCartStripeQueue({...next,sessionId:"second"});
  advanceCartStripeQueue("first",7,paid,consume);
  assert.equal(readCartStripeQueue().sessionId,"second");
  const last = {...paid,quantity:1,transaction:{id:45,listingId:20}};
  advanceCartStripeQueue("second",7,last,consume);
  advanceCartStripeQueue("second",7,last,consume);
  assert.deepEqual(consumed, [[10,2],[20,1]]);
  assert.equal(readCartStripeQueue(),null);
});

test("expired token triggers login even for a non-JSON 401", async t => {
  t.mock.method(globalThis,"fetch", async()=>new Response("",{status:401}));
  await assert.rejects(quoteCart(items,"Jacmel","Haiti","expired",t.signal), /AUTH_REQUIRED/);
});
