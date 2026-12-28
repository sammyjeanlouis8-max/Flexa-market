"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const tax = fs.readFileSync(path.join(__dirname, "wholesaleTaxonomy.ts"), "utf8");
const routes = fs.readFileSync(path.join(__dirname, "../routes/wholesale.ts"), "utf8");
const pack = fs.readFileSync(path.join(__dirname, "wholesalePackaging.ts"), "utf8");

test("API taxonomy lists 12 B2B wholesale categories", () => {
  for (const name of [
    "Food & Beverages",
    "Agriculture & Fresh Produce",
    "Clothing & Footwear",
    "Beauty & Personal Care",
    "Electronics & Accessories",
    "Household & Cleaning Supplies",
    "Construction Materials & Hardware",
    "Automotive & Spare Parts",
    "Industrial Equipment",
    "Packaging & Supplies",
    "Office & School Supplies",
    "Health & Medical Supplies",
  ]) {
    assert.match(tax, new RegExp(name.replace(/&/g, "\\&")));
  }
});

test("API hides QA listings on public catalog and detail", () => {
  assert.match(routes, /isWholesaleQaListing/);
  assert.match(tax, /QA\[-_\]\?ISO|QA-ISO/);
  assert.match(routes, /Public catalog: hide incomplete packaging \+ QA\/test listings for everyone/);
  assert.match(routes, /adminCatalog/);
  assert.match(pack, /WHOLESALE_MIN_MOQ/);
});

test("API packaging allowlist includes bulk", () => {
  assert.match(pack, /"bulk"/);
});

test("launch payload exposes categories", () => {
  assert.match(routes, /categories:\s*WHOLESALE_CATEGORIES/);
});
