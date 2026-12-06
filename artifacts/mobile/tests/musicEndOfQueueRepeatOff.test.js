/**
 * Natural end-of-queue must not restart when repeat is off.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const eng = fs.readFileSync(path.join(__dirname, "../lib/musicPlayer.ts"), "utf8");

assert.match(eng, /function queueHasNextAfterCurrent/);
assert.match(eng, /return repeat === "all"/);
assert.match(eng, /async function handleNaturalTrackEnd/);
assert.match(eng, /if \(!hasNext\)/);
assert.match(eng, /await unload\(\)/);
// User Next may wrap; natural end uses wrap:false path via nextInternal(intendsPlay) only when hasNext.
assert.match(eng, /wrap: false/);
assert.doesNotMatch(
  eng.slice(eng.indexOf("async function handleNaturalTrackEnd"), eng.indexOf("function onStatusUpdate")),
  /nextInternal\([^)]*wrap:\s*true/,
);

console.log("musicEndOfQueueRepeatOff.test.js PASS");
