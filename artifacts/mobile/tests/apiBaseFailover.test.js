/**
 * API base must strip broken www TLS host and offer DO failover.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("apiBase strips www and lists DO failover", () => {
  const src = read("lib/apiBase.ts");
  assert.match(src, /replace\(\/\^www\\\./);
  assert.match(src, /lionfish-app-feohg\.ondigitalocean\.app/);
  assert.match(src, /export async function fetchApiWithFailover/);
  assert.match(src, /res\.status < 500/);
});

test("authApi login/register use fetchApiWithFailover", () => {
  const src = read("lib/authApi.ts");
  assert.match(src, /fetchApiWithFailover/);
  assert.match(src, /\/auth\/login/);
  assert.match(src, /\/auth\/register/);
  assert.doesNotMatch(src, /fetch\(`\$\{getBaseUrl\(\)\}\/auth\/login/);
});
