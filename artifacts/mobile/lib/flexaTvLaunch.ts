/**
 * Flexa TV launch gate (native) — OFF by default for initial production launch.
 * Set EXPO_PUBLIC_FLEXA_TV_ENABLED=true only with explicit owner authorization.
 * Backend also enforces FLEXA_TV_ENABLED=false so older builds cannot load TV APIs.
 */
export const FLEXA_TV_DISABLED_CODE = "FLEXA_TV_DISABLED";

export function isFlexaTvEnabled(): boolean {
  const raw = String(process.env.EXPO_PUBLIC_FLEXA_TV_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}
