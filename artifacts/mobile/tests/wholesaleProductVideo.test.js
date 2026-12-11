"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("wholesale products store and play seller videos", () => {
  const routes = fs.readFileSync(
    path.join(__dirname, "../../api-server/src/routes/wholesale.ts"),
    "utf8",
  );
  const schema = fs.readFileSync(
    path.join(__dirname, "../../../lib/db/src/schema/wholesale.ts"),
    "utf8",
  );
  const detail = fs.readFileSync(
    path.join(__dirname, "../app/wholesale/products/[id].tsx"),
    "utf8",
  );
  assert.match(schema, /videos: text\("videos"\)/);
  assert.match(routes, /videos: Array\.isArray\(body\.videos\)/);
  assert.match(routes, /patch\.videos/);
  assert.match(detail, /wholesale-product-video/);
  assert.match(detail, /kind: "video"/);
});
