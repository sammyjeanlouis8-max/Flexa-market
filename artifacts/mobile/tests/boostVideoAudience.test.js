const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = file => fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
const screen = read("app/boost-video.tsx");
const targeting = read("components/boost/BoostAudienceTargeting.tsx");

test("Country remains in targeting data without a redundant country row", () => {
  assert.match(screen, /country: accountCountry/);
  assert.doesNotMatch(targeting.slice(targeting.indexOf('testID="boost-audience-targeting"')), /\{country\}|>Country<|Eligibility/);
});
test("Local targeting requires a place before saving or continuing to purchase", () => {
  for (const handler of ["onSaveDraft", "onContinueToPurchase"]) {
    const start = screen.indexOf("const " + handler);
    const busy = screen.indexOf("setBusy(true)", start);
    assert.ok(start >= 0 && busy > start);
    assert.match(screen.slice(start, busy), /!nationwide && !places.length/);
  }
});
test("All draft labels are present in each language", () => {
  const labels = new Set((screen + targeting).match(/videoDraft_\w+/g));
  assert.ok(labels.size >= 25);
  for (const language of ["En", "Fr", "Ht", "Es"]) {
    const source = read("locales/boost" + language + ".ts");
    for (const key of labels) assert.ok(source.includes(key + ":"), language + " " + key);
  }
});
