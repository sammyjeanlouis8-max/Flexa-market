import assert from "node:assert/strict";
import { canRequestReturn, cancellationText, missingReturnAddress, payoutText, returnStatusText } from "./orderAftercare.ts";
import { installNetworkStatus, subscribeOffline } from "./networkStatus.ts";

const order = { isBuyer: true, orderStatus: "completed", listingCountry: "United States" };
assert.equal(canRequestReturn(order, null), true);
assert.equal(canRequestReturn({ ...order, returnWindowOpen: false }, null), false);
assert.equal(canRequestReturn({ ...order, isBuyer: false }, null), false);
assert.equal(canRequestReturn({ ...order, orderStatus: "delivered" }, null), false);
assert.equal(canRequestReturn({ ...order, listingCountry: "Haiti" }, null), false);
assert.equal(canRequestReturn(order, { status: "requested" }), false);
assert.equal(canRequestReturn(order, { status: "admin_rejected" }), true);

// An unknown state must never look like a success.
assert.match(payoutText("something_new"), /On hold/);
assert.match(cancellationText("something_new"), /review/);
assert.match(returnStatusText("something_new"), /processed/);
assert.match(payoutText("stripe_balance"), /Not in your bank yet/);

const address = { recipientName: "A", phone: "1", line1: "x", city: "c", state: "s", postalCode: "1", country: "US" };
assert.equal(missingReturnAddress(address), false);
assert.equal(missingReturnAddress({ ...address, postalCode: " " }), true);

let online = false;
const target = { fetch: (async () => { if (!online) throw new TypeError("Network request failed"); return new Response("ok"); }) as typeof fetch };
installNetworkStatus(target);
let offline = false;
subscribeOffline((v) => { offline = v; });
await assert.rejects(target.fetch("https://x"));
assert.equal(offline, false);
await assert.rejects(target.fetch("https://x"));
assert.equal(offline, true);
online = true;
await target.fetch("https://x");
assert.equal(offline, false);
console.log("orderAftercare.test.ts OK");
