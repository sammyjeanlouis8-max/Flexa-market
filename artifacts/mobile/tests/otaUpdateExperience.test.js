"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("OTA bootstrap uses premium modal instead of system Alert", () => {
  const boot = read("components/OtaUpdateBootstrap.tsx");
  assert.match(boot, /OtaUpdateModal/);
  assert.match(boot, /OtaSuccessToast/);
  assert.equal(/\bAlert\.alert\b/.test(boot), false);
  assert.match(boot, /isOtaUnsafePathname|isOtaBusy/);
  assert.match(boot, /dismissOtaPromptForSession/);
  assert.match(boot, /setPhase\("preparing"\)/);
  // Foreground retry + auto-apply (no tap required when safe)
  assert.match(boot, /AppState\.addEventListener/);
  assert.match(boot, /reloadToApplyOta|applyNow/);
  assert.match(boot, /syncOnce/);
});

test("OTA unsafe paths do not block Home via loose /identity substring", () => {
  const gate = read("lib/otaBusyGate.ts");
  assert.match(gate, /\/restaurant\/owner\/identity/);
  assert.equal(gate.includes('"/identity"'), false);
});

test("OTA modal has Flexa branding + Update now / Not now", () => {
  const modal = read("components/ota/OtaUpdateModal.tsx");
  assert.match(modal, /icon\.png/);
  assert.match(modal, /flexaGreen|colors\.flexaGreen/);
  assert.match(modal, /ota_updateNow|Update now/);
  assert.match(modal, /ota_notNow|Not now/);
  assert.match(modal, /Flexa Market/);
  assert.match(modal, /ota_preparing|Preparing your update/);
  assert.match(modal, /useTheme/);
  assert.match(modal, /useSafeAreaInsets/);
});

test("OTA busy gate and session prefs exist", () => {
  const gate = read("lib/otaBusyGate.ts");
  const prefs = read("lib/otaSessionPrefs.ts");
  assert.match(gate, /beginOtaBusy/);
  assert.match(gate, /voice_recording/);
  assert.match(gate, /checkout/);
  assert.match(prefs, /extractVerifiedReleaseNotes/);
  assert.match(prefs, /dismissOtaPromptForSession/);
});

test("voice recorder registers OTA busy during recording", () => {
  const voice = read("lib/voiceRecorder.ts");
  assert.match(voice, /beginOtaBusy\("voice_recording"\)/);
  assert.match(voice, /endOtaBusy\("voice_recording"\)/);
});

test("OTA i18n keys present in EN/FR/ES/HT", () => {
  for (const loc of ["extraEn", "extraFr", "extraEs", "extraHt"]) {
    const src = read(`locales/${loc}.ts`);
    assert.match(src, /ota_updateAvailableTitle/);
    assert.match(src, /ota_updateNow/);
    assert.match(src, /ota_notNow/);
    assert.match(src, /ota_preparing/);
    assert.match(src, /ota_upToDate/);
  }
});

test("otaUpdates helpers preserved (no duplicate system)", () => {
  const ota = read("lib/otaUpdates.ts");
  assert.match(ota, /checkForUpdateAsync/);
  assert.match(ota, /fetchUpdateAsync/);
  assert.match(ota, /reloadAsync/);
  assert.match(ota, /rollbackToEmbeddedUpdate/);
});
