import { spawnSync } from "node:child_process";
import { exists, readText } from "../lib/fs.mjs";

/** Operator-only health observation. Isolated QA and CI must not hit production. */
export function productionHealthEvidence({
  allow = process.env.RELEASE_GATE_ALLOW_PRODUCTION_HEALTH === "1",
  run = spawnSync,
} = {}) {
  if (!allow) {
    return {
      healthStatus: "MANUAL_REVIEW",
      healthEvidence: "Production health probe skipped by default; authorized operator evidence required.",
    };
  }
  const probe = run(
    "curl",
    ["-fsS", "--max-time", "8", "-H", "accept: application/json", "https://flexamarket.com/api/healthz"],
    { encoding: "utf8" },
  );
  if (probe.status === 0 && /"status"\s*:\s*"ok"/i.test(probe.stdout || "")) {
    return {
      healthStatus: "PASS",
      healthEvidence: `GET https://flexamarket.com/api/healthz → ${(probe.stdout || "").trim().slice(0, 120)}`,
    };
  }
  return {
    healthStatus: "MANUAL_REVIEW",
    healthEvidence: "Authorized live health observation unavailable; confirm DO health independently.",
  };
}

/**
 * @returns {import('../lib/types.mjs').GateFinding[]}
 */
export function checkSecurityInfra() {
  const findings = [];

  const rbac = exists("artifacts/api-server/src/tests/rbacGuards.test.ts");
  findings.push({
    id: "sec.rbac_tests",
    title: "RBAC guard unit tests present",
    status: rbac ? "PASS" : "FAIL",
    severity: "high",
    category: "security",
    evidence: "artifacts/api-server/src/tests/rbacGuards.test.ts",
    files: ["artifacts/api-server/src/tests/rbacGuards.test.ts"],
  });

  const authMw = readText("artifacts/api-server/src/middlewares/auth.ts") || "";
  findings.push({
    id: "sec.require_role_helpers",
    title: "requireRole / hasRole staff authorization helpers exist",
    status: /requireRole|hasRole/.test(authMw) ? "PASS" : "FAIL",
    severity: "critical",
    category: "security",
    evidence: "artifacts/api-server/src/middlewares/auth.ts",
    files: ["artifacts/api-server/src/middlewares/auth.ts"],
  });

  const wasabi = readText("artifacts/api-server/src/lib/wasabi.ts") || "";
  findings.push({
    id: "infra.wasabi_env_only",
    title: "Wasabi credentials loaded from environment (no hardcoded keys)",
    status:
      /WASABI_ACCESS_KEY/.test(wasabi) && !/AKIA[0-9A-Z]{16}/.test(wasabi)
        ? "PASS"
        : "FAIL",
    severity: "critical",
    category: "infra",
    evidence: "artifacts/api-server/src/lib/wasabi.ts",
    files: ["artifacts/api-server/src/lib/wasabi.ts"],
  });

  const dbPkg = readText("lib/db/src/index.ts") || readText("lib/db/src/client.ts") || "";
  const neonBanned = !/neon\.tech|NEON_DATABASE/i.test(
    (readText("artifacts/api-server/src/index.ts") || "") + dbPkg,
  );
  findings.push({
    id: "infra.postgres_do_not_neon",
    title: "API does not hardcode Neon host (DigitalOcean Postgres stance)",
    status: neonBanned ? "PASS" : "FAIL",
    severity: "high",
    category: "infra",
    evidence: "No neon.tech hardcoding in api-server entry / db client",
  });

  // Production probing is never implicit in QA, PR, or release-mode tests.
  const { healthStatus, healthEvidence } = productionHealthEvidence();
  findings.push({
    id: "infra.do_health_live",
    title: "Production API health reachable (flexamarket.com)",
    status: healthStatus,
    severity: "medium",
    category: "infra",
    evidence: healthEvidence,
    remediation: "Confirm DO App Platform + managed Postgres + Wasabi buckets healthy before store submit.",
    blocksRelease: false,
  });

  const walletQuarantine =
    !(readText("artifacts/mobile/components/shell/AppDrawer.tsx") || "").includes("wallet-monitor");
  findings.push({
    id: "sec.native_wallet_monitor_quarantine",
    title: "Native shell does not deep-link wallet-monitor admin",
    status: walletQuarantine ? "PASS" : "FAIL",
    severity: "high",
    category: "security",
    evidence: "AppDrawer must not expose wallet-monitor",
    files: ["artifacts/mobile/components/shell/AppDrawer.tsx"],
  });

  const kycSrc = readText("artifacts/api-server/src/routes/kyc.ts") || "";
  const storageSrc = readText("artifacts/api-server/src/routes/storage.ts") || "";
  const kycListGated = /\/admin\/kyc[\s\S]{0,80}requireAdmin|requireAdmin[\s\S]{0,80}\/admin\/kyc/.test(kycSrc)
    || /router\.get\("\/admin\/kyc",\s*requireAdmin/.test(kycSrc);
  const kycDocsSuperAdmin = /\/admin\/kyc\/:userId\/documents[\s\S]{0,60}requireSuperAdmin|requireSuperAdmin[\s\S]{0,80}documents/.test(kycSrc)
    || /router\.get\("\/admin\/kyc\/:userId\/documents",\s*requireSuperAdmin/.test(kycSrc);
  const kycDecideGated = /router\.patch\("\/admin\/kyc\/:userId\/decide",\s*requireAdmin/.test(kycSrc);
  const storageKycSuperAdmin = /key\.startsWith\("kyc\/"\)[\s\S]{0,160}superadmin/i.test(storageSrc);
  const storagePrivatePrefixes = /PRIVATE_DEDICATED_DOC_PREFIXES[\s\S]{0,200}seller-idv\//.test(storageSrc);
  const identityStaffGated =
    kycListGated && kycDocsSuperAdmin && kycDecideGated && storageKycSuperAdmin && storagePrivatePrefixes;
  findings.push({
    id: "sec.identity_docs_staff_gated",
    title: "Identity / verification admin surfaces are staff-gated (code presence)",
    status: identityStaffGated ? "PASS" : "MANUAL_REVIEW",
    severity: "high",
    category: "security",
    evidence: identityStaffGated
      ? "KYC list/decide requireAdmin; KYC document download requireSuperAdmin; storage proxy blocks private IDV prefixes and gates kyc/ to superadmin."
      : "Could not auto-prove identity doc routes; human review of IDV endpoints required.",
    files: [
      "artifacts/api-server/src/routes/kyc.ts",
      "artifacts/api-server/src/routes/storage.ts",
    ],
    blocksRelease: !identityStaffGated,
  });

  return findings;
}
