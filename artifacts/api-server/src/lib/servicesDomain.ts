/**
 * Flexa Services provider domain helpers — local / digital / both.
 * Shared by onboarding create validation and identity requirements.
 */

export type ServicesProviderDomain = "local" | "digital" | "both";

export function normalizeServicesDomain(raw: unknown): ServicesProviderDomain {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if (v === "digital") return "digital";
  if (v === "both" || v === "hybrid") return "both";
  return "local";
}

/** Digital-only providers do not need a physical shop address or GPS for identity. */
export function servicesRequiresPhysicalPresence(domain: ServicesProviderDomain): boolean {
  return domain === "local" || domain === "both";
}

/** City is required for local/both; digital may use residence country only. */
export function servicesRequiresCity(domain: ServicesProviderDomain): boolean {
  return domain === "local" || domain === "both";
}

export function domainFromCategoryKinds(kinds: Array<"local" | "digital">): ServicesProviderDomain {
  const hasLocal = kinds.includes("local");
  const hasDigital = kinds.includes("digital");
  if (hasLocal && hasDigital) return "both";
  if (hasDigital) return "digital";
  return "local";
}
