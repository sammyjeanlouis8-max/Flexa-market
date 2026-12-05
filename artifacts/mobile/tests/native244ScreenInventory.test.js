/**
 * Regression: native screen inventory integrity for the 244+ route audit.
 * Static only — does not mark screens PASS.
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const invPath = path.join(
  root,
  "../../docs/qa/native-244-screen-audit/SCREEN_INVENTORY.json",
);

test("screen inventory exists and covers app routes", () => {
  assert.ok(fs.existsSync(invPath), "SCREEN_INVENTORY.json missing");
  const inv = JSON.parse(fs.readFileSync(invPath, "utf8"));
  assert.ok(inv.summary.totalScreens >= 240, `expected >=240 screens, got ${inv.summary.totalScreens}`);
  assert.equal(inv.screens.length, inv.summary.totalScreens);
  const repoRoot = path.join(root, "../..");
  for (const s of inv.screens) {
    assert.ok(s.route, `screen ${s.id} missing route`);
    const abs = path.join(repoRoot, s.sourceFile);
    const removed =
      s.layoutStatus === "REMOVED" || s.functionalStatus === "REMOVED";
    if (removed) {
      assert.equal(
        fs.existsSync(abs),
        false,
        `REMOVED screen must not keep source file ${s.sourceFile}`,
      );
      continue;
    }
    assert.ok(fs.existsSync(abs), `missing file ${s.sourceFile}`);
    // Inventory starts NOT_TESTED; runtime report updates a copy under TRACKING.json
    assert.ok(["NOT_TESTED", "PASS", "FAIL", "BLOCKED"].includes(s.layoutStatus));
    assert.ok(["NOT_TESTED", "PASS", "FAIL", "BLOCKED"].includes(s.functionalStatus));
  }
});

test("no empty onPress handlers remain in app routes", () => {
  function walk(dir, acc = []) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p, acc);
      else if (/\.tsx$/.test(ent.name)) acc.push(p);
    }
    return acc;
  }
  const files = walk(path.join(root, "app"));
  const bad = [];
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    if (/onPress=\{\(\)\s*=>\s*\{\s*\}\}/.test(src)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test("HOME & DISCOVER drawer order includes public Wholesale #2", () => {
  const drawer = fs.readFileSync(path.join(root, "components/shell/AppDrawer.tsx"), "utf8");
  assert.match(drawer, /canAccessWholesale/);
  assert.match(drawer, /\/wholesale/);
  const access = fs.readFileSync(path.join(root, "lib/wholesaleAccess.ts"), "utf8");
  assert.match(access, /WHOLESALE_PUBLIC_LAUNCH\s*=\s*true/);
  assert.match(access, /if \(WHOLESALE_PUBLIC_LAUNCH\) return true/);
});

test("wallet surfaces are not linked from AppDrawer primary navigation", () => {
  const drawer = fs.readFileSync(path.join(root, "components/shell/AppDrawer.tsx"), "utf8");
  assert.equal(/href:\s*["']\/wallet/.test(drawer), false);
  assert.equal(/MonCash|FM Card|wallet-transfer|wallet-cashout/.test(drawer), false);
});

test("obsolete admin-hub-OLD still exists but admin index is canonical", () => {
  assert.ok(fs.existsSync(path.join(root, "app/admin-hub-OLD.tsx")));
  assert.ok(fs.existsSync(path.join(root, "app/admin/index.tsx")));
});

test("duplicate cart/music/sell tab aliases resolve without NativePlaceholder", () => {
  for (const rel of ["app/(tabs)/cart.tsx", "app/cart.tsx", "app/(tabs)/music.tsx", "app/music.tsx"]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.equal(src.includes("NativePlaceholder"), false, rel);
  }
});
