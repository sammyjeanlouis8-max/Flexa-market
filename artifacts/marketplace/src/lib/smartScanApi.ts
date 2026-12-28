/** Flexa Smart Scan client API — aligned with api-server `/api/smart-scan/*`. */

export type SmartScanMode = "photo" | "barcode" | "qr" | "code" | "manual";

export type SmartScanMatch = {
  id?: number | string;
  type?: "listing" | "store" | "catalog" | "unknown";
  title: string;
  subtitle?: string;
  imageUrl?: string | null;
  barcode?: string | null;
  oemNumber?: string | null;
  brand?: string | null;
  price?: number | null;
  currency?: string;
  storeId?: number | null;
  listingId?: number | null;
  confidence?: number | null;
  href?: string | null;
  verified?: boolean;
};

export type SmartScanResult = {
  mode: SmartScanMode;
  query?: string;
  decodedValue?: string | null;
  matches: SmartScanMatch[];
  message?: string;
  historyId?: number | string;
  verified?: boolean;
  matchType?: string | null;
  raw?: unknown;
};

export type SmartScanHistoryItem = {
  id: number | string;
  mode: SmartScanMode;
  query?: string;
  decodedValue?: string | null;
  matchCount?: number;
  createdAt: string;
};

export type SmartScanQrPayload = {
  qrPayload: string;
  imageDataUrl?: string | null;
  listingId?: number;
  storeId?: number;
};

function authHeaders(json = true): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallbackMsg: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const body = data as { error?: string; message?: string; code?: string };
    const err = new Error(body.error || body.message || fallbackMsg) as Error & {
      code?: string;
      status?: number;
    };
    err.code = body.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

function listingToMatch(listing: any): SmartScanMatch {
  const price =
    listing.price != null
      ? Number(listing.price)
      : listing.priceMinor != null
        ? Number(listing.priceMinor) / 100
        : null;
  return {
    id: listing.id,
    type: "listing",
    title: listing.title || listing.name || "Listing",
    subtitle: listing.brand || listing.oemNumber || listing.condition || undefined,
    imageUrl: listing.imageUrl || listing.imageUrls?.[0] || null,
    barcode: listing.barcode ?? null,
    oemNumber: listing.oemNumber ?? null,
    brand: listing.brand ?? null,
    price,
    currency: listing.currency,
    storeId: listing.storeId ?? null,
    listingId: listing.id,
    href: `/autoparts/product/${listing.id}`,
  };
}

function normalizeResult(data: any, mode: SmartScanMode, query?: string): SmartScanResult {
  const matches: SmartScanMatch[] = [];

  if (Array.isArray(data.matches)) {
    matches.push(...data.matches);
  }
  // Singular QR product listing must not be dropped
  if (data.listing && data.listing.id) {
    matches.push(listingToMatch(data.listing));
  }
  if (Array.isArray(data.listings)) {
    matches.push(...data.listings.map(listingToMatch));
  }
  if (data.catalogProduct) {
    const p = data.catalogProduct;
    matches.push({
      id: p.id,
      type: "catalog",
      title: p.name || p.title || "Catalog product",
      subtitle: p.brand || p.oemNumber || undefined,
      oemNumber: p.oemNumber ?? null,
      brand: p.brand ?? null,
      barcode: p.barcode ?? null,
      verified: data.verified === true || p.verificationStatus === "verified",
    });
  }
  if (data.store) {
    matches.push({
      id: data.store.id,
      type: "store",
      title: data.store.name,
      subtitle: [data.store.city, data.store.country].filter(Boolean).join(", "),
      storeId: data.store.id,
      href: `/autoparts/store/${data.store.id}`,
    });
  }
  if (data.external) {
    matches.push({
      id: data.external.id || data.external.barcode,
      type: "catalog",
      title: data.external.title || data.external.name || "External match",
      subtitle: data.external.brand || data.note || "Unverified external hit",
      brand: data.external.brand,
      verified: false,
    });
  }

  return {
    mode,
    query: query || (typeof data.query === "string" ? data.query : data.query?.q || data.query?.oem)
      || data.keywords || data.ai?.keywords || undefined,
    decodedValue: data.decodedValue || data.identifier?.value || query || null,
    matches,
    message: data.message || data.note,
    historyId: data.eventId || data.historyId,
    verified: data.verified,
    matchType: data.matchType,
    raw: data,
  };
}

export async function smartScanBarcode(code: string): Promise<SmartScanResult> {
  const res = await fetch("/api/smart-scan/barcode", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ code }),
  });
  const data = await parseJson(res, "Barcode lookup failed");
  return normalizeResult(data, "barcode", code);
}

export async function smartScanQr(payload: string): Promise<SmartScanResult> {
  const res = await fetch("/api/smart-scan/qr", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ payload }),
  });
  const data = await parseJson(res, "QR lookup failed");
  return normalizeResult(data, "qr", payload);
}

export async function smartScanPhoto(file: Blob, aiConsent: "photo-v1", filename = "scan.jpg", autoParts = false): Promise<SmartScanResult> {
  const form = new FormData();
  // Backend expects multipart field name `image`.
  form.append("aiConsent", aiConsent);
  if (autoParts) form.append("module", "autoparts");
  form.append("image", file, filename);
  const res = await fetch("/api/smart-scan/photo", {
    method: "POST",
    headers: authHeaders(false),
    body: form,
  });
  const data = await parseJson(res, "Photo scan failed");
  return normalizeResult(data, "photo", (data as any).keywords);
}

export async function smartScanManual(query: {
  q?: string;
  barcode?: string;
  oem?: string;
  brand?: string;
}): Promise<SmartScanResult> {
  const res = await fetch("/api/smart-scan/manual", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(query),
  });
  const data = await parseJson(res, "Manual lookup failed");
  return normalizeResult(data, "manual", query.q || query.barcode || query.oem);
}

export async function fetchSmartScanHistory(): Promise<SmartScanHistoryItem[]> {
  const res = await fetch("/api/smart-scan/history", { headers: authHeaders() });
  const data = await parseJson<{ history?: any[]; events?: any[] }>(res, "Failed to load scan history");
  const rows = data.history ?? data.events ?? [];
  return rows.map((h: any) => ({
    id: h.id,
    mode: h.mode,
    query: h.query || h.rawPayload,
    decodedValue: h.decodedValue || h.rawPayload,
    matchCount: h.matchCount ?? h.result?.listings?.length,
    createdAt: h.createdAt,
  }));
}

export async function generateSmartScanQr(body: {
  listingId?: number;
  storeId?: number;
  payload?: string;
}): Promise<SmartScanQrPayload> {
  const res = await fetch("/api/smart-scan/qr/generate", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<any>(res, "QR generate failed");
  return {
    qrPayload: data.qrPayload || data.payload || data.qr || "",
    imageDataUrl: data.imageDataUrl ?? null,
    listingId: data.listingId,
    storeId: data.storeId,
  };
}
