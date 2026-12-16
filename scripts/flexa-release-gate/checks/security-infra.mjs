import { exists, readText } from "../lib/fs.mjs";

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

  findings.push({
    id: "infra.do_health_live",
    title: "Production API health reachable (flexamarket.com)",
    status: "MANUAL_REVIEW",
    severity: "medium",
    category: "infra",
    evidence: "CI may probe read-only /api/health; full DO/Wasabi credentials stay out of git.",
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

  const identityDocs = /identity|idv|id.?verif/i.test(
    readText("artifacts/api-server/src/routes/admin.ts")?.slice(0, 5000) || "",
  );
  findings.push({
    id: "sec.identity_docs_staff_gated",
    title: "Identity / verification admin surfaces are staff-gated (code presence)",
    status: "MANUAL_REVIEW",
    severity: "high",
    category: "security",
    evidence: identityDocs
      ? "Admin routes reference identity — confirm requireAdmin/requireRole on every document download path."
      : "Could not auto-prove identity doc routes; human review of IDV endpoints required.",
    blocksRelease: true,
  });

  return findings;
}
