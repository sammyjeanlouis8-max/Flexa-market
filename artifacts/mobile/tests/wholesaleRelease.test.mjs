import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getWholesaleCardWidth, wholesaleHomeColumns, WHOLESALE_UI as ui } from "../lib/wholesaleHomeLayout.ts";
import { WHOLESALE_EN as en } from "../locales/wholesaleEn.ts";
import { WHOLESALE_ES as es } from "../locales/wholesaleEs.ts";
import { WHOLESALE_HT as ht } from "../locales/wholesaleHt.ts";
import { WHOLESALE_FR as fr } from "../locales/wholesaleFr.ts";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");

test("square native catalog cards fit the measured viewport and scaled text grid", () => {
  assert.equal(ui.imageAspectRatio, 1);
  assert.equal(wholesaleHomeColumns(430), 2);
  for (const width of [280, 320, 360, 375, 390, 430, 600, 768, 932, 1024, 1366]) {
    for (const scale of [1, 1.2, 1.5, 2]) {
      const count = wholesaleHomeColumns(width / Math.max(1, scale / 1.2));
      const card = getWholesaleCardWidth(width, count);
      assert.ok(card > 0);
      assert.ok(card * count + (count - 1) * ui.cardGap + 2 * ui.horizontalPadding <= width);
    }
  }
});

test("all four languages cover the Wholesale dictionaries and core native screen keys", () => {
  const keys = new Set(Object.keys(en));
  for (const screen of ["app/wholesale/index", "app/wholesale/products/[id]", "app/wholesale/seller/index",
    "components/wholesale/WholesaleShell", "components/wholesale/WholesaleProductCard"]) {
    for (const [, key] of read(screen + ".tsx").matchAll(/\bt\("(wholesale[^"]+)"/g)) keys.add(key);
  }
  for (const locale of [en, fr, ht, es]) {
    for (const key of keys) assert.ok(locale[key]?.trim() && locale[key] !== key, key);
  }
});

test("Expo config blocks overlay and broad media access and keeps store and preview separate", () => {
  const app = JSON.parse(read("app.json")).expo;
  const { build } = JSON.parse(read("eas.json"));
  for (const permission of ["SYSTEM_ALERT_WINDOW", "READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", "MANAGE_EXTERNAL_STORAGE"]) {
    assert.ok(app.android.blockedPermissions.includes("android.permission." + permission));
  }
  assert.equal(app.runtimeVersion.policy, "fingerprint");
  assert.equal(build.production.channel, "production");
  assert.equal(build["preview-testflight"].channel, "preview");
});
