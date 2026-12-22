import { SERVICES_DIGITAL_CATEGORIES, servicesCategoryBySlug } from "./servicesCategoriesCatalog";

export type LinkedCategory = { id: number; slug: string; kind: string; isActive: boolean };

export function categoryDomain(slugs: readonly string[]): "local" | "digital" | "both" | null {
  const kinds = new Set(slugs.map(slug => servicesCategoryBySlug(slug)?.kind));
  if (!kinds.size || kinds.has(undefined)) return null;
  return kinds.size === 2 ? "both" : kinds.has("digital") ? "digital" : "local";
}

// Only exact catalog names (including old localized labels) may resolve to a slug.
// Never guess a category from a title, keyword or substring.
export function digitalCategoryAliases(slug: string): string[] {
  const cat = SERVICES_DIGITAL_CATEGORIES.find(c => c.slug === slug);
  if (!cat) return [];
  return [...new Set([cat.slug, cat.slug.replace(/-/g, " "), cat.slug.replace(/-/g, "_"),
    cat.nameEn, cat.nameFr, cat.nameHt, cat.nameEs].map(s => s.trim().toLowerCase()))];
}

export function canonicalDigitalCategory(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  if (!key) return null;
  const matches = SERVICES_DIGITAL_CATEGORIES.filter(c => digitalCategoryAliases(c.slug).includes(key));
  return matches.length === 1 ? matches[0].slug : null;
}

export function resolveLinkedCategory(
  rows: readonly LinkedCategory[],
  input: { slug?: unknown; id?: unknown; domain?: "local" | "digital"; businessDomain?: string },
): LinkedCategory | null {
  const hasSlug = input.slug != null && input.slug !== "";
  const hasId = input.id != null && input.id !== "";
  if (hasSlug && typeof input.slug !== "string") return null;
  const id = Number(input.id);
  if (hasId && (!Number.isSafeInteger(id) || id <= 0)) return null;
  const eligible = rows.filter(row => {
    const official = servicesCategoryBySlug(row.slug);
    return row.isActive && official?.kind === row.kind
      && (!input.domain || input.domain === row.kind)
      && (!input.businessDomain || input.businessDomain === "both" || input.businessDomain === row.kind)
      && (!hasSlug || row.slug === String(input.slug).trim())
      && (!hasId || row.id === id);
  });
  return eligible.length === 1 ? eligible[0] : null;
}
