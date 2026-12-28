const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

for (const name of ["Restaurant", "Services", "Beauty"]) {
  const folder = name.toLowerCase();
  const source = fs.readFileSync(path.join(__dirname, "..", "components", folder, name + "Gate.tsx"), "utf8");
  test(name + " redirects only while focused on its own routes and still blocks protected content", () => {
    assert.ok(source.includes('const inModule = pathname === "/' + folder + '" || pathname.startsWith("/' + folder + '/");'));
    assert.match(source, /useFocusEffect\(\s*useCallback\(\(\) => \{\s*if \(isLoading \|\| !inModule\) return;/);
    assert.match(source, /if \(needsAuth && !user\) \{\s*router\.replace\("\/auth\/login"\)/);
    assert.match(source, /if \(user && !allowed\) \{\s*router\.replace\("\/"\)/);
    assert.match(source, /\[inModule, isLoading, needsAuth, user, allowed, router\]/);
    assert.match(source, /if \(isLoading \|\| \(needsAuth && !user\)\)[\s\S]*if \(!allowed\)[\s\S]*return <>{children}<\/>/);
  });
}
