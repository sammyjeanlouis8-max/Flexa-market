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
  assert.match(src, /recordListingBoostImpression/);
  assert.match(src, /recordBoostAnalyticsEvent/);
  // Favorites are available in the product menu, outside the carousel.
  assert.match(src, /HomeProductCard/);
  assert.match(src, /getGridMetrics/);
  assert.match(src, /sponsored=\{item\.isBoosted === true\}/);
  assert.match(src, /market_addToFavorites[\s\S]{0,100}addFavorite\(item.id/);
  assert.doesNotMatch(read("components/HomeProductCard.tsx"), /addFavorite/);
  // Personalized home promo strip (max 3 + product fillers; 0 videos → products)
  assert.match(src, /placement: "home"/);
  assert.match(src, /homePromoVideos/);
  assert.match(src, /homePromoFillers/);
  assert.match(src, /promoCount/);
  assert.match(src, /preparingHome \|\| promoCount > 0/);
  assert.match(src, /Math\.max\(0, 3 - promoCount\)/);
  assert.match(src, /remainingSlots/);
  assert.doesNotMatch(src, /homePromoVideos\.map\(\(v\) => String\(v\.id\)\)/);
  assert.match(src, /resolvePromoVideoPoster/);
  assert.match(src, /imageOnly/);
  assert.match(src, /t\("videoPromo"\)/);
  assert.match(src, /testID="home-promo-videos"/);
  assert.match(src, /AppHeader/);
});

test("videosApi resolves Cloudinary poster when thumbnail missing", () => {
  const src = read("lib/videosApi.ts");
  assert.match(src, /export function resolvePromoVideoPoster/);
  assert.match(src, /export function cloudinaryVideoPoster/);
  assert.match(src, /so_0,w_360,h_640,c_fill,q_70/);
});

test("HomeProductCard keeps discrete Sponsored badge on boost tiles", () => {
  const src = read("components/HomeProductCard.tsx");
  assert.match(src, /useLanguage/);
  assert.match(src, /t\("sponsored"\)/);
  assert.match(src, /aspectRatio: 3 \/ 4/);
  assert.match(src, /name="zap"/);
  assert.match(src, /sponsored/);
});

test("ListingCard sponsored badge styling (non-home surfaces)", () => {
  const src = read("components/ListingCard.tsx");
  assert.match(src, /useLanguage/);
  assert.match(src, /t\("sponsored"\)/);
  assert.match(src, /borderColor: "#F97316"/);
  assert.match(src, /name="zap"/);
  assert.match(src, /#0F172A/);
  assert.match(src, /#F97316/);
  assert.match(src, /zIndex: 6/);
});

test("i18n sponsored + shopNow + videoPromo for EN/FR/HT/ES", () => {
  const src = read("context/LanguageContext.tsx");
  assert.match(src, /shopNow: "Shop Now"/);
  assert.match(src, /shopNow: "Acheter"/);
  assert.match(src, /shopNow: "Achte kounye a"/);
  assert.match(src, /shopNow: "Comprar ahora"/);
  assert.match(src, /sponsored: "Patwone"/);
  assert.match(src, /videoPromo: "Video Promo"/);
  assert.match(src, /videoPromo: "Vidéo Promo"/);
  assert.match(src, /videoPromo: "Videyo Promo"/);
  assert.match(src, /videoPromo: "Video Promocional"/);
});

test("HomeProductCard can fill promo cells without fixed width", () => {
  const src = read("components/HomeProductCard.tsx");
  assert.match(src, /width\?: number/);
  assert.match(src, /imageOnly/);
  assert.match(src, /cardFill/);
  assert.match(src, /width: "100%/);
});

test("home boost interstitial requests videoOnly=1 while keeping country", () => {
  const api = read("lib/videosApi.ts");
  const host = read("components/BoostAdOverlay.tsx");
  assert.match(api, /videoOnly\?: boolean/);
  assert.match(api, /if \(params\.videoOnly\) q\.set\("videoOnly", "1"\)/);
  assert.match(api, /gpsAllowed/);
  assert.match(api, /accuracyM/);
  assert.match(api, /capturedAt/);
  assert.match(api, /\/boost\/random-video/);
  assert.match(host, /videoOnly:\s*true/);
  assert.match(host, /gpsAllowed:\s*gps\.gpsAllowed/);
  assert.match(host, /boostVideoUrl/);
  assert.match(host, /autoplay:\s*"1"/);
  // Must not re-open /videos/watch when buyer taps Market from a module.
  assert.match(host, /Pathname must NOT retrigger/);
  assert.match(host, /if \(!thumb\) return/);
  assert.match(host, /\}, \[\]\);/);
  assert.doesNotMatch(host, /\[pathname, token, country, router\]/);
});
