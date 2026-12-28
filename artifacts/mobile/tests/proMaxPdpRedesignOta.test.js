"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Pro Max PDP uses emerald palette tokens", () => {
  const colors = read("constants/colors.ts");
  assert.match(colors, /#065F46/);
  assert.match(colors, /flexaEmerald/);
  assert.match(colors, /#064E3B/);
  assert.match(colors, /#ECFDF5/);
});

test("EmeraldBenefitsStrip is policy-backed (no fabricated free shipping)", () => {
  const strip = read("components/listing/EmeraldBenefitsStrip.tsx");
  assert.match(strip, /pdp-emerald-benefits-strip/);
  // Compact single-line labels (anti-truncation) — still policy-backed
  assert.match(strip, /title:\s*"Secure"/);
  assert.match(strip, /title:\s*"Protected"/);
  const titles = [...strip.matchAll(/title:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(titles.length >= 2);
  assert.ok(!titles.some((t) => /free shipping|duty|customs/i.test(t)));
});

test("PremiumListingDetail wires emerald strip + Message in purchase bar", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(pdp, /EmeraldBenefitsStrip/);
  assert.match(pdp, /pdp-message-seller/);
  assert.match(pdp, /pdp-purchase-bar/);
  assert.match(pdp, /flexaEmeraldDark/);
  assert.doesNotMatch(pdp, /#2F1B68/);
  assert.doesNotMatch(pdp, /WhatsApp/);
  assert.match(pdp, /createConversation/);
});

test("Pro Max 2027: dense title/proof, protection banner, info rows, seller card", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.match(pdp, /titlePriceBlock/);
  // Engagement Pro Max reference layout (replaces service pills + horizontal spec carousel)
  assert.match(pdp, /pdp-buyer-protection/);
  assert.match(pdp, /Secure checkout & buyer protection/);
  assert.match(pdp, /pdp-info-rows/);
  assert.match(pdp, /pdp-seller-card/);
  assert.match(pdp, /sellerCard/);
  assert.match(pdp, /View profile/);
  assert.match(pdp, /pdp-shipping-accordion/);
  assert.match(pdp, /pdp-returns-accordion/);
  assert.match(pdp, /DescriptionBlock/);
  assert.match(pdp, /pdp-description-toggle/);
  assert.match(pdp, /See more/);
  assert.match(pdp, /VERIFIED SELLER/);
  assert.doesNotMatch(pdp, /OFFICIAL STORE/);
  assert.match(pdp, /ProductEngagementBar/);
  assert.match(pdp, /pdp-purchase-bar/);
  // Engagement comments sheet is owned by ProductEngagementBar (CoreCommentsSheet).
  const engBar = read("components/listing/ProductEngagementBar.tsx");
  assert.match(engBar, /CoreCommentsSheet/);
  assert.match(engBar, /product-comments/);
  assert.doesNotMatch(pdp, /Details confirmed at checkout/);
  const engagementIdx = pdp.indexOf("{listing.id ? <ProductEngagementBar");
  const descIdx = pdp.indexOf("<DescriptionBlock");
  assert.ok(descIdx > 0 && engagementIdx > descIdx, "engagement should follow description");
});

test("Web ListingDetail slice2: price meta, seller, expandable desc, live return policy", () => {
  const webRoot = path.join(root, "..", "marketplace", "src", "pages", "ListingDetail.tsx");
  const web = fs.readFileSync(webRoot, "utf8");
  // Dedupe: green service card removed; compact price meta + emerald strip remain
  assert.match(web, /pdp-price-meta/);
  assert.match(web, /\/api\/shipping\/return-policy/);
  assert.match(web, /pdp-seller-card/);
  assert.match(web, /pdp-description-toggle/);
  assert.match(web, /officialStore|#065F46/);
  assert.match(web, /shippingAtCheckout/);
  assert.doesNotMatch(web, /dangerouslySetInnerHTML=\{\{\s*__html:\s*t\("listing\.standardFreeShipping"\)/);
  assert.match(web, /WhatsApp CTA removed from PDP/);
  assert.doesNotMatch(web, /button-whatsapp|handleWhatsApp\(/);
});

test("OTA: Pro Max PDP redesign uses existing RN / Expo modules only", () => {
  const pdp = read("components/listing/PremiumListingDetail.tsx");
  assert.doesNotMatch(pdp, /react-native-maps|expo-barcode|expo-camera/);
  assert.match(pdp, /expo-linear-gradient/);
});
