/**
 * Mobile Smart Scan client — barcode / QR / photo / manual.
 */
import { getApiBase } from "./api";

export type SmartScanMode = "photo" | "barcode" | "qr" | "code" | "manual";

export type SmartScanMatch = {
  id?: number | string;
  title: string;
  subtitle?: string;
  imageUrl?: string | null;
  barcode?: string | null;
  oemNumber?: string | null;
  brand?: string | null;
  listingId?: number | null;
  storeId?: number | null;
  href?: string | null;
};

export type SmartScanResult = {
  mode: SmartScanMode;
  query?: string;
  decodedValue?: string | null;
  matches: SmartScanMatch[];
  matchType?: string;
  confidence?: string;
  message?: string;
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
    throw new Error(
      (data as { error?: string; message?: string }).error
        || (data as { message?: string }).message
        || fallback,
    );
  }
  return data as T;
}

function normalize(data: any, mode: SmartScanMode): SmartScanResult {
  const matches: SmartScanMatch[] = [...(data.matches || data.results || [])];
  if (Array.isArray(data.listings)) {
    for (const listing of data.listings) {
      matches.push({
        id: listing.id,
        title: listing.title || "Listing",
        subtitle: listing.brand || listing.oemNumber || undefined,
        listingId: listing.id,
        storeId: listing.storeId ?? null,
        href: `/autoparts/product/${listing.id}`,
      });
    }
  }
  if (data.listing) {
    const listing = data.listing;
    matches.push({
      id: listing.id,
      title: listing.title || "Listing",
      subtitle: listing.brand || listing.oemNumber || undefined,
      listingId: listing.id,
      storeId: listing.storeId ?? null,
      href: `/autoparts/product/${listing.id}`,
    });
  }
  if (data.catalogProduct) {
    const p = data.catalogProduct;
    matches.push({
      id: p.id,
      title: p.name || p.title || "Catalog product",
      subtitle: p.brand || p.oemNumber || undefined,
      oemNumber: p.oemNumber ?? null,
      brand: p.brand ?? null,
    });
  }
  if (data.store) {
    matches.push({
      id: data.store.id,
      title: data.store.name,
      storeId: data.store.id,
      href: `/autoparts/${data.store.id}`,
    });
  }
  return {
    mode,
    query: (typeof data.query === "string" ? data.query : data.query?.q || data.query?.oem)
      || data.keywords || data.ai?.keywords,
    decodedValue: data.decodedValue || data.identifier?.value || null,
    matches,
    matchType: data.matchType,
    confidence: data.ai?.confidence,
    message: data.message || data.note,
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
  query: { q?: string; barcode?: string; oem?: string },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/smart-scan/manual`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(query),
    signal: opts.signal,
  });
  return normalize(await parseJson(res, "Manual lookup failed"), "manual");
}

/** Upload a local photo URI via multipart form (ImagePicker / Camera capture). */
export async function smartScanPhotoUri(
  uri: string,
  opts: AuthOpts & { filename?: string; mimeType?: string; autoParts?: boolean; aiConsent: "photo-v1" },
) {
  const form = new FormData();
  form.append("aiConsent", opts.aiConsent);
  if (opts.autoParts) form.append("module", "autoparts");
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
  const data = await parseJson<{ history?: any[] } | any[]>(res, "Failed to load history");
  return Array.isArray(data) ? data : data.history ?? [];
}
