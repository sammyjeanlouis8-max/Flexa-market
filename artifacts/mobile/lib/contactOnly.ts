/**
 * Contact-only marketplace policy (cars / rentals / houses).
 * Mirrors lib/marketplace-policy/contact-only.mjs — keep in sync.
 * Subcategory slugs only — never the parent "vehicles" category.
 */

const CONTACT_ONLY_SLUGS = new Set([
  "cars",
  "car-rentals",
  "houses-for-sale",
  "houses-for-rent",
]);

export function isContactOnlyListing(listing?: {
  subcategorySlug?: string | null;
  subcategory?: string | null;
  categorySlug?: string | null;
  category?: string | null;
} | null): boolean {
  const category =
    listing?.subcategorySlug
    || listing?.subcategory
    || listing?.categorySlug
    || listing?.category;
  return (
    typeof category === "string"
    && CONTACT_ONLY_SLUGS.has(category.trim().toLowerCase().replace(/\s+/g, "-"))
  );
}
