"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const home = read("mobile/app/autoparts/index.tsx");
const native = read("mobile/app/autoparts/categories.tsx");
const webHome = read("marketplace/src/components/autoparts/AutoPartsDesktopHome.tsx");
const web = read("marketplace/src/pages/autoparts/Categories.tsx");

// Execute the actual routing handlers isolated from device UI and the network.
function handler(source, name, bindings) {
  const ast = ts.createSourceFile("screen.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let selected;
  function walk(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) selected = node;
    ts.forEachChild(node, walk);
  }
  walk(ast);
  assert.ok(selected, name);
  const { outputText } = ts.transpileModule(selected.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2020 } });
  return vm.runInNewContext(outputText + "\n" + name, { URLSearchParams, ...bindings });
}
function query(url) { return Object.fromEntries(new URL(url, "https://test.invalid").searchParams); }

test("home has no vehicle fields or fitment fetch on either platform", () => {
  assert.doesNotMatch(home, /autoparts-vehicle-make|fetchAutopartsFitmentVehicles|Shop by Vehicle/);
  assert.doesNotMatch(webHome, /ap-vehicle-fields|autoparts-shop-by-vehicle/);
  assert.match(native, /hasQuery \? \([\s\S]*autoparts-search-vehicle-filter/);
  assert.match(web, /searching \? \([\s\S]*autoparts-search-vehicle-filter/);
});

test("mobile and web search open the results even with blank keyword", () => {
  for (const term of ["", "  brake pad & OEM  "]) {
    let url;
    handler(home, "runSearch", { q: term, router: { push: (value) => { url = value; } } })();
    assert.deepEqual(query(url), { search: "1", ...(term.trim() ? { q: term.trim() } : {}) });
    handler(webHome, "goSearch", { query: term, setLocation: (value) => { url = value; } })();
    assert.deepEqual(query(url), { search: "1", ...(term.trim() ? { q: term.trim() } : {}) });
  }
});

for (const platform of ["mobile", "web"]) {
  test(platform + " applies and clears optional vehicle filters without losing search/category", () => {
    let url;
    const vehicle = { make: " Toyota ", model: " Camry ", year: "2019", engine: " V6 " };
    const q = "Brake pads & discs";
    const c = "braking";
    const context = platform === "mobile"
      ? { ...vehicle, params: { q, c }, validYear: true, router: { replace: (value) => { url = value; } }, setMake() {}, setModel() {}, setYear() {}, setEngine() {} }
      : { vehicle, q, c, trim: "", validYear: true, setLocation: (value) => { url = value; }, setVehicle() {} };
    const apply = handler(platform === "mobile" ? native : web, "applyVehicle", context);
    apply();
    assert.deepEqual(query(url), { search: "1", q, c, vehicleMake: "Toyota", vehicleModel: "Camry", vehicleYear: "2019", vehicleEngine: "V6" });
    apply(true);
    assert.deepEqual(query(url), { search: "1", q, c });
  });

  test(platform + " blocks incomplete and invalid vehicle filters", () => {
    let navigations = 0;
    for (const vehicle of [{ make: "", model: "Camry", year: "", engine: "" }, { make: "Toyota", model: "Camry", year: "bad", engine: "" }]) {
      const context = platform === "mobile"
        ? { ...vehicle, params: {}, validYear: vehicle.year !== "bad", router: { replace: () => { navigations++; } } }
        : { vehicle, q: "", c: "", validYear: vehicle.year !== "bad", setLocation: () => { navigations++; } };
      handler(platform === "mobile" ? native : web, "applyVehicle", context)();
    }
    assert.equal(navigations, 0);
  });
}
