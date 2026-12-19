const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const schema = read("lib/marketplaceFormSchemas/moduleSchemas.ts");
const restaurantFields = schema.split('module: "restaurant",').slice(1)
  .map(section => section.split('module: "')[0]).join("\n");
const keys = new Set(["ownerOpenLabel", "ownerClosedLabel", "ownerOpenHint", "pinLabel"]);
for (const match of restaurantFields.matchAll(/(?:titleKey|labelKey): "([^"]+)"/g)) {
  if (!/^form\.(name|currency|description|priceMinor|opt\.[A-Z]{3})$/.test(match[1])) {
    keys.add(match[1].replaceAll(".", "_"));
  }
}
for (const state of ["pending","confirmed","paid","preparing","order_placed","ready_for_pickup","completed","published"]) {
  keys.add("state_" + state);
}
for (const action of ["confirmed","rejected","preparing","ready_for_pickup","out_for_delivery","completed","cancelled"]) {
  keys.add("action_" + action);
}
for (const language of ["En", "Fr", "Ht", "Es"]) {
  test("Restaurant screen labels in " + language, () => {
    const catalog = read("locales/restaurant" + language + ".ts");
    for (const key of keys) {
      assert.match(catalog, new RegExp('restaurant_' + key + ':\\s*"[^"]+"'), key);
    }
  });
}
