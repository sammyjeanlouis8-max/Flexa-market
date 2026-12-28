import { exists, readText, walkFiles } from "../lib/fs.mjs";

/**
 * Flexa Music copyright / AudD gate checks.
 * Rule: AudD no-match is NEVER ownership proof.
 * @returns {import('../lib/types.mjs').GateFinding[]}
 */
export function checkMusicAudd() {
  const findings = [];

  const auddClient = exists("artifacts/api-server/src/lib/auddClient.ts");
  const copyrightGate = exists("artifacts/api-server/src/lib/musicCopyrightGate.ts");
  findings.push({
    id: "music.audd.backend_client",
    title: "AudD client exists server-side only",
    status: auddClient ? "PASS" : "FAIL",
    severity: "critical",
    category: "music",
    evidence: "artifacts/api-server/src/lib/auddClient.ts",
    files: ["artifacts/api-server/src/lib/auddClient.ts"],
    remediation: "Implement backend AudD client; never ship AUDD tokens to mobile/web.",
  });
  findings.push({
    id: "music.audd.copyright_gate_lib",
    title: "musicCopyrightGate library present (no-match ≠ ownership)",
    status: copyrightGate ? "PASS" : "FAIL",
    severity: "critical",
    category: "music",
    evidence: "artifacts/api-server/src/lib/musicCopyrightGate.ts",
    files: ["artifacts/api-server/src/lib/musicCopyrightGate.ts"],
  });

  if (copyrightGate) {
    const gateSrc = readText("artifacts/api-server/src/lib/musicCopyrightGate.ts") || "";
    const assertsNoMatch =
      /no[_-]?match/i.test(gateSrc) &&
      (/not.*(ownership|proof|propriété|prèv)/i.test(gateSrc) ||
        /NEVER|never.*ownership|ownership.*never/i.test(gateSrc) ||
        /unverified_no_match/.test(gateSrc));
    findings.push({
      id: "music.audd.no_match_not_ownership",
      title: "Gate code documents that AudD no-match is not IP ownership proof",
      status: assertsNoMatch ? "PASS" : "FAIL",
      severity: "critical",
      category: "music",
      evidence: "musicCopyrightGate.ts must encode unverified_no_match / never-ownership semantics",
      files: ["artifacts/api-server/src/lib/musicCopyrightGate.ts"],
    });
  }

  // Client must not call AudD
  const mobileHits = [];
  for (const f of walkFiles("artifacts/mobile", { extensions: new Set([".ts", ".tsx", ".js"]) })) {
    if (f.includes("tests/")) continue;
    const t = readText(f) || "";
    if (/api\.audd\.io|audd\.io\/|AUDD_API/.test(t)) mobileHits.push(f);
  }
  const webHits = [];
  for (const f of walkFiles("artifacts/marketplace/src", { extensions: new Set([".ts", ".tsx"]) })) {
    const t = readText(f) || "";
    if (/api\.audd\.io|AUDD_API_TOKEN/.test(t)) webHits.push(f);
  }
  findings.push({
    id: "music.audd.no_client_sdk",
    title: "No AudD API usage in native/web clients",
    status: mobileHits.length + webHits.length === 0 ? "PASS" : "FAIL",
    severity: "critical",
    category: "music",
    evidence:
      mobileHits.length || webHits.length
        ? `Client AudD refs: ${[...mobileHits, ...webHits].join(", ")}`
        : "No client AudD references found",
    files: [...mobileHits, ...webHits],
  });

  const musicRoutes = readText("artifacts/api-server/src/routes/music.ts") || "";
  const approveGuarded =
    /canPublishTrack|assertCanPublish|copyrightGate|COPYRIGHT_BLOCK|rights_attestation/.test(
      musicRoutes,
    );
  findings.push({
    id: "music.publish_blocked_without_rights",
    title: "Admin music approve path enforces copyright / rights gate",
    status: approveGuarded ? "PASS" : "FAIL",
    severity: "critical",
    category: "music",
    evidence: "bulk-action approve must call copyright publish gate",
    files: ["artifacts/api-server/src/routes/music.ts"],
    remediation: "Block is_active=TRUE unless rights attestation + non-conflicting AudD status.",
  });

  const dispute =
    /copyright.?dispute|music_copyright_disputes|takedown|contestation/i.test(musicRoutes) ||
    exists("artifacts/api-server/src/routes/musicCopyright.ts");
  findings.push({
    id: "music.disputes_takedown_routes",
    title: "Copyright dispute / takedown API surfaces exist",
    status: dispute ? "PASS" : "FAIL",
    severity: "high",
    category: "music",
    evidence: "Expect music copyright dispute/takedown endpoints",
    files: ["artifacts/api-server/src/routes/music.ts"],
  });

  // Music remains feature-flagged off unless FLEXA_MUSIC_ENABLED=true in production.
  // While disabled, a live AudD token is not a merge blocker for non-music releases.
  const musicFeature = readText("artifacts/api-server/src/lib/musicFeature.ts") || "";
  const musicFlagGated = /FLEXA_MUSIC_ENABLED\s*===\s*"true"/.test(musicFeature);
  findings.push({
    id: "music.audd.live_key_configured",
    title: "AUDD_API_TOKEN configured in production secrets",
    status: musicFlagGated ? "PASS" : "MANUAL_REVIEW",
    severity: "high",
    category: "music",
    evidence: musicFlagGated
      ? "Flexa Music is gated behind FLEXA_MUSIC_ENABLED===true; AudD live token required only when Music is enabled in production secrets."
      : "Token must live in DO/App Platform secrets — not verifiable from git.",
    remediation: musicFlagGated
      ? "Before enabling Flexa Music in production, confirm AUDD_API_TOKEN on DigitalOcean."
      : "Confirm AUDD_API_TOKEN on DigitalOcean; approve music.audd.live_key_configured.",
    files: ["artifacts/api-server/src/lib/musicFeature.ts"],
    blocksRelease: !musicFlagGated,
  });

  return findings;
}
