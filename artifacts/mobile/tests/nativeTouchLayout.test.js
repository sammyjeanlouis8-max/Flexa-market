"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file + ".tsx"), "utf8");

function style(file, key) {
  const body = read(file).split("\n  " + key + ": {")[1];
  assert.ok(body, file + " lacks " + key);
  return body.split("}")[0];
}

test("photo removal, follow and quantity controls have independent 48-unit targets", () => {
  for (const [file, key] of [
    ["app/(tabs)/sell", "removeTarget"],
    ["components/media/NativePhotoField", "removeTarget"],
    ["components/seller/ListingEditor", "removeTarget"],
    ["app/videos", "followTarget"],
    ["app/autoparts/cart", "qtyBtn"],
    ["app/autoparts/product/[id]", "qtyBtn"],
    ["app/wholesale/products/[id]", "qtyBtn"],
    ["app/restaurant/cart", "qty"],
    ["components/listing/PremiumListingDetail", "qtyBtn"],
  ]) {
    const body = style(file, key);
    assert.match(body, /width: 48\b/, file);
    assert.match(body, /height: 48\b/, file);
  }
  const video = read("app/videos").split("promo-seller-avatar-")[1].split("promo-follow-icon-")[0];
  assert.match(video, /<\/Pressable>/);
});

test("cart reserves measured footer space and payment labels can grow", () => {
  const cart = read("app/(tabs)/cart");
  assert.match(cart, /setFooterHeight\(Math.ceil\(nativeEvent.layout.height\)\)/);
  assert.match(cart, /paddingBottom: footerHeight/);
  assert.match(style("app/checkout", "payBtn"), /minHeight: 48/);
  assert.doesNotMatch(style("app/checkout", "itemCard"), /flexDirection: "row"/);
});

test("navigation label and unread badge contrast reaches 4.5 against white", () => {
  const tabs = read("app/(tabs)/_layout");
  assert.doesNotMatch(tabs, /tabBarAllowFontScaling: false/);
  for (const pattern of [/tabBarInactiveTintColor: "#([a-f0-9]{6})"/i,
    /tabBarBadgeStyle: \{\s*backgroundColor: "#([a-f0-9]{6})"/i]) {
    const rgb = tabs.match(pattern)[1].match(/../g).map(hex => parseInt(hex, 16) / 255);
    const [r, g, b] = rgb.map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    assert.ok(1.05 / (0.2126*r + 0.7152*g + 0.0722*b + 0.05) >= 4.5);
  }
});
