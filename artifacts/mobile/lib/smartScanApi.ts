/**
 * Mobile Smart Scan client — barcode / QR / photo / manual across modules.
 */
import { getApiBase } from "./api";
import { nativeRouteForHit, type GlobalSearchModule } from "./globalSearchApi";

export type SmartScanMode = "photo" | "barcode" | "qr" | "manual";

export type SmartScanMatch = {
  id?: number | string;
  module?: GlobalSearchModule | string;
  title: string;
  subtitle?: string;
  imageUrl?: string | null;
  barcode?: string | null;
  oemNumber?: string | null;
  brand?: string | null;
  price?: number | null;
  currency?: string | null;
  listingId?: number | null;
  storeId?: number | null;
  href?: string | null;
  canonicalRoute?: string | null;
  verified?: boolean;
  matchReason?: string;
  availability?: string;
};

export type SmartScanResult = {
  mode: SmartScanMode;
  query?: string;
  decodedValue?: string | null;
  matches: SmartScanMatch[];
  message?: string;
  code?: string;
  editableKeywords?: string;
};

type AuthOpts = { token?: string | null; signal?: AbortSignal };

function headers(token?: string | null, json = true): Record<string, string> {
  return {
    Accept: "application/json",
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      (data as { error?: string; message?: string }).error
        || (data as { message?: string }).message
        || fallback,
    ) as Error & { code?: string; status?: number };
    err.code = (data as { code?: string }).code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

function routeForMatch(m: SmartScanMatch): string | null {
  if (m.canonicalRoute) {
    return nativeRouteForHit({
      id: m.id ?? m.listingId ?? "",
      module: (m.module as GlobalSearchModule) || "market",
      title: m.title,
      canonicalRoute: m.canonicalRoute,
    });
  }
  if (m.href) {
    if (m.href.startsWith("/listings/")) return m.href.replace("/listings/", "/listing/");
    if (m.href.startsWith("/autoparts/store/")) return m.href.replace("/autoparts/store/", "/autoparts/");
    return m.href;
  }
  if (m.listingId && (m.module === "auto-parts" || !m.module)) {
    return `/autoparts/product/${m.listingId}`;
  }
  if (m.storeId) return `/autoparts/${m.storeId}`;
  return null;
}

function normalize(data: any, mode: SmartScanMode): SmartScanResult {
  const matches: SmartScanMatch[] = [...(data.matches || data.results || [])];

  // Singular QR listing (must not be dropped)
  if (data.listing && data.listing.id) {
    matches.push({
      id: data.listing.id,
      module: "auto-parts",
      title: data.listing.title || "Listing",
      subtitle: data.listing.brand || data.listing.oem || undefined,
      listingId: data.listing.id,
      storeId: data.listing.storeId ?? null,
      href: `/autoparts/product/${data.listing.id}`,
      canonicalRoute: `/autoparts/product/${data.listing.id}`,
    });
  }

  if (Array.isArray(data.listings)) {
    for (const listing of data.listings) {
      matches.push({
        id: listing.id,
        module: "auto-parts",
        title: listing.title || "Listing",
        subtitle: listing.brand || listing.oemNumber || listing.oem || undefined,
        listingId: listing.id,
        storeId: listing.storeId ?? null,
        price: listing.priceMinor != null ? Number(listing.priceMinor) / 100 : listing.price ?? null,
        currency: listing.currency,
        href: `/autoparts/product/${listing.id}`,
        canonicalRoute: `/autoparts/product/${listing.id}`,
      });
    }
  }
  if (data.catalogProduct) {
    const p = data.catalogProduct;
    matches.push({
      id: p.id,
      title: p.canonicalName || p.name || p.title || "Catalog product",
      subtitle: p.brand || p.oemNumber || undefined,
      oemNumber: p.oemNumber ?? null,
      brand: p.brand ?? null,
      verified: data.verified === true || p.verificationStatus === "verified",
    });
  }
  if (data.store) {
    matches.push({
      id: data.store.id,
      module: "auto-parts",
      title: data.store.name,
      storeId: data.store.id,
      href: `/autoparts/${data.store.id}`,
      canonicalRoute: `/autoparts/store/${data.store.id}`,
    });
  }

  // Deduplicate by module:id or listingId
  const seen = new Set<string>();
  const unique: SmartScanMatch[] = [];
  for (const m of matches) {
    const key = `${m.module || "x"}:${m.id || m.listingId || m.storeId || m.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...m, href: routeForMatch(m) || m.href || null });
  }

  return {
    mode,
    query: typeof data.query === "string" ? data.query : data.query?.q || data.ai?.keywords || data.keywords,
    decodedValue: data.decodedValue || data.identifier?.value || null,
    matches: unique,
    message: data.message || data.note,
    code: data.code,
    editableKeywords: data.ai?.keywords || data.keywords || undefined,
  };
}

export async function smartScanBarcode(code: string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/smart-scan/barcode`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ code }),
    signal: opts.signal,
  });
  return normalize(await parseJson(res, "Barcode lookup failed"), "barcode");
}

export async function smartScanQr(payload: string, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/smart-scan/qr`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ payload }),
    signal: opts.signal,
  });
  return normalize(await parseJson(res, "QR lookup failed"), "qr");
}

export async function smartScanManual(
  query: { q?: string; barcode?: string; oem?: string; brand?: string },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/smart-scan/manual`, {
    method: "POST",
    headers: headers(opts.token),
    // Do not send client country — server uses authoritative buyer country.
    body: JSON.stringify({
      q: query.q,
      barcode: query.barcode,
      oem: query.oem,
      brand: query.brand,
    }),
    signal: opts.signal,
  });
  return normalize(await parseJson(res, "Manual lookup failed"), "manual");
}

/** Upload a local photo URI via multipart form (ImagePicker / Camera capture). */
export async function smartScanPhotoUri(
  uri: string,
  opts: AuthOpts & { filename?: string; mimeType?: string } = {},
) {
  const form = new FormData();
  form.append("image", {
    uri,
    name: opts.filename || "scan.jpg",
    type: opts.mimeType || "image/jpeg",
  } as any);

  const res = await fetch(`${getApiBase()}/smart-scan/photo`, {
    method: "POST",
    headers: headers(opts.token, false),
    body: form,
    signal: opts.signal,
  });
  return normalize(await parseJson(res, "Photo scan failed"), "photo");
}

export async function fetchSmartScanHistory(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/smart-scan/history`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ history?: any[]; events?: any[] } | any[]>(res, "Failed to load history");
  if (Array.isArray(data)) return data;
  return data.events ?? data.history ?? [];
}

export { routeForMatch as nativeRouteForSmartScanMatch };
