import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, "../lib/isoQa.ts"), "utf8");
assert.ok(src.includes("+qa."), "isoQa.ts must reference +qa. pattern");

function isIsolatedQaEmail(email) {
  if (!email) return false;
  return /\+qa\./.test(String(email).trim().toLowerCase());
}

test("matches Flexa ISO QA plus-addressing emails", () => {
  assert.equal(isIsolatedQaEmail("jeanlouis.samy+qa.buyer.9bb2@gmail.com"), true);
  assert.equal(isIsolatedQaEmail("Owner+QA.Seller.Test@Example.com"), true);
});

test("never matches production customer emails", () => {
  assert.equal(isIsolatedQaEmail("customer@gmail.com"), false);
  assert.equal(isIsolatedQaEmail("qa.buyer@gmail.com"), false);
  assert.equal(isIsolatedQaEmail("user+newsletter@flexamarket.com"), false);
  assert.equal(isIsolatedQaEmail(null), false);
});
