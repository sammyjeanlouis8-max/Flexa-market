#!/usr/bin/env node
/**
 * Flexa Release Gate — permanent quality / compliance gate.
 *
 *   node scripts/flexa-release-gate/run.mjs
 *   node scripts/flexa-release-gate/run.mjs --out docs/release-gate/reports
 *   RELEASE_GATE_APPROVALS=id1,id2 node scripts/flexa-release-gate/run.mjs
 *
 * Exit 0 = READY, Exit 2 = BLOCKED. Never invents runtime test results.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT } from "./lib/fs.mjs";
import { summarize, writeReports } from "./lib/report.mjs";
import { checkSecrets } from "./checks/secrets.mjs";
import { checkStoreCompliance } from "./checks/store-compliance.mjs";
import { checkMusicAudd } from "./checks/music-audd.mjs";
import { checkMusicArtistAgreement } from "./checks/music-artist-agreement.mjs";
import { checkSecurityInfra } from "./checks/security-infra.mjs";
import { checkWebviewNative } from "./checks/webview-native.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("Usage: node scripts/flexa-release-gate/run.mjs [--mode pr|release] [--out directory]");
  console.log("Production health probing is disabled by default; do not enable it in isolated QA.");
  process.exit(0);
}
function flag(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

const outDir =
  flag("--out") ||
  path.join(REPO_ROOT, "docs/release-gate/reports");

const approvals = new Set(
  String(process.env.RELEASE_GATE_APPROVALS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

/** pr = fail only on FAIL; release = also fail on unapproved critical/high MANUAL_REVIEW */
const mode = String(process.env.RELEASE_GATE_MODE || flag("--mode") || "release").toLowerCase();

function gitCommit() {
  const r = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return (r.stdout || "").trim() || null;
}

function runNodeTest(rel) {
  const abs = path.join(REPO_ROOT, rel);
  const r = spawnSync(process.execPath, ["--test", abs], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return {
    ok: r.status === 0,
    status: r.status,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
  };
}

const staticFindings = [
  ...checkSecrets(),
  ...checkStoreCompliance(),
  ...checkMusicAudd(),
  ...checkMusicArtistAgreement(),
  ...checkSecurityInfra(),
  ...checkWebviewNative(),
];

/** Automated unit evidence — only report what actually ran. */
const unitSpecs = [
  {
    id: "test.music_copyright_gate",
    title: "Unit: musicCopyrightGate semantics",
    rel: "artifacts/api-server/src/tests/musicCopyrightGate.test.ts",
    runner: "vitest",
  },
  {
    id: "test.music_artist_agreement",
    title: "Unit: music artist agreement template v1.0",
    rel: "artifacts/api-server/src/tests/musicArtistAgreement.test.ts",
    runner: "vitest",
  },
  {
    id: "test.release_gate_self",
    title: "Unit: release gate helper tests",
    rel: "scripts/flexa-release-gate/tests/gateHelpers.test.mjs",
    runner: "node",
  },
  {
    id: "test.store_compliance_gaps",
    title: "Unit: native storeComplianceGaps suite",
    rel: "artifacts/mobile/tests/storeComplianceGaps.test.js",
    runner: "node",
  },
];

const testFindings = [];
for (const spec of unitSpecs) {
  if (spec.runner === "node") {
    const result = runNodeTest(spec.rel);
    testFindings.push({
      id: spec.id,
      title: spec.title,
      status: result.ok ? "PASS" : "FAIL",
      severity: result.ok ? "info" : "critical",
      category: "tests",
      evidence: result.ok
        ? `node --test ${spec.rel} exited 0`
        : `node --test ${spec.rel} exited ${result.status}: ${(result.stderr || result.stdout).slice(0, 400)}`,
      files: [spec.rel],
    });
  } else if (spec.runner === "vitest") {
    const winShell = process.platform === "win32";
    const r = spawnSync(
      "pnpm",
      ["--filter", "@workspace/api-server", "exec", "vitest", "run", spec.rel.replace("artifacts/api-server/", ""), "--reporter=dot"],
      { cwd: REPO_ROOT, encoding: "utf8", env: process.env, shell: winShell },
    );
    // If filter/exec fails because deps missing, mark MANUAL_REVIEW rather than invent PASS
    if (r.status === 0) {
      testFindings.push({
        id: spec.id,
        title: spec.title,
        status: "PASS",
        severity: "info",
        category: "tests",
        evidence: `vitest run ${spec.rel} exited 0`,
        files: [spec.rel],
      });
    } else {
      const relFromPkg = spec.rel.replace("artifacts/api-server/", "");
      const fallback = spawnSync(
        "pnpm",
        ["exec", "vitest", "run", relFromPkg, "--reporter=dot"],
        { cwd: path.join(REPO_ROOT, "artifacts/api-server"), encoding: "utf8", env: process.env, shell: winShell },
      );
      const ok = fallback.status === 0;
      const errOut = fallback.stderr || fallback.stdout || r.stderr || r.stdout || fallback.error?.message || r.error?.message || "";
      testFindings.push({
        id: spec.id,
        title: spec.title,
        status: ok ? "PASS" : "FAIL",
        severity: ok ? "info" : "critical",
        category: "tests",
        evidence: ok
          ? `vitest ${relFromPkg} exited 0`
          : `vitest failed (${fallback.status}): ${String(errOut).slice(0, 500)}`,
        files: [spec.rel],
      });
    }
  }
}

const corrections = [
  "Added Flexa Release Gate runner + GitHub Actions workflow (no deploy/OTA).",
  "Added backend-only AudD client + musicCopyrightGate (no-match ≠ ownership).",
  "Blocked admin music bulk approve without rights/copyright clearance.",
  "Added copyright dispute/takedown API + migrations for scans/disputes.",
  "Fixed music_tracks.copyright_status default toward unverified for new rows.",
];

const findings = [...staticFindings, ...testFindings];
const { counts, blockers, finalStatus: releaseStatus } = summarize(findings, approvals);
const failOnly = findings.filter((f) => f.status === "FAIL" && f.blocksRelease !== false);
const finalStatus =
  mode === "pr"
    ? failOnly.length
      ? "BLOCKED"
      : "READY"
    : releaseStatus;

const report = {
  generatedAt: new Date().toISOString(),
  commit: gitCommit(),
  mode,
  finalStatus,
  releaseStatus,
  counts,
  blockers: (mode === "pr" ? failOnly : blockers).map((b) => ({
    id: b.id,
    title: b.title,
    status: b.status,
    severity: b.severity,
    evidence: b.evidence,
    files: b.files || [],
    remediation: b.remediation || null,
  })),
  manualReviewPending: blockers.filter((b) => b.status === "MANUAL_REVIEW"),
  findings,
  approvals: [...approvals],
  corrections,
  policySources: [
    "https://developer.apple.com/app-store/review/guidelines/",
    "https://play.google.com/about/developer-content-policy/",
  ],
  note:
    mode === "pr"
      ? "PR mode: FAIL blocks merge. Critical MANUAL_REVIEW items still listed; full READY required for store/OTA release (RELEASE_GATE_MODE=release)."
      : "Release mode: FAIL or unapproved critical/high MANUAL_REVIEW blocks release.",
};

const { jsonPath, mdPath } = writeReports(outDir, report);
// Also mirror under /opt/cursor/artifacts when present
try {
  writeReports("/opt/cursor/artifacts/release-gate", report);
} catch {
  /* optional */
}

console.log(`Flexa Release Gate: ${finalStatus} (mode=${mode})`);
console.log(`PASS=${counts.PASS} FAIL=${counts.FAIL} MANUAL_REVIEW=${counts.MANUAL_REVIEW}`);
console.log(`Report: ${mdPath}`);
console.log(`JSON:   ${jsonPath}`);
if (report.blockers.length) {
  console.log("Blockers:");
  for (const b of report.blockers) console.log(` - [${b.severity}] ${b.id}: ${b.title}`);
} else if (report.manualReviewPending?.length) {
  console.log("Pending MANUAL_REVIEW (do not approve without evidence):");
  for (const b of report.manualReviewPending) {
    console.log(` - [${b.severity}] ${b.id}: ${b.title}`);
  }
}

process.exit(finalStatus === "READY" ? 0 : 2);
