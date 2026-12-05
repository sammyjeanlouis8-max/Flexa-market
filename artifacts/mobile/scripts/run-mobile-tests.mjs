#!/usr/bin/env node
/**
 * Runs static/unit mobile regression tests that must pass before a release build.
 * Correct obsolete expectations in tests rather than skipping failures.
 */
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobileDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const testsDir = path.join(mobileDir, "tests");

const PREFLIGHT_TESTS = [
  "walletRemovalNative.test.js",
  "permissionsNative.test.js",
  "i18nCoverage.test.js",
  "supportChatNoVoice.test.js",
  "nativePolicy.test.js",
  "criticalNativeDeepLinks.test.js",
  "nativeCartCheckout.test.js",
  "nativeMarketplace.test.js",
  "phase3MigrationInventory.test.js",
  "phase3bWalletAddressesProfileStripe.test.js",
  "phase3cChatNotifications.test.js",
  "phase3aOrdersFavoritesNotifications.test.js",
  "phase3eKycSubscription.test.js",
  "seduireBeautyCategories.test.js",
  "restaurantCheckoutCart.test.js",
  "nativeScreensI18n.test.js",
  "webviewPolicy.test.ts",
];

const available = new Set(readdirSync(testsDir));
const queue = PREFLIGHT_TESTS.filter((name) => available.has(name));
const missing = PREFLIGHT_TESTS.filter((name) => !available.has(name));

if (missing.length) {
  console.warn("Preflight test files missing (skipped):", missing.join(", "));
}

let failed = 0;
for (const name of queue) {
  const file = path.join(testsDir, name);
  const isTs = name.endsWith(".ts");
  const cmd = isTs ? "npx" : "node";
  const args = isTs ? ["--yes", "tsx", file] : [file];
  // Prefer node --test for node:test files
  const usesNodeTest = name.startsWith("phase3") || name.includes("nativeCart") || name.includes("nativeMarket") || name.includes("nativePolicy") || name.includes("Migration") || name.includes("Chat");
  const result = usesNodeTest
    ? spawnSync(process.execPath, ["--test", file], { cwd: mobileDir, encoding: "utf8" })
    : spawnSync(cmd, args, { cwd: mobileDir, encoding: "utf8", shell: false });

  const out = `${result.stdout || ""}${result.stderr || ""}`.trim();
  if (result.status === 0) {
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}`);
    if (out) console.error(out.split("\n").slice(-40).join("\n"));
  }
}

// nativePath unit check
{
  const file = path.join(mobileDir, "lib/nativePath.test.ts");
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", file],
    { cwd: mobileDir, encoding: "utf8" },
  );
  // fallback: try npx tsx
  let ok = result.status === 0;
  let out = `${result.stdout || ""}${result.stderr || ""}`;
  if (!ok) {
    const alt = spawnSync("npx", ["--yes", "tsx", file], {
      cwd: mobileDir,
      encoding: "utf8",
    });
    ok = alt.status === 0;
    out = `${alt.stdout || ""}${alt.stderr || ""}`;
  }
  if (ok) console.log("PASS  lib/nativePath.test.ts");
  else {
    failed += 1;
    console.error("FAIL  lib/nativePath.test.ts");
    console.error(out.split("\n").slice(-30).join("\n"));
  }
}

if (failed > 0) {
  console.error(`\nMobile preflight tests failed: ${failed}`);
  process.exit(1);
}

console.log(`\nMobile preflight tests passed (${queue.length + 1} files).`);
