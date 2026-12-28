import { exists, readText } from "../lib/fs.mjs";

/**
 * Static store-compliance evidence checks (Apple 3.1.1 / 5.1.1, Play Payments / Data Safety).
 * Does NOT claim console questionnaire completion.
 * @returns {import('../lib/types.mjs').GateFinding[]}
 */
export function checkStoreCompliance() {
  const findings = [];

  const deleteNative = exists("artifacts/mobile/app/delete-account.tsx");
  const deleteWeb = exists("artifacts/marketplace/src/pages/DeleteAccount.tsx") ||
    /delete-account/.test(readText("artifacts/marketplace/src/App.tsx") || "");
  findings.push({
    id: "store.account_deletion",
    title: "In-app account deletion entry points exist (native + web)",
    status: deleteNative && deleteWeb ? "PASS" : "FAIL",
    severity: "critical",
    category: "store",
    evidence: `native delete-account.tsx=${deleteNative}; web route wiring=${deleteWeb}`,
    files: ["artifacts/mobile/app/delete-account.tsx", "artifacts/marketplace/src/App.tsx"],
    remediation: "Apple 5.1.1(v) requires account deletion inside the app.",
  });

  const usersMeDelete = /router\.delete\(\s*["']\/users\/me["']/.test(
    readText("artifacts/api-server/src/routes/users.ts") || "",
  );
  findings.push({
    id: "store.account_deletion.api",
    title: "DELETE /users/me account deletion API exists",
    status: usersMeDelete ? "PASS" : "FAIL",
    severity: "critical",
    category: "store",
    evidence: "artifacts/api-server/src/routes/users.ts",
    files: ["artifacts/api-server/src/routes/users.ts"],
  });

  const digitalGuard = exists("artifacts/api-server/src/middlewares/androidDigitalPurchaseGuard.ts");
  findings.push({
    id: "store.digital_purchase_guard",
    title: "Native digital-purchase guard middleware present",
    status: digitalGuard ? "PASS" : "FAIL",
    severity: "critical",
    category: "store",
    evidence: "androidDigitalPurchaseGuard.ts",
    files: ["artifacts/api-server/src/middlewares/androidDigitalPurchaseGuard.ts"],
  });

  const rc = readText("artifacts/mobile/lib/revenueCat.ts") || "";
  findings.push({
    id: "store.iap_restore",
    title: "RevenueCat restorePurchases bridge present",
    status: /restorePurchases/.test(rc) ? "PASS" : "FAIL",
    severity: "high",
    category: "store",
    evidence: "artifacts/mobile/lib/revenueCat.ts",
    files: ["artifacts/mobile/lib/revenueCat.ts"],
  });

  const privacy = exists("artifacts/mobile/app/settings/privacy.tsx") ||
    exists("artifacts/mobile/app/legal/[slug].tsx");
  findings.push({
    id: "store.privacy_terms_in_app",
    title: "Privacy / legal surfaces exist in native app",
    status: privacy ? "PASS" : "FAIL",
    severity: "high",
    category: "store",
    evidence: "settings/privacy and/or legal/[slug]",
  });

  const musicRights = readText("artifacts/mobile/app/music/upload.tsx") || "";
  findings.push({
    id: "store.music_rights_attestation_ui",
    title: "Music upload requires rights attestation UI",
    status: /music_rightsRequired|own or have license/.test(musicRights) ? "PASS" : "FAIL",
    severity: "high",
    category: "store",
    evidence: "artifacts/mobile/app/music/upload.tsx",
    files: ["artifacts/mobile/app/music/upload.tsx"],
  });

  const checklist = readText("docs/compliance/NATIVE_STORE_COMPLIANCE_CHECKLIST.md");
  findings.push({
    id: "store.checklist_doc",
    title: "Native store compliance checklist document present",
    status: checklist ? "PASS" : "FAIL",
    severity: "medium",
    category: "store",
    evidence: "docs/compliance/NATIVE_STORE_COMPLIANCE_CHECKLIST.md",
  });

  // Console questionnaires cannot be verified from git alone
  findings.push({
    id: "store.asc_privacy_nutrition",
    title: "App Store Connect Privacy Nutrition Labels verified",
    status: "MANUAL_REVIEW",
    severity: "critical",
    category: "store",
    evidence: "No automated access to App Store Connect from CI. Requires Sammy/console sign-off.",
    remediation: "Complete ASC privacy answers to match actual data collection; set RELEASE_GATE_APPROVALS=store.asc_privacy_nutrition after review.",
    blocksRelease: true,
  });
  findings.push({
    id: "store.play_data_safety",
    title: "Google Play Data Safety form verified",
    status: "MANUAL_REVIEW",
    severity: "critical",
    category: "store",
    evidence: "No automated access to Play Console from CI. Requires console sign-off.",
    remediation: "Align Data Safety with cameras/mic/location/payments; approve id store.play_data_safety.",
    blocksRelease: true,
  });
  findings.push({
    id: "store.guideline_links_current",
    title: "Apple & Google policy pages reviewed for current rules",
    status: "MANUAL_REVIEW",
    severity: "high",
    category: "store",
    evidence:
      "Sources: https://developer.apple.com/app-store/review/guidelines/ and https://play.google.com/about/developer-content-policy/",
    remediation: "Confirm no new guideline deltas since last release notes; approve id store.guideline_links_current.",
    blocksRelease: true,
  });

  return findings;
}
