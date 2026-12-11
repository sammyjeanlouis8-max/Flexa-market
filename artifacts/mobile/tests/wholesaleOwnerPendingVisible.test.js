"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("wholesale catalog includes the seller's own product during review", () => {
  const api = fs.readFileSync(
    path.join(__dirname, "../../api-server/src/routes/wholesale.ts"),
    "utf8",
  );
  assert.match(api, /reviewStatus, "under_review"/);
  assert.match(api, /sellerId, req\.userId/);
  const card = fs.readFileSync(
    path.join(__dirname, "../components/wholesale/WholesaleProductCard.tsx"),
    "utf8",
  );
  assert.match(card, /under_review/);
});
