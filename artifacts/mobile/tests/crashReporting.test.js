const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (p) => fs.readFileSync(path.resolve(__dirname, "..", p), "utf8");

describe("crash reporting", () => {
  const src = read("lib/crashReporting.ts");
  it("is DSN-gated, lazy and PII-free", () => {
    assert.match(src, /EXPO_PUBLIC_SENTRY_DSN/);
    assert.match(src, /require\("@sentry\/react-native"\)/);
    assert.doesNotMatch(src, /^import .* from "@sentry/m);
    assert.match(src, /sendDefaultPii: false/);
    assert.match(src, /authorization\|cookie/i);
  });
  it("is initialised in the root layout and fed by ErrorBoundary", () => {
    assert.match(read("app/_layout.tsx"), /initCrashReporting\(\);/);
    assert.match(read("components/ErrorBoundary.tsx"), /reportError\(error/);
  });
  it("ships the DSN for release builds only", () => {
    const eas = JSON.parse(read("eas.json")).build;
    assert.ok(eas.production.env.EXPO_PUBLIC_SENTRY_DSN);
    assert.equal(eas.development.env.EXPO_PUBLIC_SENTRY_DSN, undefined);
  });
});
