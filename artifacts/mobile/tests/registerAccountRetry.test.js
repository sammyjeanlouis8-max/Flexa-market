/**
 * Register must retry transient failures and match server password/promo rules.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("registerAccount retries transient network/5xx like login", () => {
  const src = read("lib/authApi.ts");
  const registerBlock = src.slice(src.indexOf("export async function registerAccount"));
  assert.match(registerBlock, /maxAttempts\s*=\s*3/);
  assert.match(registerBlock, /isRetryableAuthStatus/);
  assert.match(registerBlock, /sleep\(400 \* attempt\)/);
});

test("RegisterScreen enforces 8-char password and promo format", () => {
  const src = read("screens/auth/RegisterScreen.tsx");
  assert.match(src, /trimmedPassword\.length < 8/);
  assert.match(src, /auth_passwordMin8/);
  assert.match(read("locales/extraEn.ts"), /Password must be at least 8 characters/);
  assert.match(src, /\/\^\[A-Z0-9\]\{4,16\}\$/);
  assert.doesNotMatch(src, /trimmedPassword\.length < 6/);
});
