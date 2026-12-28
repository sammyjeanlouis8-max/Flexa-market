/**
 * Flexa Services provider domain — LOCAL / DIGITAL / BOTH.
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

export function servicesRequiresPhysicalPresence(domain: ServicesProviderDomain): boolean {
  return domain === "local" || domain === "both";
}

export function servicesRequiresCity(domain: ServicesProviderDomain): boolean {
  return domain === "local" || domain === "both";
}

export function domainFromCategorySlugs(
  slugs: string[],
  localSlugs: string[],
  digitalSlugs: string[],
): ServicesProviderDomain {
  const localSet = new Set(localSlugs);
  const digitalSet = new Set(digitalSlugs);
  const hasLocal = slugs.some((s) => localSet.has(s));
  const hasDigital = slugs.some((s) => digitalSet.has(s));
  if (hasLocal && hasDigital) return "both";
  if (hasDigital) return "digital";
  return "local";
}
