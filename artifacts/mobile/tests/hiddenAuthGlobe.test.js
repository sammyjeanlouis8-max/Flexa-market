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
  assert.match(src, /if \(!token \|\| !allowed\) return;[\s\S]*fetchWholesaleProducts\(/);
  assert.doesNotMatch(src, /if \(!allowed\) return null/);
  assert.match(src, /<WholesaleGate requireAuth>\s*\{allowed && <WholesaleShell/);
});
