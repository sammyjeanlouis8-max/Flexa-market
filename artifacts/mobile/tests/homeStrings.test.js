const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../context/LanguageContext.tsx"), "utf8");
for (const language of ["ht","fr","es","en"]) {
  test(language + " localizes home errors, subcategory and referral actions", () => {
    const block = source.split("Object.assign(T." + language + ", {\n")[1].split("\n});")[0];
    const translations = JSON.parse("{" + block + "}");
    for (const key of ["errorTitle","market.subcategory","referral.loadError","referral.copied","referral.payoutOnWeb","referral.payoutWebHint","referral.retry"]) {
      assert.ok(translations[key]?.trim(), key);
      assert.notEqual(translations[key], key);
    }
  });
}
