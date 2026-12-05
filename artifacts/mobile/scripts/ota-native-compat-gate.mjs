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
import { execFileSync, spawnSync } from "node:child_process";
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

const NATIVE_GLOBS = [
  "artifacts/mobile/app.json",
  "artifacts/mobile/eas.json",
  "artifacts/mobile/fingerprint.config.js",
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
  if (out.status !== 0) return [];
  return (out.stdout || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

function fingerprint(platform) {
  const raw = run("npx", [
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

console.log(`OTA native compatibility gate (channel=${channel})`);

const appJson = JSON.parse(readFileSync(path.join(mobileDir, "app.json"), "utf8"));
const policy = appJson.expo?.runtimeVersion?.policy;
if (policy !== "fingerprint") {
  console.error(`runtimeVersion.policy must be fingerprint (got ${policy})`);
  process.exit(1);
}

const baseSha = process.env.OTA_BASE_SHA || "origin/main";
let nativeChanged = [];
try {
  nativeChanged = gitDiffNative(baseSha);
} catch {
  nativeChanged = [];
}

let iosFp;
let androidFp;
try {
  iosFp = fingerprint("ios");
  androidFp = fingerprint("android");
  console.log(`iOS fingerprint: ${iosFp}`);
  console.log(`Android fingerprint: ${androidFp}`);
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
  // eas-cli build:list --json prints warnings to stderr; stdout is JSON only when quiet enough.
  const json = run("npx", [
    "eas-cli",
    "build:list",
    "--json",
    "--status=finished",
    "--limit=20",
    `--channel=${channel}`,
  ]);
  // Strip any leading non-JSON noise
  const start = json.indexOf("[");
  builds = JSON.parse(start >= 0 ? json.slice(start) : json);
  if (!Array.isArray(builds)) builds = [];
} catch (e) {
  console.warn(`Could not list EAS builds: ${e.message || e}`);
  if (!allowMissingBinary) process.exit(1);
  process.exit(0);
}

const fps = new Set([iosFp, androidFp].filter(Boolean));
const match = builds.find((b) => {
  const rv =
    b.runtimeVersion ||
    b?.runtime?.version ||
    (b.fingerprint && b.fingerprint.hash) ||
    "";
  return fps.has(String(rv));
});

if (!match) {
  if (nativeChanged.length) {
    console.error("Native-sensitive paths changed since base — a new binary build is required before OTA:");
    for (const f of nativeChanged) console.error(`  - ${f}`);
  }
  console.error(
    `No finished EAS build on channel "${channel}" matches the current fingerprint(s).`,
  );
  console.error(
    "Installed store/TestFlight binaries built with runtimeVersion policy=appVersion will NOT receive fingerprint OTAs.",
  );
  console.error(
    "Ship one new iOS + Android binary (preview-testflight or production profile) to activate OTA, then re-run publish.",
  );
  if (allowMissingBinary) {
    console.warn("Continuing due to --allow-missing-binary (documentation / dry-run only).");
    process.exit(0);
  }
  process.exit(nativeChanged.length ? 2 : 3);
}

if (nativeChanged.length) {
  console.warn(
    "Native-sensitive paths differ from base, but a finished binary already matches this fingerprint — OTA is allowed:",
  );
  for (const f of nativeChanged) console.warn(`  - ${f}`);
}

console.log(
  `Compatible binary found: id=${match.id} platform=${match.platform} runtimeVersion=${match.runtimeVersion || match?.runtime?.version || match?.fingerprint?.hash}`,
);
console.log("OTA publish may proceed for JS-only changes.");
