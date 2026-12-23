"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const FLOW_SCREENS = [
  "screens/auth/LoginScreen.tsx",
  "screens/auth/RegisterScreen.tsx",
  "app/auth/login-phone.tsx",
  "app/auth/forgot-password.tsx",
  "app/(tabs)/cart.tsx",
  "app/(tabs)/inbox.tsx",
  "app/settings.tsx",
  "app/settings/help.tsx",
  "app/settings/notifications.tsx",
  "app/settings/privacy.tsx",
  "app/settings/security.tsx",
];

const REQUIRED_KEYS = [
  "auth_welcomeBack",
  "auth_privacyPolicy",
  "auth_createAccount",
  "auth_phoneTitle",
  "auth_resetPassword",
  "cart_emptyTitle",
  "cart_checkoutCard",
  "inbox_title",
  "inbox_emptyTitle",
  "settings_browseMarket",
  "settings_allCountries",
  "settings_helpHeroTitle",
  "settings_securityTitle",
];

const FORBIDDEN = {
  "screens/auth/LoginScreen.tsx": ["Welcome back", "Forgot password?", "Privacy Policy"],
  "screens/auth/RegisterScreen.tsx": ["Create Account", "Select your country", "Privacy Policy"],
  "app/(tabs)/cart.tsx": ["Your cart is empty", "Continue shopping", "Checkout with card"],
  "app/(tabs)/inbox.tsx": ["Chat with buyers & sellers.", "No conversations yet"],
  "app/settings.tsx": ["Browse market", "All Countries", "Profile & Identity"],
};

test("core native flow screens use LanguageContext", () => {
  for (const rel of FLOW_SCREENS) {
    const src = read(rel);
    assert.match(src, /useLanguage/, `${rel} must use useLanguage()`);
  }
  assert.match(read("components/auth/AuthShell.tsx"), /auth_brandTitle/);
});

test("core native flow keys exist in en/ht/fr/es extra packs", () => {
  const packs = {
    en: read("locales/extraEn.ts"),
    ht: read("locales/extraHt.ts"),
    fr: read("locales/extraFr.ts"),
    es: read("locales/extraEs.ts"),
  };
  for (const key of REQUIRED_KEYS) {
    for (const [lang, src] of Object.entries(packs)) {
      assert.match(src, new RegExp(`${key}\\s*:`), `${lang} missing ${key}`);
    }
  }
  assert.match(packs.ht, /auth_welcomeBack:\s*"Bon retou"/);
  assert.match(packs.fr, /cart_emptyTitle:\s*"Votre panier est vide"/);
  assert.match(packs.es, /inbox_title:\s*"Mensajes"/);
});

test("core native flow screens no longer hardcode previous English chrome", () => {
  for (const [rel, phrases] of Object.entries(FORBIDDEN)) {
    const src = read(rel);
    for (const phrase of phrases) {
      assert.equal(src.includes(phrase), false, `${rel} still contains "${phrase}"`);
    }
  }
});
