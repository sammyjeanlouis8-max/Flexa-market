/**
 * Canonical social-share URLs that return Open Graph HTML for WhatsApp / FB.
 * Real users are redirected to the SPA path by the OG endpoint.
 */
const ORIGIN = "https://flexa-boost-qa-948-1230-8ml4x.ondigitalocean.app";

export function listingShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/${id}`;
}

export function musicShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/music/${id}`;
}

export function wholesaleProductShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/wholesale/${id}`;
}

export function restaurantShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/restaurant/${id}`;
}

export function beautyShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/beauty/${id}`;
}

export function servicesBusinessShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/services/${id}`;
}

export function servicesDigitalShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/services/digital/${id}`;
}

export function autopartsShareUrl(id: number | string): string {
  return `${ORIGIN}/api/og/autoparts/${id}`;
}

export function videoShareUrl(listingId: number | string): string {
  return `${ORIGIN}/api/og/video/${listingId}`;
}
