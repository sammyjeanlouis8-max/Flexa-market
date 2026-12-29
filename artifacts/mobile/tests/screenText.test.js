// Text for screens that use tr("original text"). A missing row would show the original language.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "locales/screenText.ts"), "utf8");
const rows = new Map(
  [...source.matchAll(/^  ("(?:[^"\\]|\\.)*"): (\[.*\]),$/gm)].map((m) => [JSON.parse(m[1]), JSON.parse(m[2])]),
);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []);

test("every row has four texts with the same placeholders", () => {
  assert.ok(rows.size > 500);
  const marks = (s) => (s.match(/\{\d\}/g) ?? []).sort().join();
  for (const [key, row] of rows) {
    assert.equal(row.length, 4, key);
    for (const text of row) {
      assert.ok(text.trim(), key);
      assert.equal(marks(text), marks(key), key);
    }
  }
});

test("every literal tr() text has a row", () => {
  const missing = [];
  for (const file of ["app", "components", "screens"].flatMap((d) => walk(path.join(root, d)))) {
    const s = fs.readFileSync(file, "utf8");
    if (!s.includes("useScreenText")) continue;
    // These admin files also have a local tr() with short keys from controlDesign.
    const local = /FlexaControlShell|SellerPayouts/.test(file);
    for (const m of s.matchAll(/(?<!\.)\btr\(("(?:[^"\\]|\\.)*")/g)) {
      const key = JSON.parse(m[1]);
      if (!rows.has(key) && !(local && /^[a-z][A-Za-z-]*$/.test(key))) missing.push(`${path.relative(root, file)}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("admin buttons and figures have translated labels", () => {
  const missing = [];
  for (const file of ["app/admin", "components/admin"].flatMap((d) => walk(path.join(root, d)))) {
    const s = fs.readFileSync(file, "utf8");
    for (const m of s.matchAll(/\blabel=("(?:[^"\\]|\\.)*")/g)) {
      const key = JSON.parse(m[1]);
      if (!rows.has(key)) missing.push(`${path.relative(root, file)}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("return, cancellation and payment wording is translated", () => {
  const rules = fs.readFileSync(path.join(root, "lib/orderAftercare.ts"), "utf8");
  for (const m of rules.matchAll(/(?:: |\?\? )("[A-Z][^"]*")/g)) assert.ok(rows.has(JSON.parse(m[1])), m[1]);
});
