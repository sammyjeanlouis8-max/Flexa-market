import test from "node:test";
import assert from "node:assert/strict";
import { matchingBuilds } from "../scripts/ota-build-match.mjs";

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
