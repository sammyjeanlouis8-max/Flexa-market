/**
 * Flexa TV launch gate (web) — OFF by default for initial production launch.
 * Set VITE_FLEXA_TV_ENABLED=true only with explicit owner authorization.
 */
export const FLEXA_TV_DISABLED_CODE = "FLEXA_TV_DISABLED";

export function isFlexaTvEnabled(): boolean {
  const raw = String(import.meta.env.VITE_FLEXA_TV_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}
