const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../components/wholesale/WholesaleGate.tsx"), "utf8");

// Execute only the navigation hooks with a shared global path. A stack may
// retain many Wholesale screens but only the focused one owns navigation.
function render(pathname, focused, { token = null, isLoading = false, requireAuth = false } = {}) {
  const start = source.indexOf("  const pathNeedsAuth =");
  const end = source.indexOf("  if (isLoading || (needsAuth && !token))");
  assert.ok(start >= 0 && end > start);
  const run = new Function("pathname", "token", "isLoading", "requireAuth",
    "WHOLESALE_PUBLIC_LAUNCH", "router", "useCallback", "useFocusEffect", "useEffect",
    source.slice(start, end) + "\nreturn needsAuth;");
  const redirects = [];
  const privatePage = run(pathname, token, isLoading, requireAuth, true,
    { replace: route => redirects.push(route) }, fn => fn, fn => { if (focused) fn(); }, fn => fn());
  return { privatePage, redirects };
}

test("retained Wholesale screens never redirect another route or multiply login requests", () => {
  const screens = Array.from({ length: 20 }, (_, i) => render("/wholesale/seller", i === 19));
  assert.deepEqual(screens.flatMap(s => s.redirects), ["/auth/login"]);
  assert.deepEqual(render("/language-picker", false, { requireAuth: true }).redirects, []);
  assert.deepEqual(render("/settings", true, { requireAuth: true }).redirects, []);
});

test("Wholesale public browsing and seller or admin access stay distinct", () => {
  assert.deepEqual(render("/wholesale", true), { privatePage: false, redirects: [] });
  for (const url of ["/wholesale/seller", "/wholesale/admin/products", "/wholesale/inquiries", "/wholesale/quotes"]) {
    assert.deepEqual(render(url, true), { privatePage: true, redirects: ["/auth/login"] });
    assert.deepEqual(render(url, true, { isLoading: true }).redirects, []);
    assert.deepEqual(render(url, true, { token: "test" }).redirects, []);
  }
  assert.match(source, /adminPath \? canAccessWholesaleAdmin\(user\) : canAccessWholesale\(user\)/);
  assert.match(source, /if \(isLoading \|\| \(needsAuth && !token\)\)[\s\S]+if \(!allowed\)[\s\S]+return <>{children}<\/>/);
});
