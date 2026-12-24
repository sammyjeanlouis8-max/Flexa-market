import test from "node:test";
import assert from "node:assert/strict";
import { matchingBuilds, targetPlatforms } from "../scripts/ota-build-match.mjs";

const hashes = { ios: "a".repeat(40), android: "b".repeat(40) };
const ios = { platform: "IOS", channel: "production", status: "FINISHED", runtimeVersion: hashes.ios };
const android = { ...ios, platform: "ANDROID", runtimeVersion: hashes.android };
const ready = (...rows) => matchingBuilds(rows, "production", hashes).every((m) => m.build);

test("both finished platform and channel matches are required", () => {
  assert.ok(ready(ios, android));
  assert.ok(!ready(ios));
  assert.ok(!ready(android));
  assert.ok(!ready(ios, { ...android, channel: "preview" }));
  assert.ok(!ready(ios, { ...android, status: "ERRORED" }));
  assert.ok(!ready(ios, { ...android, runtimeVersion: hashes.ios }));
});
test("a declared runtime takes precedence over a fingerprint or version number", () => {
  const fingerprint = { hash: hashes.ios };
  assert.ok(!ready({ ...ios, runtimeVersion: null, fingerprint }, android));
  assert.ok(!ready({ ...ios, runtimeVersion: "1.0.1", fingerprint }, android));
  assert.ok(!ready({ ...ios, runtimeVersion: null, appVersion: hashes.ios }, android));
  assert.throws(() => matchingBuilds([], "production", { ios: undefined }));
});

test("EAS build:list nested fields identify the actual update targets", () => {
  const row = (platform, version) => ({
    platform, runtime: { version }, status: "FINISHED", updateChannel: { name: "production" },
  });
  const apple = row("IOS", hashes.ios);
  const google = row("ANDROID", hashes.android);
  assert.ok(ready(apple, google));
  assert.ok(!ready({ ...ios, ...row("IOS", "old") }, google));
  assert.ok(!ready(apple, { ...android, ...google, updateChannel: { name: "preview" } }));
});

test("explicit platform targeting keeps the other platform outside the release", () => {
  assert.deepEqual(targetPlatforms(), ["ios", "android"]);
  assert.deepEqual(targetPlatforms("ios"), ["ios"]);
  assert.throws(() => targetPlatforms("web"));
  assert.ok(matchingBuilds([ios], "production", { ios: hashes.ios }, "ios")[0].build);
  assert.ok(!matchingBuilds([ios], "production", { android: hashes.android }, "android")[0].build);
  assert.ok(matchingBuilds([android], "production", { android: hashes.android }, "android")[0].build);
  assert.throws(() => matchingBuilds([ios], "production", {}, "android"));
});

import { BUILD_95, checkedUrl, validateLocalBuildMetadata } from "../scripts/verify-local-android-aab.mjs";

test("local build qualification requires approved artifact fingerprint, ID, state and platform", () => {
  const id = "12345678-1234-1234-1234-123456789abc";
  const link = "https://expo.dev/artifacts/eas/example.aab";
  const b = { id, platform: "ANDROID", status: "FINISHED", fingerprint: { hash: BUILD_95.runtime },
    artifacts: { applicationArchiveUrl: link } };
  assert.equal(validateLocalBuildMetadata(b, id, BUILD_95.runtime), link);
  assert.throws(() => validateLocalBuildMetadata(b, undefined, BUILD_95.runtime));
  assert.throws(() => validateLocalBuildMetadata(b, id, hashes.android));
  assert.throws(() => validateLocalBuildMetadata({ ...b, id: "other" }, id, BUILD_95.runtime));
  assert.throws(() => validateLocalBuildMetadata({ ...b, platform: "IOS" }, id, BUILD_95.runtime));
  assert.throws(() => validateLocalBuildMetadata({ ...b, status: "ERRORED" }, id, BUILD_95.runtime));
  assert.throws(() => validateLocalBuildMetadata({ ...b, channel: "preview" }, id, BUILD_95.runtime));
  assert.throws(() => validateLocalBuildMetadata({ ...b, runtimeVersion: "1.0.1" }, id, BUILD_95.runtime));
  assert.throws(() => validateLocalBuildMetadata({ ...b, fingerprint: { hash: hashes.android } }, id, BUILD_95.runtime));
  assert.throws(() => validateLocalBuildMetadata({ ...b, artifacts: {} }, id, BUILD_95.runtime));
});

test("downloads reject userinfo, cleartext, lookalike domains and non-Expo origins", () => {
  assert.ok(checkedUrl("https://expo.dev/artifacts/eas/example.aab", "artifact"));
  for (const url of ["http://expo.dev/aab", "https://expo.dev.evil.test/x", "https://u:p@expo.dev/x", "https://example.com/x", "https://expo.dev:444/x"]) {
    assert.throws(() => checkedUrl(url, "artifact"));
  }
});
