/**
 * Registration must not replay a non-idempotent POST; login retry remains intact.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const { stripTypeScriptTypes } = require("node:module");
const authSource = stripTypeScriptTypes(read("lib/authApi.ts"))
  .replace(/^import .*;$/gm, "")
  .replace(/\bexport\s+(?=async function)/g, "");
function loadAuth(fetch) {
  const noFailover = () => { throw new Error("Registration must not use failover"); };
  const storage = { async getItem() { return "qa-device-id"; }, async setItem() {} };
  return new Function("AsyncStorage", "Platform", "fetchApiWithFailover", "getBaseUrl", "fetch",
    authSource + "\nreturn { registerAccount, loginWithEmail };")(storage, { OS: "ios" }, noFailover, () => "https://qa.invalid/api", fetch);
}
const input = { name: "QA user", email: "QA@example.invalid", password: "TestPassword123", country: "Haiti", eulaAccepted: true };

test("registration posts once after a server error or a lost response", async () => {
  for (const reply of [() => new Response("{}", { status: 503 }), () => { throw Error("connection lost"); }]) {
    let calls = 0;
    const auth = loadAuth(async () => { calls++; return reply(); });
    const result = await auth.registerAccount(input);
    assert.equal(result.ok, false);
    assert.equal(calls, 1);
  }
});
test("registration preserves authoritative server cooldown and never retries 429", async () => {
  let calls = 0;
  const auth = loadAuth(async () => {
    calls++;
    return new Response(JSON.stringify({ error: "Too many attempts. Please wait 12 minute(s).", code: "REGISTRATION_RATE_LIMITED", retryAfterSeconds: 720 }), { status: 429 });
  });
  const result = await auth.registerAccount(input);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "REGISTRATION_RATE_LIMITED");
  assert.match(result.error.error, /12 minute/);
  assert.equal(calls, 1);
});
test("successful registration uses the primary configured origin and preserves fields", async () => {
  let calls = 0;
  const auth = loadAuth(async (url, init) => {
    calls++;
    assert.equal(url, "https://qa.invalid/api/auth/register");
    assert.equal(init.method, "POST");
    const data = JSON.parse(init.body);
    assert.equal(data.email, "qa@example.invalid");
    assert.equal(data.eulaAccepted, true);
    return new Response(JSON.stringify({ token: "synthetic", user: { id: 1 } }), { status: 201 });
  });
  assert.equal((await auth.registerAccount(input)).ok, true);
  assert.equal(calls, 1);
});
test("login still retries transient failures and registration screen uses a synchronous submit lock", () => {
  const src = read("lib/authApi.ts");
  const loginBlock = src.slice(src.indexOf("export async function loginWithEmail"), src.indexOf("export async function registerAccount"));
  assert.match(loginBlock, /maxAttempts\s*=\s*3/);
  assert.match(loginBlock, /isRetryableAuthStatus/);
  const screen = read("screens/auth/RegisterScreen.tsx");
  assert.match(screen, /if \(submitting\.current\) return/);
  assert.match(screen, /submitting\.current = true/);
  assert.match(screen, /finally\s*\{\s*submitting\.current = false/);
});

test("RegisterScreen enforces 8-char password but treats promo format as non-blocking guidance", () => {
  const src = read("screens/auth/RegisterScreen.tsx");
  assert.match(src, /trimmedPassword\.length < 8/);
  assert.match(src, /auth_passwordMin8/);
  assert.match(read("locales/extraEn.ts"), /Password must be at least 8 characters/);
  assert.match(src, /\/\^\[A-Z0-9\]\{4,16\}\$/);
  assert.doesNotMatch(src, /trimmedPassword\.length < 6/);
});

test("invalid promo status still signs up with one request, without silently converting malformed codes", async () => {
  for (const code of ["fake1234", "bad-123", "A"]) {
    let calls = 0;
    const auth = loadAuth(async (_url, init) => {
      calls++;
      assert.equal(JSON.parse(init.body).promoCode, code.toUpperCase());
      return new Response(JSON.stringify({ token: "synthetic", user: { id: 1 }, promoCodeStatus: "invalid" }), { status: 201 });
    });
    const result = await auth.registerAccount({ ...input, promoCode: code });
    assert.equal(result.ok, true);
    assert.equal(result.data.promoCodeStatus, "invalid");
    assert.equal(calls, 1);
  }
  const screen = read("screens/auth/RegisterScreen.tsx");
  assert.doesNotMatch(screen, /next\.promoCode\s*=/);
  assert.match(screen, /promoFormatInvalid \? t\("auth_promoInvalid"\)/);
  assert.match(screen, /result\.data\.promoCodeStatus === "invalid"/);
  assert.match(screen, /await onSuccess\(result\.data\.token\)/);
});
