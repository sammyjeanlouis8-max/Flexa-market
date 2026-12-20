import { listingCountryMatchesViewer } from "./marketplaceCountryEligibility";
/** Additional media only. Legacy clients still read the first image separately. */
export function serviceGallery(
  value: unknown,
  cover: string | null,
): string[] | null {
  if (!Array.isArray(value) || value.length > 12) return null;
  const urls = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== "string") return null;
    const url = entry.trim();
    if (url.length > 2048 || !/^https?:\/\//i.test(url) || !URL.canParse(url))
      return null;
    if (url !== cover) urls.add(url);
  }
  return [...urls];
}

export function allowsLocalCountry(country: string | null, viewer: unknown) {
  return listingCountryMatchesViewer(country, String(viewer || ""));
}
