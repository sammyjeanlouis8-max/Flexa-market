const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("guest screens resolve their support and tracking labels in all four languages", () => {
  const copy = read("locales/guest.ts");
  const context = read("context/LanguageContext.tsx");
  const keys = new Set();
  for (const file of ["app/help-center", "app/calculator", "app/chatbot", "app/tv",
    "components/tracking/NativeShipmentTracking", "components/admin/FlexaControlShell"]) {
    const source = read(file + ".tsx");
    assert.match(source, /t\("guest_/);
    for (const m of source.matchAll(/t\("(guest_\w+)"\)/g)) keys.add(m[1]);
  }
  for (const lang of ["ht", "fr", "es", "en"]) {
    assert.ok(context.includes("GUEST." + lang));
    const section = copy.split("  " + lang + ": {")[1].split("\n  },")[0];
    for (const key of keys) assert.match(section, new RegExp(key + ': "[^"]+"'), lang + " " + key);
  }
  for (const label of ["Centro de ayuda", "Rastrear envío", "Konekte pou pale ak FlexaBot", "Suivre le colis"]) {
    assert.ok(copy.includes(label));
  }
  assert.match(read("app/help-center.tsx"), /\[query, CATEGORIES\]/);
});

test("CalcAI requires a fresh decision before changing a draft or sending conversation data", () => {
  const source = read("app/calculator.tsx");
  const gate = source.indexOf('if (!await confirmAiSharing(lang, "calculator") || activeToken.current !== token) return;');
  assert.ok(gate > 0);
  assert.ok(source.indexOf('setDraft("")') > gate);
  assert.ok(source.indexOf('"/calculator/ask"') > gate);
  assert.equal(read("lib/aiConsent.ts").match(/calculator: "/g).length, 4);
});
