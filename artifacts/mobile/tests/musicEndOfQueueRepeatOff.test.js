/**
 * Natural track end must keep listening when playback intent is set
 * (advance + wrap). Silence only when the user already cleared intent.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const eng = fs.readFileSync(path.join(__dirname, "../lib/musicPlayer.ts"), "utf8");

assert.match(eng, /function queueHasNextAfterCurrent/);
assert.match(eng, /playbackIntent && queue\.length > 0/);
assert.match(eng, /async function handleNaturalTrackEnd/);
assert.match(eng, /wrap: true/);
assert.match(
  eng.slice(eng.indexOf("async function handleNaturalTrackEnd"), eng.indexOf("function onStatusUpdate")),
  /nextInternal\(true,\s*\{\s*wrap:\s*true/,
);
assert.match(eng, /scheduleInterruptResumeRetries/);
assert.match(eng, /Default "all"/);

console.log("musicEndOfQueueRepeatOff.test.js PASS");
