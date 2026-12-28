import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const __dirname = dirname(fileURLToPath(import.meta.url));
const register = readFileSync(resolve(__dirname, "Register.tsx"), "utf8");
const detail = readFileSync(resolve(__dirname, "StoreDetail.tsx"), "utf8");
const stores = readFileSync(resolve(__dirname, "Stores.tsx"), "utf8");
const locales = readFileSync(resolve(__dirname, "../../i18n/autopartsLocales.ts"), "utf8");
const api = readFileSync(resolve(__dirname, "../../lib/autopartsApi.ts"), "utf8");
const app = readFileSync(resolve(__dirname, "../../App.tsx"), "utf8");

describe("autoparts website store registration media parity", () => {
  it("wires cover, logo, gallery, GPS, hours, license, and draft persistence", () => {
    assert.match(register, /WasabiPhotoField/);
    assert.match(register, /autoparts-cover-upload/);
    assert.match(register, /autoparts-logo-upload/);
    assert.match(register, /aspect="wide"/);
    assert.match(register, /max-h-\[220px\]/);
    assert.doesNotMatch(register, /aspect-video w-full/);
    assert.match(register, /aspect="circle"/);
    assert.match(register, /flexa_autoparts_store_registration_draft_v1/);
    assert.match(register, /useCurrentLocation/);
    assert.match(register, /docsPrivateKeys/);
    assert.match(register, /businessHours/);
    assert.match(register, /updateMyAutopartsStore/);
    assert.match(register, /submitMyAutopartsStore/);
    assert.match(register, /streetAddress/);
    assert.match(register, /email/);
  });

  it("shows cover, logo, and gallery on public store detail and logos on cards", () => {
    assert.match(detail, /coverUrl/);
    assert.match(detail, /logoUrl/);
    assert.match(detail, /photos/);
    assert.match(detail, /autoparts-store-cover/);
    assert.match(detail, /autoparts-store-gallery/);
    assert.match(stores, /logoUrl/);
    assert.match(stores, /rounded-full/);
  });

  it("exposes edit-store route and client update helpers", () => {
    assert.match(app, /\/autoparts\/merchant\/edit/);
    assert.match(api, /updateMyAutopartsStore/);
    assert.match(api, /submitMyAutopartsStore/);
    assert.match(api, /photos/);
  });

  it("includes EN/FR/HT/ES registration media copy", () => {
    for (const key of [
      "coverPhoto:",
      "storeLogo:",
      "storeGallery:",
      "useCurrentLocation:",
      "businessLicenseOptional:",
      "editStore:",
    ]) {
      const matches = locales.match(new RegExp(key.replace(":", "\\s*:"), "g")) || [];
      assert.ok(matches.length >= 4, `${key} expected >=4 locales, found ${matches.length}`);
    }
  });
});
