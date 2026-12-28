import { readText, walkFiles } from "../lib/fs.mjs";

/** High-confidence secret patterns — must never appear as literal values in source. */
const PATTERNS = [
  {
    id: "stripe_live_sk",
    re: /\bsk_live_[0-9a-zA-Z]{16,}\b/,
    title: "Stripe live secret key committed",
    severity: "critical",
  },
  {
    id: "stripe_test_sk_literal",
    re: /\bsk_test_[0-9a-zA-Z]{20,}\b/,
    title: "Stripe test secret key literal committed",
    severity: "high",
  },
  {
    id: "aws_access_key",
    re: /\bAKIA[0-9A-Z]{16}\b/,
    title: "AWS-style access key id committed",
    severity: "critical",
  },
  {
    id: "private_key_block",
    re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    title: "Private key PEM block committed",
    severity: "critical",
  },
  {
    id: "github_pat",
    re: /\bghp_[0-9A-Za-z]{20,}\b/,
    title: "GitHub PAT committed",
    severity: "critical",
  },
  {
    id: "audd_client_token",
    re: /audd\.io|api\.audd\.io/,
    title: "AudD host referenced outside api-server",
    severity: "critical",
    onlyOutsideApi: true,
  },
];

const ALLOW_PATH_SNIPPETS = [
  "docs/",
  ".md",
  "SECURE_SECRETS",
  "placeholder",
  "sk_test_...", // UI hint strings
  "tests/",
  "flexa-release-gate/",
];

/**
 * @returns {import('../lib/types.mjs').GateFinding[]}
 */
export function checkSecrets() {
  const findings = [];
  const files = [
    ...walkFiles("artifacts/api-server/src", { extensions: new Set([".ts", ".js", ".mjs", ".json"]) }),
    ...walkFiles("artifacts/mobile", { extensions: new Set([".ts", ".tsx", ".js", ".json"]) }),
    ...walkFiles("artifacts/marketplace/src", { extensions: new Set([".ts", ".tsx", ".js"]) }),
    ...walkFiles("scripts", { extensions: new Set([".ts", ".js", ".mjs"]) }),
  ];

  const hits = [];
  for (const file of files) {
    if (file.includes("node_modules") || file.includes("/dist/")) continue;
    const text = readText(file);
    if (!text) continue;
    // Skip obvious placeholder-only files
    for (const p of PATTERNS) {
      if (p.onlyOutsideApi && file.startsWith("artifacts/api-server/")) continue;
      if (p.onlyOutsideApi && file.startsWith("scripts/flexa-release-gate/")) continue;
      if (p.onlyOutsideApi && file.includes("musicCopyrightGate")) continue;
      if (p.onlyOutsideApi && file.includes("auddClient")) continue;
      const m = text.match(p.re);
      if (!m) continue;
      // Allow documentation / placeholder UI copy
      if (ALLOW_PATH_SNIPPETS.some((s) => file.includes(s)) && p.id !== "private_key_block") {
        if (p.id === "stripe_test_sk_literal" && text.includes("sk_test_...")) continue;
      }
      if (p.id === "stripe_test_sk_literal" && /sk_test_\.\.\./.test(text) && !/\bsk_test_[0-9a-zA-Z]{20,}\b/.test(text.replace(/sk_test_\.\.\./g, ""))) {
        continue;
      }
      hits.push({ pattern: p, file, sample: m[0].slice(0, 12) + "…" });
    }
  }

  if (!hits.length) {
    findings.push({
      id: "sec.secrets.scan",
      title: "No high-confidence secret literals in scanned source",
      status: "PASS",
      severity: "info",
      category: "security",
      evidence: `Scanned ${files.length} source files for Stripe/AWS/PEM/GitHub/AudD client leaks.`,
    });
  } else {
    for (const h of hits) {
      findings.push({
        id: `sec.secrets.${h.pattern.id}.${h.file.replace(/[^\w]+/g, "_").slice(0, 40)}`,
        title: h.pattern.title,
        status: "FAIL",
        severity: h.pattern.severity,
        category: "security",
        evidence: `Matched in ${h.file} (value redacted: ${h.sample})`,
        files: [h.file],
        remediation: "Remove the secret, rotate it, and load from environment / secret manager only.",
      });
    }
  }

  // Env-based config presence (documentation), not values
  findings.push({
    id: "sec.secrets.env_docs",
    title: "Secure secrets setup documentation present",
    status: readText("docs/SECURE_SECRETS_SETUP.md") ? "PASS" : "FAIL",
    severity: "medium",
    category: "security",
    evidence: "docs/SECURE_SECRETS_SETUP.md",
    files: ["docs/SECURE_SECRETS_SETUP.md"],
  });

  return findings;
}
