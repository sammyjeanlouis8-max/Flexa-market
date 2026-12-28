#!/usr/bin/env node
/**
 * Publish an EAS Update to a channel after the native compatibility gate.
 *
 *   node scripts/ota-publish.mjs --channel preview --message "fix: …"
 *   node scripts/ota-publish.mjs --channel production --message "…" --i-approve-production
 *
 * Production requires --i-approve-production (and CI should also require a GitHub Environment approval).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
function flag(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
const channel = flag("--channel");
const platform = args.includes("--platform") ? flag("--platform") : "all";
const localAndroid = args.includes("--verify-local-android-95");
if (!["all", "ios", "android"].includes(platform)) throw new Error("Invalid OTA platform");
if (localAndroid && (channel !== "production" || platform !== "android" || args.includes("--dry-run"))) {
  throw new Error("Local Android verification is available only for a real Android-only production release.");
}
const message = flag("--message") || `OTA ${channel || "?"} ${new Date().toISOString()}`;
const approveProd = args.includes("--i-approve-production");
const dryRun = args.includes("--dry-run");
const skipGate = args.includes("--skip-gate");

if (!channel || !["development", "preview", "production"].includes(channel)) {
  console.error("Usage: node scripts/ota-publish.mjs --channel preview|production|development --message \"…\"");
  process.exit(1);
}
if (channel === "production" && !approveProd) {
  console.error("Refusing production OTA without --i-approve-production.");
  process.exit(1);
}
if (!process.env.EXPO_TOKEN && !dryRun) {
  console.error("EXPO_TOKEN is required.");
  process.exit(1);
}

function run(cmd, argv) {
  console.log(`$ ${cmd} ${argv.join(" ")}`);
  const res = spawnSync(cmd, argv, { cwd: mobileDir, stdio: "inherit", env: process.env });
  if (res.status !== 0) process.exit(res.status || 1);
}

if (!skipGate || channel === "production") {
  run("node", [
    "scripts/ota-native-compat-gate.mjs",
    "--channel",
    channel,
    "--platform", platform,
    ...(localAndroid ? ["--verify-local-android-95"] : []),
    ...(dryRun ? ["--allow-missing-binary"] : []),
  ]);
}

if (dryRun) {
  console.log(`[dry-run] would publish to channel=${channel} platform=${platform} message=${message}`);
  process.exit(0);
}

run("npx", [
  "--yes",
  "eas-cli@28.5.0",
  "update",
  "--channel",
  channel,
  "--platform", platform,
  ...(channel === "production" ? ["--environment", "production"] : []),
  "--message",
  message,
  "--non-interactive",
]);

console.log(`Published OTA to channel=${channel} platform=${platform}`);
