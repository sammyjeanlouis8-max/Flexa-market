const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");

test("wholesale image root-cause doc exists and records DB association verdict", () => {
  const p = path.join(__dirname, "../../../docs/qa/native-244-screen-audit/WHOLESALE_IMAGE_ROOT_CAUSE.md");
  assert.ok(fs.existsSync(p));
  const md = fs.readFileSync(p, "utf8");
  assert.match(md, /Incorrect database associations/i);
  assert.match(md, /Not native image-fallback/i);
  assert.match(md, /archived/i);
});

test("wholesale hub still renders images[0] directly (no silent remap)", () => {
  const hub = fs.readFileSync(path.join(__dirname, "../app/wholesale/index.tsx"), "utf8");
  const card = fs.readFileSync(
    path.join(__dirname, "../components/wholesale/WholesaleProductCard.tsx"),
    "utf8",
  );
  // Ultra Pro Max hub delegates thumbnails to WholesaleProductCard (images[0]).
  assert.ok(
    /p\.images\?\.\[0\]/.test(hub) || /product\.images\?\.\[0\]/.test(card),
    "hub or product card must render images[0] directly",
  );
  assert.match(hub, /WholesaleProductCard/);
  assert.equal(/Math\.random|placeholder.*playstation|fallbackImage/i.test(hub + card), false);
});
