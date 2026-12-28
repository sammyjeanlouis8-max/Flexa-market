const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("leaving auth releases the globe without collapsing its layout", () => {
  const src = read("components/auth/AuthShell.tsx");
  assert.match(src, /useFocusEffect[\s\S]*setFocused\(true\)[\s\S]*setFocused\(false\)/);
  assert.match(src, /focused \? \(\s*<AuthGlobe[\s\S]*?<View style=\{\{ width: globeSize, height: globeSize/);
  assert.match(src, /if \(!focused\) return;[\s\S]*Keyboard\.addListener/);
  assert.match(src, /clearTimeout\(scrollTimer\);\s*show.remove\(\);/);
});

test("wholesale admin products always mount the access gate, never the catalog for a guest", () => {
  const src = read("app/wholesale/admin/products.tsx");
  const gate = read("components/wholesale/WholesaleGate.tsx");
  const pager = read("components/wholesale/AdminPager.tsx");
  const api = read("lib/wholesaleApi.ts");
  assert.match(src, /<WholesaleGate requireAuth><Products/);
  assert.match(src, /useAdminPage\(fetchPage, canAccessWholesaleAdmin\(user\) \? token : null\)/);
  assert.match(src, /fetchAdminWholesaleProducts\(\{ country, status, q: search, page \}, \{ token, signal \}\)/);
  assert.doesNotMatch(src, /\bfetchWholesaleProducts\(/);
  assert.match(pager, /if \(!token\) return;[\s\S]*fetchPage\(\{ token, page, signal \}\)/);
  assert.match(gate, /adminPath \? canAccessWholesaleAdmin\(user\)/);
  assert.match(gate, /if \(isLoading \|\| \(needsAuth && !token\)\)/);
  assert.match(gate, /if \(!allowed\) \{[\s\S]*return <>{children}<\/>;/);
  assert.match(api, /\/wholesale\/admin\/products/);
});
