const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");

test("admin modules catalog includes Pro Max P0 entries", () => {
  const src = fs.readFileSync(path.join(root, "lib/adminModules.ts"), "utf8");
  assert.match(src, /slug: "search"/);
  assert.match(src, /slug: "system-health"/);
  assert.match(src, /slug: "emergency"/);
  assert.match(src, /slug: "mfa"/);
});

test("native module route maps Pro Max P0 slugs", () => {
  const src = fs.readFileSync(path.join(root, "app/admin/[module].tsx"), "utf8");
  assert.match(src, /search: "global-search"/);
  assert.match(src, /"system-health": "system-health"/);
  assert.match(src, /emergency: "emergency"/);
  assert.match(src, /mfa: "mfa"/);
});

test("AdminActionList wires deliveries force-complete/cancel + new kinds", () => {
  const src = fs.readFileSync(path.join(root, "components/admin/AdminActionList.tsx"), "utf8");
  assert.match(src, /force-complete/);
  assert.match(src, /\/admin\/deliveries\/\$\{d\.id\}\/cancel/);
  assert.match(src, /case "system-health"/);
  assert.match(src, /case "emergency"/);
  assert.match(src, /case "global-search"/);
  assert.match(src, /case "mfa"/);
});

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (e) {
    console.error(`not ok - ${name}`);
    throw e;
  }
}
