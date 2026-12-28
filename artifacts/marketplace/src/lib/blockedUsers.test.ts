import assert from "node:assert/strict";
import { test } from "node:test";
import { loadBlockedUsers } from "./blockedUsers.ts";

const signal = new AbortController().signal;
const row = { id: 2, name: "Test", avatar: null, blockedAt: null };

test("only a valid empty array means nobody is blocked", async () => {
  const result = await loadBlockedUsers("test", signal, async (url, options) => {
    assert.equal(url, "/api/users/me/blocks");
    assert.equal(options?.cache, "no-store");
    assert.equal(options?.signal, signal);
    assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer test");
    return Response.json({ blocks: [] });
  });
  assert.deepEqual(result, { status: "ready", rows: [] });
});

for (const status of [401, 403, 500]) {
  test(`HTTP ${status} is not an empty list`, async () => {
    const result = await loadBlockedUsers("test", signal, async () => Response.json({ blocks: [] }, { status }));
    assert.deepEqual(result, { status: "error" });
  });
}

test("invalid JSON, missing fields and invalid records surface a failure", async () => {
  for (const response of [new Response("<html>"), Response.json({}), Response.json({ blocks: [null] }),
    Response.json({ blocks: [{ ...row, id: -1 }] })]) {
    assert.deepEqual(await loadBlockedUsers("test", signal, async () => response), { status: "error" });
  }
});

test("a new request after a network failure returns real rows", async () => {
  const failed = await loadBlockedUsers("test", signal, async () => { throw new Error("offline"); });
  assert.deepEqual(failed, { status: "error" });
  const retried = await loadBlockedUsers("test", signal, async () => Response.json({ blocks: [row] }));
  assert.deepEqual(retried, { status: "ready", rows: [row] });
});
