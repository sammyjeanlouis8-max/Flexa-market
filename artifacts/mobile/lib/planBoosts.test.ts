import assert from "node:assert/strict";
import { planBoosts } from "./planBoosts.ts";

type Item = {
  id: number;
  country?: string | null;
  isBoosted?: boolean;
  title: string;
  hasImg?: boolean;
};

const hasImage = (row: Item) => Boolean(row.hasImg);

function make(id: number, opts: Partial<Item> = {}): Item {
  return {
    id,
    title: `P${id}`,
    country: "Haiti",
    isBoosted: false,
    hasImg: true,
    ...opts,
  };
}

{
  const featured = [
    make(1, { isBoosted: true }),
    make(2, { isBoosted: true }),
    make(3, { isBoosted: true }),
    make(4, { isBoosted: true }),
  ];
  const feed = [
    make(10),
    make(11),
    make(12),
    make(13),
    make(14),
    make(15),
    make(16),
    make(17),
    make(18),
    make(19),
    make(2, { isBoosted: true }), // duplicate of featured
  ];

  const { slides, rows } = planBoosts(featured, feed, "Haiti", hasImage, "2026-03-08");

  assert.ok(slides.length <= 3, "hero max 3");
  assert.ok(slides.every((s) => s.isBoosted === true), "hero only boosted");
  assert.ok(slides.every((s) => s.hasImg), "hero requires image");

  const slideIds = new Set(slides.map((s) => s.id));
  for (const row of rows) {
    assert.ok(!slideIds.has(row.id), "no hero/grid duplicates");
  }

  const ids = rows.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "no feed duplicates");

  // Max ~2 sponsored per 10: every 5th slot starting at 0.
  const window = rows.slice(0, 10);
  const sponsoredInWindow = window.filter((r) => r.isBoosted === true).length;
  assert.ok(sponsoredInWindow <= 2, `expected <=2 sponsored in first 10, got ${sponsoredInWindow}`);

  // Country isolation
  const mixed = planBoosts(
    [make(50, { isBoosted: true, country: "DR" }), make(51, { isBoosted: true, country: "Haiti" })],
    [make(52, { country: "Haiti" })],
    "Haiti",
    hasImage,
    "2026-03-08",
  );
  assert.ok(mixed.slides.every((s) => s.country === "Haiti"));
  assert.ok(mixed.rows.every((r) => r.country === "Haiti"));

  // HT alias must not wipe Haiti listings (native vs web country codes).
  const htAlias = planBoosts(
    [],
    [make(182, { country: "Haiti" }), make(183, { country: "HT" })],
    "HT",
    hasImage,
    "2026-03-08",
  );
  assert.equal(htAlias.rows.length, 2);
  assert.ok(htAlias.rows.some((r) => r.id === 182));

  // Ordinary products never appear as hero slides
  const organicOnly = planBoosts([], [make(70), make(71)], "Haiti", hasImage, "2026-03-08");
  assert.equal(organicOnly.slides.length, 0);

  // Excess campaigns beyond mix slots are not deleted from eligibility —
  // they remain in the paid pool for later pages / dayRotate.
  const manyAds = planBoosts(
    [1, 2, 3, 4, 5, 6].map((id) => make(id, { isBoosted: true })),
    [make(100), make(101)],
    "Haiti",
    hasImage,
    "2026-03-08",
  );
  const adsInRows = manyAds.rows.filter((r) => r.isBoosted === true).length;
  assert.ok(adsInRows <= 2, "density cap held when organic is short");
  assert.ok(manyAds.slides.length + adsInRows < 6, "not all ads forced into one page");

  console.log("planBoosts.test.ts OK");
}
