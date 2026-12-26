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

// Behavioural tests. Fake fetch records destinations; no network requests are made.
const apiBase = () => import("../lib/apiBase.ts");
function isolated(t, domain, handler) {
  const previous = process.env.EXPO_PUBLIC_DOMAIN;
  const originalFetch = globalThis.fetch;
  if (domain === undefined) delete process.env.EXPO_PUBLIC_DOMAIN;
  else process.env.EXPO_PUBLIC_DOMAIN = domain;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method });
    return handler(calls.length);
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (previous === undefined) delete process.env.EXPO_PUBLIC_DOMAIN;
    else process.env.EXPO_PUBLIC_DOMAIN = previous;
  });
  return calls;
}
const fakeResponse = status => new Response(null, { status });

test("staging 503 never sends demo registration to production", async t => {
  const calls = isolated(t, "staging.example.test", () => fakeResponse(503));
  const { getApiBaseCandidates, fetchApiWithFailover } = await apiBase();
  const response = await fetchApiWithFailover("/auth/register", { method: "POST", body: "{}" });
  assert.equal(response.status, 503);
  assert.deepEqual(calls, [{ url: "https://staging.example.test/api/auth/register", method: "POST" }]);
  assert.deepEqual(getApiBaseCandidates(), ["https://staging.example.test/api"]);
});

test("staging network failure never sends demo login to production", async t => {
  const calls = isolated(t, "staging.example.test", () => { throw new Error("offline"); });
  const { fetchApiWithFailover } = await apiBase();
  await assert.rejects(fetchApiWithFailover("/auth/login", { method: "POST" }), /offline/);
  assert.deepEqual(calls, [{ url: "https://staging.example.test/api/auth/login", method: "POST" }]);
});

test("production apex preserves DO failover on 503", async t => {
  const calls = isolated(t, "https://www.flexamarket.com/", n => fakeResponse(n === 1 ? 503 : 200));
  const { fetchApiWithFailover } = await apiBase();
  const response = await fetchApiWithFailover("/auth/login", { method: "POST" });
  assert.equal(response.status, 200);
  assert.deepEqual(calls.map(x => x.url), [
    "https://flexamarket.com/api/auth/login",
    "https://lionfish-app-feohg.ondigitalocean.app/api/auth/login"
  ]);
});

test("production defaults to apex and never retries a 401", async t => {
  const calls = isolated(t, undefined, () => fakeResponse(401));
  const { fetchApiWithFailover } = await apiBase();
  const response = await fetchApiWithFailover("/auth/login", { method: "POST" });
  assert.equal(response.status, 401);
  assert.deepEqual(calls.map(x => x.url), ["https://flexamarket.com/api/auth/login"]);
});

test("explicit DigitalOcean production host preserves apex failover", async t => {
  const calls = isolated(t, "lionfish-app-feohg.ondigitalocean.app", n => {
    if (n === 1) throw new Error("offline");
    return fakeResponse(200);
  });
  const { fetchApiWithFailover } = await apiBase();
  const response = await fetchApiWithFailover("/auth/login", { method: "POST" });
  assert.equal(response.status, 200);
  assert.deepEqual(calls.map(x => x.url), [
    "https://lionfish-app-feohg.ondigitalocean.app/api/auth/login",
    "https://flexamarket.com/api/auth/login"
  ]);
});

function checkoutEnv(t, domain, webOrigin) {
  isolated(t, domain, () => { throw new Error("network forbidden"); });
  const original = process.env.EXPO_PUBLIC_WEB_ORIGIN;
  if (webOrigin === undefined) delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
  else process.env.EXPO_PUBLIC_WEB_ORIGIN = webOrigin;
  t.after(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_WEB_ORIGIN;
    else process.env.EXPO_PUBLIC_WEB_ORIGIN = original;
  });
}
test("staging checkout defaults to staging API origin", async t => {
  checkoutEnv(t, "staging.example.test", undefined);
  assert.equal((await apiBase()).getCheckoutWebOrigin(), "https://staging.example.test");
});
test("staging checkout rejects explicit apex/www production origin", async t => {
  checkoutEnv(t, "staging.example.test", "https://www.flexamarket.com/");
  assert.equal((await apiBase()).getCheckoutWebOrigin(), "https://staging.example.test");
});
test("staging checkout rejects the production DigitalOcean host", async t => {
  checkoutEnv(t, "staging.example.test", "https://lionfish-app-feohg.ondigitalocean.app");
  assert.equal((await apiBase()).getCheckoutWebOrigin(), "https://staging.example.test");
});
test("staging can use an explicitly configured separate HTTPS web host", async t => {
  checkoutEnv(t, "api.staging.example.test", "https://web.staging.example.test/");
  assert.equal((await apiBase()).getCheckoutWebOrigin(), "https://web.staging.example.test");
});
test("production checkout preserves canonical fallback with DO API", async t => {
  checkoutEnv(t, "lionfish-app-feohg.ondigitalocean.app", undefined);
  assert.equal((await apiBase()).getCheckoutWebOrigin(), "https://flexamarket.com");
});
test("invalid or insecure checkout origin fails back to the same environment", async t => {
  checkoutEnv(t, "staging.example.test", "http://web.staging.example.test");
  assert.equal((await apiBase()).getCheckoutWebOrigin(), "https://staging.example.test");
});
test("all five hosted Stripe presenters use the protected origin selector", () => {
  for (const feature of ["restaurant", "wholesale", "autoparts", "services", "beauty"]) {
    const source = read(`lib/${feature}StripePay.ts`);
    assert.match(source, /const base = getCheckoutWebOrigin\(\)/, feature);
    assert.doesNotMatch(source, /EXPO_PUBLIC_WEB_ORIGIN \|\| "https:\/\/flexamarket\.com"/, feature);
  }
});
