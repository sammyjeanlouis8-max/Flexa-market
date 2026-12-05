/**
 * Static Wholesale category taxonomy (slugs for browsing).
 * Counts and listings must come from live product APIs — never invent totals.
 */
export const WHOLESALE_CATEGORIES = [
  { slug: "food-grocery", name: "Food & Grocery" },
  { slug: "beverages", name: "Beverages" },
  { slug: "construction", name: "Construction" },
  { slug: "packaging", name: "Packaging" },
  { slug: "electronics", name: "Electronics" },
  { slug: "household", name: "Household" },
] as const;

export type WholesaleCategorySlug = (typeof WHOLESALE_CATEGORIES)[number]["slug"];

export function findWholesaleCategory(slug: string | undefined | null) {
  if (!slug) return undefined;
  return WHOLESALE_CATEGORIES.find((c) => c.slug === slug);
}
