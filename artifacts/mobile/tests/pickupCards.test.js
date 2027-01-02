"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

// Run the real card components with plain objects in place of native views.
function load(file, imports = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (id) => {
    assert.ok(id in imports, id);
    return imports[id];
  });
  return exports;
}

const jsx = (type, props) => ({ type, ...props });
const imports = {
  react: require("react"),
  "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
  "react-native": { StyleSheet: { create: (s) => s }, Pressable: "Pressable", Text: "Text", View: "View" },
  "@expo/vector-icons": { Feather: "Feather" },
  "@/context/LanguageContext": { useLanguage: () => ({ t: (key) => key }) },
  "@/constants/colors": { default: {} },
  "./pickupState": load("components/orders/pickupState.ts"),
};
const { BuyerPickupCard } = load("components/orders/BuyerPickupCard.tsx", imports);
const { SellerPickupCard } = load("components/orders/SellerPickupCard.tsx", imports);

function nodes(item) {
  if (Array.isArray(item)) return item.flatMap(nodes);
  if (!item || typeof item !== "object") return [];
  return [item, ...nodes(item.children)];
}

for (const [orderStatus, label] of [
  ["completed", "fulfillment.collected"],
  ["collected", "fulfillment.collected"],
  ["delivered", "fulfillment.collected"],
  ["cancelled", "fulfillment.cancelled"],
  ["canceled", "fulfillment.cancelled"],
]) {
  test(orderStatus + " shows only the final pickup status on both cards", () => {
    for (const card of [BuyerPickupCard, SellerPickupCard]) {
      const tree = nodes(card({ orderStatus }));
      assert.ok(tree.some((node) => node.children === label));
      assert.ok(!tree.some((node) => node.type === "Pressable"));
      assert.ok(!tree.some((node) => ["fulfillment.waiting", "fulfillment.ask", "fulfillment.shareHint"].includes(node.children)));
    }
  });
}

for (const [orderStatus, next, sellerLabel] of [
  ["pending", "en_route", "fulfillment.waiting"],
  ["ready_to_ship", "en_route", "fulfillment.waiting"],
  ["en_route", "arrived", "fulfillment.buyerWay"],
  ["arrived", "collected", "fulfillment.buyerHere"],
]) {
  test(orderStatus + " retains chat and advances to " + next, () => {
    const updates = [];
    const buyer = nodes(BuyerPickupCard({ orderStatus, onUpdate: (value) => updates.push(value) }));
    const seller = nodes(SellerPickupCard({ orderStatus }));
    assert.ok(buyer.some((node) => node.testID === "pickup-message-seller"));
    assert.ok(seller.some((node) => node.testID === "seller-pickup-chat"));
    assert.ok(seller.some((node) => node.children === sellerLabel));
    buyer.find((node) => node.testID === "pickup-next").onPress();
    assert.deepEqual(updates, [next]);
  });
}

test("unsupported statuses cannot restart pickup", () => {
  for (const orderStatus of ["return_refunded", "unknown"]) {
    assert.equal(BuyerPickupCard({ orderStatus }), null);
    assert.equal(SellerPickupCard({ orderStatus }), null);
  }
});
