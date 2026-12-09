/**
 * Home boost premium — static wiring checks (no new ad system).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("planBoosts module exists and exports planner", () => {
  const src = read("lib/planBoosts.ts");
  assert.match(src, /export function planBoosts/);
  assert.match(src, /isBoosted === true/);
  assert.match(src, /rows\.length % 5 === 0/);
});

test("home tab wires planBoosts carousel + AppState rotation", () => {
  const src = read("app/(tabs)/index.tsx");
  assert.match(src, /from "@\/lib\/planBoosts"/);
  assert.match(src, /AppState/);
  assert.match(src, /baseRows/);
  assert.match(src, /setSlide/);
  assert.match(src, /7000/);
  assert.match(src, /home-promo-banner/);
  assert.match(src, /heroDots/);
  assert.match(src, /t\("shopNow"\)/);
  assert.match(src, /t\("sponsored"\)/);
  assert.match(src, /recordListingBoostImpression/);
  assert.match(src, /recordBoostAnalyticsEvent/);
  assert.match(src, /addFavorite/);
  assert.match(src, /Promotional Videos/);
  assert.match(src, /AppHeader/);
});

test("ListingCard sponsored badge + API favorites styling", () => {
  const src = read("components/ListingCard.tsx");
  assert.match(src, /useLanguage/);
  assert.match(src, /t\("sponsored"\)/);
  assert.match(src, /borderColor: "#F97316"/);
  assert.match(src, /name="zap"/);
  assert.match(src, /#0F172A/);
  assert.match(src, /#F97316/);
  assert.match(src, /zIndex: 6/);
});

test("i18n sponsored + shopNow for EN/FR/HT/ES", () => {
  const src = read("context/LanguageContext.tsx");
  assert.match(src, /shopNow: "Shop Now"/);
  assert.match(src, /shopNow: "Acheter"/);
  assert.match(src, /shopNow: "Achte kounye a"/);
  assert.match(src, /shopNow: "Comprar ahora"/);
  assert.match(src, /sponsored: "Patwone"/);
});
