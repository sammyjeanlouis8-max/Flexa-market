#!/usr/bin/env node
/**
 * Refuse OTA publish when native-sensitive inputs changed without a new binary,
 * or when the current fingerprint has no finished EAS build to receive it.
 *
 * Usage:
 *   node scripts/ota-native-compat-gate.mjs [--channel preview|production] [--allow-missing-binary]
 *
 * Env:
 *   EXPO_TOKEN — required to query EAS builds (optional with --allow-missing-binary for dry docs runs)
 *   OTA_BASE_SHA — optional git SHA to diff against (default: origin/main)
 */
import { buildChannel, buildRuntime, matchingBuilds, targetPlatforms } from "./ota-build-match.mjs";
import { verifyLocalAndroidBuild } from "./verify-local-android-aab.mjs";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(mobileDir, "../..");

const args = process.argv.slice(2);
const channel =
  args.includes("--channel") ? args[args.indexOf("--channel") + 1] : "preview";
const allowMissingBinary = args.includes("--allow-missing-binary");
const target = args.includes("--platform") ? args[args.indexOf("--platform") + 1] : "all";
if (!target) throw new Error("Missing OTA platform");
const platforms = targetPlatforms(target);
const localAndroid = args.includes("--verify-local-android-95");
if (localAndroid && (channel !== "production" || target !== "android" || allowMissingBinary)) {
  throw new Error("Verified local Android is restricted to a real Android-only production compatibility check.");
}

const NATIVE_GLOBS = [
  "artifacts/mobile/app.json",
  "artifacts/mobile/eas.json",
  "artifacts/mobile/package.json",
  "artifacts/mobile/plugins/**",
  "artifacts/mobile/modules/**",
  "artifacts/mobile/google-services.json",
  "artifacts/mobile/ios/**",
  "artifacts/mobile/android/**",
  "pnpm-lock.yaml",
];

function run(cmd, argv, opts = {}) {
  const res = spawnSync(cmd, argv, {
    cwd: opts.cwd || mobileDir,
    encoding: "utf8",
    env: process.env,
  });
  if (res.status !== 0) {
    const err = (res.stderr || res.stdout || "").trim();
    throw new Error(`${cmd} ${argv.join(" ")} failed: ${err.slice(0, 800)}`);
  }
  return (res.stdout || "").trim();
}

function gitDiffNative(baseSha) {
  const out = spawnSync(
    "git",
    ["diff", "--name-only", `${baseSha}...HEAD`, "--", ...NATIVE_GLOBS],
    { cwd: repoRoot, encoding: "utf8" },
  );
  if (out.status !== 0) throw new Error("Cannot verify native diff against " + baseSha);
  return (out.stdout || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

function fingerprint(platform) {
  const raw = run("npx", [
    "--no-install",
    "expo-updates",
    "fingerprint:generate",
    "--platform",
    platform,
  ]);
  try {
    const parsed = JSON.parse(raw);
    return parsed.hash || parsed.fingerprintHash || parsed.id || raw;
  } catch {
    // CLI may print hash alone
    const line = raw.split("\n").filter(Boolean).pop();
    return line;
  }
}

console.log(`OTA native compatibility gate (channel=${channel}, platform=${target})`);

const appJson = JSON.parse(readFileSync(path.join(mobileDir, "app.json"), "utf8"));
const policy = appJson.expo?.runtimeVersion?.policy;
if (policy !== "fingerprint") {
  console.error(`runtimeVersion.policy must be fingerprint (got ${policy})`);
  process.exit(1);
}

const baseSha = process.env.OTA_BASE_SHA || "origin/main";
const nativeChanged = gitDiffNative(baseSha);
if (nativeChanged.length) {
  console.error("Native-sensitive paths changed since base — a new binary build is required before OTA:");
  for (const f of nativeChanged) console.error(`  - ${f}`);
  console.error("Do not publish an incompatible JS update. Run EAS Build first, then OTA for JS-only changes.");
  process.exit(2);
}

const fingerprints = {};
try {
  for (const platform of platforms) {
    fingerprints[platform] = fingerprint(platform);
    console.log(`${platform} fingerprint: ${fingerprints[platform]}`);
  }
} catch (e) {
  console.error(String(e.message || e));
  if (allowMissingBinary) {
    console.warn("Fingerprint generation failed; continuing because --allow-missing-binary was set.");
    process.exit(0);
  }
  process.exit(1);
}

if (!process.env.EXPO_TOKEN) {
  if (allowMissingBinary) {
    console.warn("EXPO_TOKEN missing — skipped EAS build compatibility lookup.");
    process.exit(0);
  }
  console.error("EXPO_TOKEN is required to verify a finished binary exists for this fingerprint.");
  process.exit(1);
}

let builds = [];
try {
  const json = run("npx", [
    "--yes",
    "eas-cli@28.5.0",
    "build:list",
    "--non-interactive",
    "--json",
    "--status=finished",
    "--limit=50",
    `--channel=${channel}`,
  ]);
  builds = JSON.parse(json);
  if (!Array.isArray(builds)) throw new Error("Invalid build list");
} catch (e) {
  console.warn(`Could not list EAS builds: ${e.message || e}`);
  if (!allowMissingBinary) process.exit(1);
  process.exit(0);
}

const matches = matchingBuilds(builds, channel, fingerprints, target);
if (localAndroid) {
  // Do not trust the incomplete catalog metadata. Verify the actual, immutable signed AAB.
  const proof = await verifyLocalAndroidBuild({
    buildId: process.env.OTA_ANDROID_LOCAL_BUILD_ID,
    fingerprint: fingerprints.android,
    mobileDir,
  });
  matches[0].build = proof;
}
for (const { platform, hash, build } of matches) {
  if (build) {
    console.log(`Compatible binary found: id=${build.id} platform=${platform} runtimeVersion=${hash} build=${build.appBuildVersion}`);
  } else {
    console.error(`No finished ${platform} build on ${channel} matches ${hash}.`);
    for (const b of builds.filter((item) => item.platform?.toLowerCase() === platform).slice(0, 3)) {
      console.log(`${platform} candidate: id=${b.id} build=${b.appBuildVersion} channel=${buildChannel(b)} runtime=${buildRuntime(b) || "unknown"}`);
    }
  }
}
if (matches.some(({ build }) => !build)) {
  if (allowMissingBinary) console.warn("Dry run only. Compatibility unverified.");
  else process.exit(3);
} else {
  console.log(`All requested platforms have verified compatible binaries (${target}).`);
}
