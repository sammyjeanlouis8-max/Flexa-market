import { exists, readText } from "../lib/fs.mjs";

/**
 * Flexa Music — Independent Artist Licensing Agreement v1.0 gate checks.
 * @returns {import('../lib/types.mjs').GateFinding[]}
 */
export function checkMusicArtistAgreement() {
  const findings = [];

  const template = exists("artifacts/api-server/src/lib/musicArtistAgreementTemplate.ts");
  const service = exists("artifacts/api-server/src/lib/musicArtistAgreement.ts");
  findings.push({
    id: "music.artist_agreement.template_v1",
    title: "Artist licensing agreement template v1.0 present",
    status: template ? "PASS" : "FAIL",
    severity: "critical",
    category: "music",
    evidence: "artifacts/api-server/src/lib/musicArtistAgreementTemplate.ts",
    files: ["artifacts/api-server/src/lib/musicArtistAgreementTemplate.ts"],
  });
  findings.push({
    id: "music.artist_agreement.service",
    title: "Artist agreement sign/store/gate service present",
    status: service ? "PASS" : "FAIL",
    severity: "critical",
    category: "music",
    evidence: "artifacts/api-server/src/lib/musicArtistAgreement.ts",
    files: ["artifacts/api-server/src/lib/musicArtistAgreement.ts"],
  });

  if (template) {
    const src = readText("artifacts/api-server/src/lib/musicArtistAgreementTemplate.ts") || "";
    const hasCore =
      /MUSIC_ARTIST_AGREEMENT_VERSION\s*=\s*["']1\.0["']/.test(src) &&
      /GRANT OF LICENSE/i.test(src) &&
      /AUTHORIZED TERRITORY/i.test(src) &&
      /no contractual per-stream/i.test(src) &&
      /AudD/i.test(src) &&
      /SCHEDULE A/i.test(src);
    findings.push({
      id: "music.artist_agreement.canonical_clauses",
      title: "Agreement v1.0 includes license, US territory, §10 AudD, §13 royalties, Schedule A",
      status: hasCore ? "PASS" : "FAIL",
      severity: "critical",
      category: "music",
      evidence: "Template must retain canonical Independent Artist Agreement clauses",
      files: ["artifacts/api-server/src/lib/musicArtistAgreementTemplate.ts"],
    });
  }

  const routes = readText("artifacts/api-server/src/routes/music.ts") || "";
  const routesOk =
    /licensing-agreement\/sign/.test(routes) &&
    /ARTIST_AGREEMENT_REQUIRED/.test(routes) &&
    /requireActiveArtistAgreement/.test(routes) &&
    /attachRecordingToAgreement/.test(routes);
  findings.push({
    id: "music.artist_agreement.api_gates",
    title: "Upload/register gated on signed agreement; Schedule A attach wired",
    status: routesOk ? "PASS" : "FAIL",
    severity: "critical",
    category: "music",
    evidence: "music.ts must expose sign endpoints and gate upload-signature/register",
    files: ["artifacts/api-server/src/routes/music.ts"],
  });

  const migrations = readText("artifacts/api-server/src/lib/migrations.ts") || "";
  findings.push({
    id: "music.artist_agreement.migration",
    title: "music_artist_agreements / music_agreement_recordings migration present",
    status: /music_artist_agreements\.v1/.test(migrations) ? "PASS" : "FAIL",
    severity: "high",
    category: "music",
    evidence: "migrations.ts music_artist_agreements.v1",
    files: ["artifacts/api-server/src/lib/migrations.ts"],
  });

  const webUi = exists("artifacts/marketplace/src/pages/FlexaMusicLicensingAgreement.tsx");
  const nativeUi = exists("artifacts/mobile/app/music/licensing-agreement.tsx");
  findings.push({
    id: "music.artist_agreement.web_sign_ui",
    title: "Web e-sign UI for artist licensing agreement",
    status: webUi ? "PASS" : "FAIL",
    severity: "high",
    category: "music",
    evidence: "artifacts/marketplace/src/pages/FlexaMusicLicensingAgreement.tsx",
    files: ["artifacts/marketplace/src/pages/FlexaMusicLicensingAgreement.tsx"],
  });
  findings.push({
    id: "music.artist_agreement.native_sign_ui",
    title: "Native e-sign UI for artist licensing agreement",
    status: nativeUi ? "PASS" : "FAIL",
    severity: "high",
    category: "music",
    evidence: "artifacts/mobile/app/music/licensing-agreement.tsx",
    files: ["artifacts/mobile/app/music/licensing-agreement.tsx"],
  });

  return findings;
}
