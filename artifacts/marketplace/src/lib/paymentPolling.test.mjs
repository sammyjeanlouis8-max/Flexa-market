import test from "node:test";
import assert from "node:assert/strict";
import { verificationDelay } from "./paymentPolling.ts";

test("poll pending responses and wait for a paid transaction to appear", () => {
  for (const status of ["pending","processing","unpaid","paid"]) {
    assert.equal(verificationDelay({status},0),2000);
    assert.equal(verificationDelay({status},11),5000);
    assert.equal(verificationDelay({status},12),null);
  }
});

test("stop at terminal states even if Stripe still says unpaid", () => {
  for (const paymentState of ["failed","expired","canceled","paid"]) {
    assert.equal(verificationDelay({status:"unpaid",paymentState,transaction:{id:1}},0),null);
  }
});
