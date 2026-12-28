import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { findingBlocksRelease } from "./types.mjs";

/**
 * @param {import('./types.mjs').GateFinding[]} findings
 * @param {Set<string>} approvals
 */
export function summarize(findings, approvals) {
  const counts = { PASS: 0, FAIL: 0, MANUAL_REVIEW: 0 };
  const blockers = [];
  for (const f of findings) {
    counts[f.status] = (counts[f.status] || 0) + 1;
    if (findingBlocksRelease(f, approvals)) blockers.push(f);
  }
  const finalStatus = blockers.length ? "BLOCKED" : "READY";
  return { counts, blockers, finalStatus };
}

/**
 * @param {object} report
 */
export function toMarkdown(report) {
  const lines = [];
  lines.push(`# Flexa Release Gate Report`);
  lines.push("");
  lines.push(`**Generated:** ${report.generatedAt}`);
  lines.push(`**Commit:** \`${report.commit || "unknown"}\``);
  lines.push(`**Mode:** \`${report.mode || "release"}\``);
  lines.push(`**Final status:** **${report.finalStatus}**`);
  if (report.note) lines.push(`**Note:** ${report.note}`);
  lines.push("");
  lines.push(`| Status | Count |`);
  lines.push(`|--------|------:|`);
  lines.push(`| PASS | ${report.counts.PASS} |`);
  lines.push(`| FAIL | ${report.counts.FAIL} |`);
  lines.push(`| MANUAL_REVIEW | ${report.counts.MANUAL_REVIEW} |`);
  lines.push("");
  if (report.blockers.length) {
    lines.push(`## Blockers (${report.blockers.length})`);
    lines.push("");
    for (const b of report.blockers) {
      lines.push(`### ${b.id} — ${b.title}`);
      lines.push(`- **Status:** ${b.status} · **Severity:** ${b.severity}`);
      lines.push(`- **Evidence:** ${b.evidence}`);
      if (b.files?.length) lines.push(`- **Files:** ${b.files.map((f) => `\`${f}\``).join(", ")}`);
      if (b.remediation) lines.push(`- **Remediation:** ${b.remediation}`);
      lines.push("");
    }
  }
  lines.push(`## All findings`);
  lines.push("");
  for (const f of report.findings) {
    lines.push(`- **[${f.status}]** \`${f.id}\` (${f.severity}) — ${f.title}`);
  }
  lines.push("");
  lines.push(`## Manual approvals`);
  lines.push("");
  lines.push(
    report.approvals?.length
      ? `Approved ids: ${report.approvals.map((a) => `\`${a}\``).join(", ")}`
      : "None. Set `RELEASE_GATE_APPROVALS=id1,id2` only after human sign-off.",
  );
  lines.push("");
  lines.push(`## Corrections applied this PR`);
  lines.push("");
  for (const c of report.corrections || []) {
    lines.push(`- ${c}`);
  }
  if (!(report.corrections || []).length) lines.push(`- (none listed)`);
  lines.push("");
  return lines.join("\n");
}

export function writeReports(outDir, report) {
  mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, "FLEXA_RELEASE_GATE_REPORT.json");
  const mdPath = path.join(outDir, "FLEXA_RELEASE_GATE_REPORT.md");
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");
  writeFileSync(mdPath, toMarkdown(report));
  return { jsonPath, mdPath };
}
