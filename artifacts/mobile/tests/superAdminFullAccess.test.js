"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const webRoot = path.join(root, "../marketplace/src");
const web = (rel) => fs.readFileSync(path.join(webRoot, rel), "utf8");

test("getCanonicalRole elevates admin+isSuperAdmin and pins moderator", () => {
  const src = read("lib/adminAccess.ts");
  assert.match(src, /if \(user\.isSuperAdmin \|\| explicit === "superadmin"\) return "superadmin"/);
  assert.match(src, /if \(explicit === "moderator" \|\| explicit === "support"\) return explicit/);
});

test("native MORE_MODULES includes all Pro Max module hubs for SA", () => {
  const mods = read("lib/adminModules.ts");
  for (const slug of ["wholesale", "beauty", "services", "autoparts", "restaurants", "ai", "emergency"]) {
    assert.match(mods, new RegExp(`slug: "${slug}"`));
  }
});

test("web adminNav exposes module hubs including Services and Wholesale", () => {
  const nav = web("components/admin/adminNav.ts");
  assert.match(nav, /adminNav\.groupModules/);
  assert.match(nav, /href: "\/admin\/services"/);
  assert.match(nav, /href: "\/admin\/wholesale"/);
  assert.match(nav, /href: "\/admin\/beauty"/);
  assert.match(nav, /href: "\/admin\/autoparts"/);
  assert.match(nav, /href: "\/admin\/restaurants"/);
  assert.match(nav, /href: "\/admin\/ai"/);
});

test("web AdminMore lists Services and Wholesale", () => {
  const more = web("pages/AdminMore.tsx");
  assert.match(more, /href: "\/admin\/services"/);
  assert.match(more, /href: "\/admin\/wholesale"/);
});

test("FlexaMusic staff tools include Super Admin identity", () => {
  const music = web("pages/FlexaMusic.tsx");
  assert.match(music, /isSuperAdmin === true/);
  assert.match(music, /role === "superadmin"/);
});
