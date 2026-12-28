import test from "node:test";
import assert from "node:assert/strict";
import { auditAutoparts } from "../../../docs/qa/final-prod-e2e-2026-12-12/autoparts-audit.mjs";

async function run(store, status = 201, extra = {}) {
  const calls = [], checks = {};
  await auditAutoparts({
    token: "seller", imageUrl: "https://example.org/qa.jpg", tag: "[QA]",
    record: (_, platform, name, state) => { if (platform === "web") checks[name] = state; },
    api: async (method, path, { token, json }) => {
      assert.equal(token, "seller");
      calls.push(method + " " + path);
      if (method === "GET") return { status: 200, data: { store } };
      if (method === "DELETE") return { ok: true, data: { deletedId: 42 } };
      assert.deepEqual(json.photos, ["https://example.org/qa.jpg"]);
      assert.equal(json.categorySlug, "braking");
      assert.equal(json.quantity, 1);
      return { status, data: { listing: { ...json, id: 42, storeId: 1, status: "draft", ...extra } } };
    },
  });
  return { calls, checks };
}

test("creates and removes only the QA seller's draft", async () => {
  const { calls, checks } = await run({ id: 1 });
  assert.deepEqual(calls, ["GET /autoparts/stores/me", "POST /autoparts/listings/me", "DELETE /autoparts/listings/me/42"]);
  assert.equal(checks.POST_create_product, "PASS");
  assert.equal(checks.DELETE_qa_draft, "PASS");
});
test("missing store blocks the draft before POST", async () => {
  const { calls, checks } = await run(null);
  assert.equal(calls.length, 1);
  assert.equal(checks.POST_create_product, "BLOCKED");
});
test("a missing route or unrelated listing fails without deletion", async () => {
  for (const result of [await run({ id: 1 }, 404), await run({ id: 1 }, 201, { title: "Other" })]) {
    assert.equal(result.calls.length, 2);
    assert.equal(result.checks.POST_create_product, "FAIL");
  }
});
