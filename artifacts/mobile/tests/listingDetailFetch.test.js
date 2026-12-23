"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const test = require("node:test");

// Exercise the real request and response handling without loading Expo.
const source = readFileSync(require.resolve("../lib/api.ts"), "utf8")
  .replace(/^import .*$/gm, "")
  .replace(/^export /gm, "");
const javascript = stripTypeScriptTypes
  ? stripTypeScriptTypes(source)
  : require("typescript").transpile(source, { target: require("typescript").ScriptTarget.ES2022 });
const makeClient = new Function("fetch", "authBaseUrl", "withNativeStoreHeaders",
  javascript + "\nreturn fetchListing;");
function client(fetch) {
  return makeClient(fetch, () => "https://flexamarket.com/api", headers => headers);
}

test("a transient 404 is retried once with the same identity, signal and market", async () => {
  const calls = [];
  const { signal } = new AbortController();
  const fetchListing = client(async (url, init) => {
    calls.push(url);
    assert.equal(init.headers.Authorization, "Bearer test");
    assert.equal(init.signal, signal);
    return calls.length === 1
      ? new Response(null, { status: 404 })
      : Response.json({ listing: { id: 182, isFavorited: true } });
  });
  const row = await fetchListing(182, { token: "test", country: "Haiti", signal });
  assert.deepEqual(row, { id: 182, isFavorited: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0], "https://flexamarket.com/api/listings/182?country=Haiti");
  assert.ok(calls[1].startsWith(calls[0] + "&_refresh="));
});

for (const [status, body, code, attempts] of [
  [404, { error: "Listing not found" }, "LISTING_NOT_FOUND", 2],
  [404, { error: "Route not found" }, undefined, 2],
  [403, { code: "LISTING_COUNTRY_MISMATCH", listingCountry: "Haiti" }, "LISTING_COUNTRY_MISMATCH", 1],
  [500, { error: "Service not found" }, undefined, 1],
]) {
  test(`preserves ${status} ${body.error || body.code}`, async () => {
    let count = 0;
    const fetchListing = client(async () => {
      count++;
      return Response.json(body, { status });
    });
    await assert.rejects(fetchListing(182, { country: "USA" }), err =>
      err.status === status && err.code === code && err.listingCountry === body.listingCountry);
    assert.equal(count, attempts);
  });
}
