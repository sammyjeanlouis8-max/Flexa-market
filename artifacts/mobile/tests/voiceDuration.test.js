const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");
test("duration decoder deduplicates, serializes, releases audio, caches success, and retries failures", async () => {
  let loads = 0, inFlight = 0, peak = 0, unloads = 0, recording = false;
  class Sound {
    async loadAsync({uri}, options) {
      assert.equal(options.shouldPlay, false);
      loads++; inFlight++; peak = Math.max(peak, inFlight);
      await new Promise(resolve => setImmediate(resolve));
      if (uri === "bad") throw new Error("network");
      return {isLoaded: true, durationMillis: uri === "second" ? 3500 : 1900};
    }
    async unloadAsync() { unloads++; inFlight--; }
  }
  const source = fs.readFileSync(path.join(__dirname, "../lib/voiceDuration.ts"), "utf8");
  const mod = { exports: {} };
  new Function("require", "exports", "module", ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(
    name => name === "expo-av" ? { Audio: { Sound } } : { isVoiceRecordingActive: () => recording }, mod.exports, mod
  );
  const duration = mod.exports.getVoiceDuration;
  assert.deepEqual(await Promise.all([duration("first"), duration("first"), duration("second")]), [1900,1900,3500]);
  assert.equal(peak, 1); assert.equal(loads, 2); assert.equal(unloads, 2);
  assert.equal(await duration("first"), 1900); assert.equal(loads, 2);
  assert.equal(await duration("bad"), 0); assert.equal(await duration("bad"), 0);
  assert.equal(loads, 4); assert.equal(unloads, 4);
  recording = true;
  assert.equal(await duration("during-record"), 0); assert.equal(loads, 4);
});
