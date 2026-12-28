"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("autoparts registration uses NativePhotoField (no WebView) for cover/logo/gallery", () => {
  const register = read("app/autoparts/register.tsx");
  assert.match(register, /NativePhotoField/);
  assert.match(register, /autoparts-register-cover/);
  assert.match(register, /autoparts-register-logo/);
  assert.match(register, /autoparts-register-gallery/);
  assert.match(register, /aspect=\{\[16,\s*9\]\}/);
  assert.match(register, /aspect=\{\[1,\s*1\]\}/);
  assert.match(register, /variant="wide"/);
  assert.match(register, /variant="circle"/);
  assert.match(register, /AsyncStorage/);
  assert.match(register, /DRAFT_KEY|flexa_autoparts_store_registration_draft/);
  assert.match(register, /useCurrentLocation|expo-location/);
  assert.match(register, /streetAddress|email|hours|docsPrivateKeys|termsAccepted/);
  assert.match(register, /updateMyAutopartsStore|submitMyAutopartsStore/);
  assert.equal(/from\s+["']react-native-webview["']|<\s*WebView\b/.test(register), false);
  assert.equal(/input\s+type=["']file["']|<input\b/.test(register), false);
});

test("autoparts public store screens display cover, logo, and gallery", () => {
  const detail = read("app/autoparts/[id].tsx");
  const stores = read("app/autoparts/stores.tsx");
  assert.match(detail, /coverUrl/);
  assert.match(detail, /logoUrl/);
  assert.match(detail, /photos/);
  assert.match(detail, /autoparts-store-cover/);
  assert.match(detail, /autoparts-store-logo/);
  assert.match(detail, /autoparts-store-gallery/);
  assert.match(stores, /logoUrl/);
  assert.match(stores, /borderRadius:\s*26|circular|logoWrap/);
});

test("NativePhotoField supports circle and wide variants for store branding", () => {
  const field = read("components/media/NativePhotoField.tsx");
  assert.match(field, /variant\?:\s*"default"\s*\|\s*"circle"\s*\|\s*"wide"/);
  assert.match(field, /thumbCircle|addCircle/);
  assert.match(field, /thumbWide|addWide|aspectRatio:\s*16\s*\/\s*9/);
});

test("i18n includes autoparts registration media keys in en/ht/fr/es", () => {
  const locales = ["locales/extraEn.ts", "locales/extraHt.ts", "locales/extraFr.ts", "locales/extraEs.ts"].map(read);
  for (const key of [
    "autoparts_coverPhoto",
    "autoparts_storeLogo",
    "autoparts_storeGallery",
    "autoparts_useCurrentLocation",
    "autoparts_businessLicenseOptional",
    "autoparts_editStore",
  ]) {
    const hits = locales.filter((src) => new RegExp(`${key}\\s*:`).test(src)).length;
    assert.ok(hits >= 4, `${key} should appear in en/ht/fr/es extras (found ${hits})`);
  }
});

test("store logo, cover and gallery open native picker directly, without legacy crop", () => {
  const register = read("app/autoparts/register.tsx");
  for (const kind of ["logo", "cover", "gallery"]) {
    const fields = [...register.matchAll(/<NativePhotoField\b[\s\S]*?\/>/g)].map(m => m[0]);
    const field = fields.find(f => f.includes(`testID="autoparts-register-${kind}"`));
    assert.ok(field, kind);
    assert.match(field, /\bgalleryOnly\b/, kind);
    assert.doesNotMatch(field, /allowsEditing(?:\s|=\{true\})/, kind);
    assert.match(field, kind === "gallery" ? /max=\{8\}/ : /max=\{1\}/, kind);
    assert.match(field, /onUnfinishedChange=\{/);
  }
  assert.match(register, /if \(brandingUnfinished\) return t\("autoparts_finishPhotoUploads"\)/);
  const field = read("components/media/NativePhotoField.tsx");
  assert.equal([...field.matchAll(/galleryOnly: galleryOnly && !cameraOnly/g)].length, 2);
  const picker = read("lib/nativePhotoPicker.ts");
  assert.match(picker, /if \(options.galleryOnly\) \{[\s\S]*?return pickFromGallery/);
  assert.match(picker, /allowsEditing: !multiple && !!options.allowsEditing/);
  const app = JSON.parse(read("app.json")).expo;
  for (const permission of ["READ_MEDIA_IMAGES", "READ_MEDIA_VIDEO", "READ_EXTERNAL_STORAGE", "MANAGE_EXTERNAL_STORAGE"]) {
    assert.ok(app.android.blockedPermissions.includes("android.permission." + permission));
    assert.ok(!app.android.permissions.includes("android.permission." + permission));
  }
});

function loadPickerForPlatform(os, result) {
  const ts = require("typescript");
  const { outputText } = ts.transpileModule(read("lib/nativePhotoPicker.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const calls = { picker: [], alerts: [], resized: [] };
  const unsupported = () => { throw new Error("Unexpected permission, camera, or upload request"); };
  const modules = {
    "react-native": { Platform: { OS: os }, Alert: { alert: (...args) => calls.alerts.push(args) } },
    "expo-image-picker": {
      launchImageLibraryAsync: async (options) => {
        calls.picker.push(options);
        if (result instanceof Error) throw result;
        return result;
      },
      requestMediaLibraryPermissionsAsync: unsupported,
      requestCameraPermissionsAsync: unsupported,
      launchCameraAsync: unsupported,
    },
    "expo-image-manipulator": {
      SaveFormat: { JPEG: "jpeg" },
      manipulateAsync: async (uri, actions) => {
        calls.resized.push(actions);
        return { uri: uri.replace(/\.heic$/, ".jpg"), width: 1600, height: 800 };
      },
    },
    "./mediaUpload": { uploadLocalFile: unsupported },
  };
  const exports = {};
  new Function("require", "exports", outputText)((name) => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  }, exports);
  return { picker: exports, calls };
}

for (const os of ["ios", "android"]) {
  for (const limit of [1, 8]) {
    test(`${os} branding picker accepts ${limit} image(s) without requesting broad permission`, async () => {
      const assets = Array.from({ length: limit + 1 }, (_, i) => ({
        uri: `file:///photo-${i}.heic`, type: "image", width: 3200, height: 1600,
      }));
      const { picker, calls } = loadPickerForPlatform(os, { canceled: false, assets });
      const photos = await picker.presentPhotoSourceMenu({
        galleryOnly: true, allowsEditing: false,
        multiple: limit > 1, selectionLimit: limit,
      });
      assert.equal(calls.picker.length, 1);
      assert.equal(calls.alerts.length, 0);
      assert.deepEqual(calls.picker[0].mediaTypes, ["images"]);
      assert.equal(calls.picker[0].allowsEditing, false);
      assert.equal(calls.picker[0].allowsMultipleSelection, limit > 1);
      assert.equal(calls.picker[0].selectionLimit, limit);
      assert.equal(calls.picker[0].exif, false);
      assert.equal(photos.length, limit);
      assert.ok(photos.every(p => p.mimeType === "image/jpeg" && p.localUri.endsWith(".jpg")));
      assert.deepEqual(calls.resized[0], [{ resize: { width: 1600 } }]);
    });
  }
  test(`${os} branding picker cancellation and failure settle without selected photos`, async () => {
    for (const result of [{ canceled: true, assets: null }, new Error("Picker unavailable")]) {
      const { picker, calls } = loadPickerForPlatform(os, result);
      assert.deepEqual(await picker.presentPhotoSourceMenu({ galleryOnly: true }), []);
      assert.equal(calls.picker.length, 1);
      assert.equal(calls.alerts.length, result instanceof Error ? 1 : 0);
      assert.equal(calls.resized.length, 0);
    }
  });
}
