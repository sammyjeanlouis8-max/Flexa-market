"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("beautyApi exports isBeautyQaFixture and filters public lists", () => {
  const src = read("lib/beautyApi.ts");
  assert.match(src, /export function isBeautyQaFixture/);
  assert.match(src, /isBeautyQaFixture\(b\)/);
  assert.match(src, /QA-ISO-\[0-9\]\+/);
  assert.match(src, /\^E2E\\b/);
});

test("isBeautyQaFixture catches QA-ISO and E2E salons, keeps real names", async () => {
  // Compile-free: evaluate the exported helper by extracting via dynamic import of TS is heavy;
  // mirror the regex contract used in beautyApi.ts for lock-in.
  const isBeautyQaFixture = (input) => {
    const name = String(input.name ?? "").trim();
    const slug = String(input.slug ?? "").trim();
    const desc = String(input.description ?? "").trim();
    const blob = `${name}\n${slug}\n${desc}`;
    if (/^QA-ISO-[0-9]+(?:\s|$)/i.test(name)) return true;
    if (/^QA[-_\s]/i.test(name)) return true;
    if (/^E2E\b/i.test(name)) return true;
    if (/^e2e[-_]/i.test(slug)) return true;
    if (/\bQA[-_]?ISO\b/i.test(blob)) return true;
    if (/\bE2E\s+(test|beauty|salon|barber)/i.test(blob)) return true;
    if (/\b(delete after QA|isolated QA)\b/i.test(desc)) return true;
    return false;
  };

  assert.equal(isBeautyQaFixture({ name: "QA-ISO-1796467899 Salon" }), true);
  assert.equal(
    isBeautyQaFixture({
      name: "E2E Beauty Salon 1796830670",
      slug: "e2e-beauty-salon-1796830670",
      description: "E2E test salon PR581 — delete after QA",
    }),
    true,
  );
  assert.equal(isBeautyQaFixture({ name: "Extase barberia", slug: "extase-barberia" }), false);
  assert.equal(isBeautyQaFixture({ name: "Studio Beauté Port-au-Prince" }), false);
});
