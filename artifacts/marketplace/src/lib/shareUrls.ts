/**
 * Canonical social-share URLs that return Open Graph HTML for WhatsApp / FB.
 */
export function listingShareUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/${id}`;
}

export function musicShareOgUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/music/${id}`;
}

export function wholesaleProductShareUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/wholesale/${id}`;
}

export function restaurantShareUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/restaurant/${id}`;
}

export function beautyShareUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/beauty/${id}`;
}

export function servicesBusinessShareUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/services/${id}`;
}

export function servicesDigitalShareUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/services/digital/${id}`;
}

export function autopartsShareUrl(id: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/autoparts/${id}`;
}

export function videoShareUrl(listingId: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/video/${listingId}`;
}
