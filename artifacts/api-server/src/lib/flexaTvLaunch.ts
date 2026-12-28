/**
 * Flexa TV launch gate — intentionally OFF for the initial production release.
 *
 * Owner decision (2026-12-07): catalog/providers do not meet quality & licensing
 * requirements. Keep all TV code and tables; do not delete the module.
 *
 * Reactivation: set env FLEXA_TV_ENABLED=true (or "1") on App Platform, redeploy,
 * then re-enable client nav via the matching marketplace/mobile flags (same env
 * name at build time, or EXPO_PUBLIC_FLEXA_TV_ENABLED / VITE_FLEXA_TV_ENABLED).
 * Requires explicit owner authorization — do not re-enable without it.
 */
export const FLEXA_TV_DISABLED_RESPONSE = {
  error: "Flexa TV is temporarily unavailable",
  code: "FLEXA_TV_DISABLED",
  message:
    "Flexa TV is excluded from the initial Flexa Market launch while we secure authorized HD content and licensing. Music, Boost, and product videos are unaffected.",
} as const;

/** Disabled by default. Only explicit truthy env enables TV. */
export function isFlexaTvEnabled(): boolean {
  const raw = String(process.env.FLEXA_TV_ENABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}
