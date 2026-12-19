import { sql } from "drizzle-orm";
import { listingsTable } from "@workspace/db";
import { isContactOnlyListing } from "../../../../lib/marketplace-policy/contact-only.mjs";

const QA_TITLE_PATTERNS = [
  /\bqa\b/i,
  /\baudit\d*\b/i,
  /\btest listing\b/i,
  /\bbatch\d+\s+test\b/i,
];

const QA_DESCRIPTION_PATTERNS = [
  /do not purchase/i,
  /parity capture/i,
  /safe to ignore/i,
  /qa audit listing/i,
  /temporary listing for android/i,
];

export function trimListingText(value: string | null | undefined): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function isQaListing(listing: {
  title?: string | null;
  description?: string | null;
  images?: unknown;
  sellerName?: string | null;
}): boolean {
  const title = String(listing.title ?? "");
  const description = String(listing.description ?? "");
  const seller = String(listing.sellerName ?? "");
  const images = Array.isArray(listing.images) ? listing.images.map(String) : [];
  const unsplashOnly = images.length > 0 && images.every((url) => /images\.unsplash\.com/i.test(url));
  return (
    QA_TITLE_PATTERNS.some((pattern) => pattern.test(title))
    || QA_DESCRIPTION_PATTERNS.some((pattern) => pattern.test(description))
    || /reviewer/i.test(seller)
    || unsplashOnly
  );
}

/** Public shopper feeds must not show QA / audit fixtures. */
export function publicListingNotQaSql() {
  return sql`(
    ${listingsTable.title} !~* '(^|[^[:alnum:]])(qa|audit[0-9]*|test listing|batch[0-9]+[[:space:]]+test)([^[:alnum:]]|$)'
    AND coalesce(${listingsTable.description}, '') !~* '(do not purchase|parity capture|safe to ignore|qa audit listing|temporary listing for android)'
    AND NOT EXISTS (
      SELECT 1
      FROM unnest(${listingsTable.images}) AS listing_image
      WHERE listing_image ILIKE '%images.unsplash.com%'
    )
  )`;
}

export function keepPublicShopperListings<T extends { title?: string | null; description?: string | null; images?: unknown }>(
  listings: T[],
  keepWithPhotos: (rows: T[]) => T[],
): T[] {
  return keepWithPhotos(listings).filter((listing) => !isQaListing(listing));
}

export function canRevealSellerPhone(opts: {
  isOwner?: boolean;
  isStaff?: boolean;
  listing?: { subcategorySlug?: string | null; subcategory?: string | null; categorySlug?: string | null; category?: string | null } | null;
}): boolean {
  if (opts.isOwner || opts.isStaff) return true;
  return isContactOnlyListing(opts.listing ?? {});
}

export function publicSellerPhone(
  phone: string | null | undefined,
  opts: Parameters<typeof canRevealSellerPhone>[0],
): string | null {
  if (!canRevealSellerPhone(opts)) return null;
  const value = String(phone ?? "").trim();
  return value || null;
}
