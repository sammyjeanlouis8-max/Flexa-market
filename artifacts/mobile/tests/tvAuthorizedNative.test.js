const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const tv = fs.readFileSync(path.join(__dirname, "../app/tv.tsx"), "utf8");

assert.match(tv, /from "expo-av"/);
assert.match(tv, /resolvePlayUri/);
assert.match(tv, /isUnauthorizedHost/);
assert.match(tv, /vidsrc\./);
assert.match(tv, /Watch in app/);
assert.doesNotMatch(tv, /In-app TV playback is coming soon/);
assert.doesNotMatch(tv, /Linking\.openURL/);

console.log("tvAuthorizedNative.test.js: ok");
