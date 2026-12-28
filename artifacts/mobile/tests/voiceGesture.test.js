const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../lib/voiceGesture.ts"), "utf8");
const mod = { exports: {} };
new Function("exports", "module", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod.exports, mod);
const { classifyVoiceDrag, voiceReleaseAction } = mod.exports;
test("a small accidental movement does not cancel or lock", () => {
  assert.equal(classifyVoiceDrag(-20, -20), "hold");
  assert.equal(classifyVoiceDrag(90, 90), "hold");
});
test("left cancel and upward lock follow the dominant direction", () => {
  assert.equal(classifyVoiceDrag(-85, -70), "cancel");
  assert.equal(classifyVoiceDrag(-80, -100), "lock");
  assert.equal(classifyVoiceDrag(0, -65), "lock");
});
test("tap enables hands-free recording; held release sends", () => {
  assert.equal(voiceReleaseAction(120), "lock");
  assert.equal(voiceReleaseAction(250), "send");
  assert.equal(voiceReleaseAction(1500), "send");
});
