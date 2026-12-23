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

for (const [language, title, prompt] of [
  ["Ht", "Chwa Lang", "Chwazi lang ou"],
  ["Fr", "Langues", "Choisissez votre langue"],
  ["Es", "Idiomas", "Elige tu idioma"],
  ["En", "Languages", "Select your language"],
]) {
  test(language + " preserves picker text when extra translations are applied", () => {
    const extra = fs.readFileSync(path.join(__dirname, "../locales/extra" + language + ".ts"), "utf8");
    assert.ok(extra.includes("languagesTitle: " + JSON.stringify(title)));
    assert.ok(extra.includes("selectLanguage: " + JSON.stringify(prompt)));
  });
}
test("login opens phone and recovery locally before considering an external URL", () => {
  const src = fs.readFileSync(path.join(__dirname, "../screens/auth/LoginScreen.tsx"), "utf8");
  const handler = src.split("const openPath = (path: string) => {")[1].split("// Store-safe")[0];
  const navigated = [];
  const website = [];
  const open = new Function("router", "onOpenWebsite", "return (path) => {" + handler + "}")(
    {push: path => navigated.push(path)}, path => website.push(path)
  );
  open("/auth/forgot-password");
  open("/auth/login-phone");
  assert.deepEqual(navigated, ["/auth/forgot-password", "/auth/login-phone"]);
  assert.deepEqual(website, []);
});

test("checkout and Home expose localized descriptions without native wallet references", () => {
  for (const code of ["Ht", "En", "Fr", "Es"]) {
    const copy = fs.readFileSync(path.join(__dirname, "../locales/extra" + code + ".ts"), "utf8");
    for (const key of ["cart_secureStripe","market_checkoutHow","market_loadRetryHint","market_feedUnavailable","market_moreUnavailable","market_checkoutSequentialNote"]) {
      const line = copy.split("\n").find(row => row.trim().startsWith(key + ":"));
      assert.ok(line, key + " " + code);
      assert.doesNotMatch(line, /Wallet|FM Card|MonCash/i);
    }
  }
});
