import { readText, walkFiles, exists } from "../lib/fs.mjs";

/**
 * Flag residual WebView shells for modules that should be native.
 * @returns {import('../lib/types.mjs').GateFinding[]}
 */
export function checkWebviewNative() {
  const findings = [];
  const offenders = [];
  const allow = new Set([
    "artifacts/mobile/components/SafeWebView.tsx",
    // tests asserting absence are fine
  ]);

  for (const f of walkFiles("artifacts/mobile/app", { extensions: new Set([".tsx", ".ts"]) })) {
    if (f.includes("__tests__") || f.endsWith(".test.ts") || f.endsWith(".test.tsx")) continue;
    const src = readText(f) || "";
    // Ignore documentation comments that only mention legacy WebView removal.
    const codeOnly = src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/.*$/gm, "$1");
    if (
      /from\s+["']react-native-webview["']|<\s*WebView\b|SafeWebView/.test(codeOnly)
    ) {
      if (!allow.has(f)) offenders.push(f);
    }
  }

  findings.push({
    id: "ux.webview.native_screens_clean",
    title: "Native app screens do not embed WebView/SafeWebView",
    status: offenders.length === 0 ? "PASS" : "FAIL",
    severity: offenders.length ? "high" : "info",
    category: "ux",
    evidence:
      offenders.length === 0
        ? "No WebView imports under artifacts/mobile/app"
        : `WebView usage in: ${offenders.slice(0, 12).join(", ")}`,
    files: offenders.slice(0, 20),
    remediation: "Replace residual WebViews with native screens (parity already required for store modules).",
  });

  findings.push({
    id: "ux.safewebview_component_isolated",
    title: "SafeWebView component exists but is not imported by screens",
    status: exists("artifacts/mobile/components/SafeWebView.tsx") ? "PASS" : "MANUAL_REVIEW",
    severity: "low",
    category: "ux",
    evidence: "SafeWebView.tsx retained for legacy; screens must not import it.",
    files: ["artifacts/mobile/components/SafeWebView.tsx"],
    blocksRelease: false,
  });

  // Signalements / moderator native screen (recent work)
  findings.push({
    id: "ux.admin_signalements_native",
    title: "Moderator Signalements native screen present",
    status: exists("artifacts/mobile/app/admin/signalements.tsx") ? "PASS" : "FAIL",
    severity: "medium",
    category: "ux",
    evidence: "artifacts/mobile/app/admin/signalements.tsx",
    files: ["artifacts/mobile/app/admin/signalements.tsx"],
  });

  findings.push({
    id: "ux.device_visual_qa",
    title: "Device visual QA of iOS/Android/Web first-run flows",
    status: "MANUAL_REVIEW",
    severity: "high",
    category: "ux",
    evidence: "Cannot certify UI polish without device/browser walkthrough.",
    remediation: "Smoke home, checkout, music upload, delete-account, Signalements; approve ux.device_visual_qa.",
    blocksRelease: true,
  });

  return findings;
}
