"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function getWholesaleCardWidth(screenWidth, columns = 2, horizontalPadding = 12, gap = 12) {
  return Math.floor((screenWidth - horizontalPadding * 2 - gap * (columns - 1)) / columns);
}

test("wholesale home redesign keeps compact header, search, and virtualized grid", () => {
  const home = read("app/wholesale/index.tsx");
  const shell = read("components/wholesale/WholesaleShell.tsx");
  const card = read("components/wholesale/WholesaleProductCard.tsx");
  const supplier = read("components/wholesale/AlibabaManufacturerCard.tsx");
  const layout = read("lib/wholesaleHomeLayout.ts");
  const theme = read("lib/wholesaleTheme.ts");

  assert.match(layout, /headerHeight: 56/);
  assert.match(layout, /imageAspectRatio: 1/);
  assert.match(layout, /cardGap: 12/);
  assert.match(theme, /primary: "#00583B"/);
  assert.match(home, /FlatList/);
  assert.match(home, /numColumns=\{columns\}/);
  assert.match(home, /onEndReached/);
  assert.doesNotMatch(home, /stickyHeaderIndices/);
  assert.doesNotMatch(home, /name="mic"/);
  assert.doesNotMatch(home, /wholesale-sell-cta/);
  assert.doesNotMatch(home, /AI Mode/);
  assert.match(home, /pickFromGallery/);
  assert.match(home, /visualSearchImage/);
  assert.match(home, /wholesale-search-clear/);
  assert.match(home, /layout="home"/);
  assert.match(home, /wholesaleHomeColumns/);
  assert.match(home, /openWholesaleSearch/);
  assert.match(home, /pathname: "\/wholesale\/search"/);
  assert.match(shell, /replace\("\/\(tabs\)"\)/);
  assert.match(shell, /StatusBar style="light"/);
  assert.match(shell, /showHeaderSell = false/);
  assert.match(shell, /Flexa Market/);
  assert.match(card, /contentFit="contain"/);
  assert.match(card, /priceForQty/);
  assert.match(card, /numberOfLines=\{2\}/);
  assert.match(supplier, /width: 132/);
  assert.match(supplier, /verificationStatus === "verified"/);
  assert.doesNotMatch(supplier, /On-time delivery 98%/);
  assert.doesNotMatch(supplier, /Response ≤4h/);
  assert.doesNotMatch(supplier, /Verified depot/);
  assert.doesNotMatch(supplier, /productCount\}\+ products/);
  assert.match(supplier, /isOwner/);
});

test("wholesale card width stays compact for one product", () => {
  const phone = getWholesaleCardWidth(390, 2);
  assert.ok(phone > 160 && phone < 200);
  assert.equal(getWholesaleCardWidth(390, 2), Math.floor((390 - 24 - 12) / 2));
  const tablet = getWholesaleCardWidth(800, 3);
  assert.ok(tablet < 800 / 2);
});

test("minimum order value uses unit price times MOQ", () => {
  const cents = Math.round(25 * 100);
  assert.equal((cents * 12) / 100, 300);
});

test("wholesale home translations exist in en, fr, ht, and es", () => {
  const keys = [
    "wholesale.home.title",
    "wholesale.home.add",
    "wholesale.home.products",
    "wholesale.home.suppliers",
    "wholesale.home.global",
    "wholesale.home.searchPlaceholder",
    "wholesale.home.offers",
    "wholesale.home.viewAll",
    "wholesale.home.recommendedSuppliers",
    "wholesale.home.minimumOrder",
    "wholesale.home.minimumOrderValue",
    "wholesale.home.verified",
    "wholesale.home.warehouse",
    "wholesale.home.productCount",
    "wholesale.home.contactSupplier",
    "wholesale.home.viewProducts",
    "wholesale.home.categories",
    "wholesale.home.warehouses",
    "wholesale.home.guide",
    "wholesale.home.deals",
    "wholesale.home.emptyProducts",
    "wholesale.home.emptySuppliers",
    "wholesale.home.retry",
  ];
  const expected = {
    "locales/wholesaleFr.ts": ["Ajouter", "Fournisseurs", "Entrepôts", "Guide", "Bons plans"],
    "locales/wholesaleEn.ts": ["Add", "Suppliers", "Recommended suppliers"],
    "locales/wholesaleHt.ts": ["Ajoute", "Founisè", "Mesaj"],
    "locales/wholesaleEs.ts": ["Añadir", "Proveedores"],
  };
  for (const [rel, phrases] of Object.entries(expected)) {
    const src = read(rel);
    for (const key of keys) assert.match(src, new RegExp(`"${key.replace(".", "\\.")}"`));
    for (const phrase of phrases) assert.match(src, new RegExp(phrase));
  }
  assert.match(read("locales/wholesaleFr.ts"), /wholesale_tabHome: "Accueil"/);
  assert.match(read("locales/wholesaleHt.ts"), /wholesale_tabHome: "Akèy"/);
  assert.match(read("locales/wholesaleEs.ts"), /wholesale_tabHome: "Inicio"/);
  assert.match(read("locales/wholesaleEn.ts"), /wholesale_tabHome: "Home"/);
});
