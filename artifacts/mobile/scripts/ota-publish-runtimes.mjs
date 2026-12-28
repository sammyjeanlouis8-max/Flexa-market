#!/usr/bin/env node
/**
 * Publish the same JS bundle to multiple runtimeVersion hashes on one channel.
 * Needed when TestFlight / preview binaries span several fingerprint generations.
 *
 *   node scripts/ota-publish-runtimes.mjs --channel preview --message "…" --runtimes a,b,c
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");
const appJsonPath = path.join(mobileDir, "app.json");

const args = process.argv.slice(2);
function flag(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

const channel = flag("--channel") || "preview";
const message = flag("--message") || `OTA multi-runtime ${new Date().toISOString()}`;
const platform = flag("--platform") || "all";
const runtimes = String(flag("--runtimes") || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

if (!runtimes.length) {
  console.error("Usage: node scripts/ota-publish-runtimes.mjs --channel preview --runtimes hash1,hash2 --message \"…\"");
  process.exit(1);
}
if (!process.env.EXPO_TOKEN) {
  console.error("EXPO_TOKEN is required.");
  process.exit(1);
}

const original = readFileSync(appJsonPath, "utf8");
const parsed = JSON.parse(original);
const originalRuntime = parsed.expo.runtimeVersion;

function run(cmd, argv) {
  console.log(`$ ${cmd} ${argv.join(" ")}`);
  const res = spawnSync(cmd, argv, { cwd: mobileDir, stdio: "inherit", env: process.env });
  if (res.status !== 0) process.exit(res.status || 1);
}

function restore() {
  writeFileSync(appJsonPath, original);
}

process.on("exit", restore);
process.on("SIGINT", () => {
  restore();
  process.exit(130);
});

try {
  for (const runtime of runtimes) {
    console.log(`\n=== Publishing channel=${channel} runtimeVersion=${runtime} ===`);
    parsed.expo.runtimeVersion = runtime;
    writeFileSync(appJsonPath, `${JSON.stringify(parsed, null, 2)}\n`);
    const updateArgs = [
      "eas-cli",
      "update",
      "--channel",
      channel,
      "--message",
      `${message} [rv=${runtime.slice(0, 8)}]`,
      "--non-interactive",
    ];
    if (platform === "ios" || platform === "android") {
      updateArgs.push("--platform", platform);
    }
    run("npx", updateArgs);
  }
} finally {
  parsed.expo.runtimeVersion = originalRuntime;
  writeFileSync(appJsonPath, original.endsWith("\n") ? original : `${original}\n`);
  console.log("Restored app.json runtimeVersion policy.");
}

console.log(`Published OTA to channel=${channel} for ${runtimes.length} runtime(s).`);
