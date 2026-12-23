/**
 * Super Admin All Countries + market browse latch (native settings).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("settings sheet exposes All Countries for super admin", () => {
  const src = read("app/settings.tsx");
  assert.match(src, /settings-country-all/);
  assert.match(src, /settings_allCountries/);
  assert.match(src, /canAdminSelectAllCountries/);
  assert.match(src, /isSuperAdminUser/);
  assert.match(src, /MARKETPLACE_ALL_COUNTRIES/);
  assert.match(src, /ListHeaderComponent/);
  assert.match(src, /settings_browseMarket/);
});

test("MarketplaceContext latches staffOverride before country write", () => {
  const src = read("context/MarketplaceContext.tsx");
  assert.match(src, /setStaffOverride\(true\)/);
  assert.match(src, /hasMinRole\(user, "moderator"\) && staffOverride/);
  assert.match(src, /MARKETPLACE_ALL_COUNTRIES/);
});

test("owner email elevation keeps Super Admin flags on native auth", () => {
  const auth = read("context/AuthContext.tsx");
  const owners = read("lib/ownerEmails.ts");
  assert.match(auth, /elevateOwnerUser/);
  assert.match(auth, /isOwnerSuperAdminEmail/);
  assert.match(owners, /sammyjeanlouis8@gmail\.com/);
});
