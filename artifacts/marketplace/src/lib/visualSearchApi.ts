/**
 * Flexa AI visual search / product suggest client.
 * Server keeps Anthropic credentials; client only posts image + mode/language.
 */

import { getCurrentSessionToken } from "@/lib/sessionToken";

export type VisualSearchLanguage = "en" | "fr" | "ht" | "es";
export type VisualSearchMode = "search" | "product_suggest";
export type VisualSearchConfidence = "high" | "medium" | "low";

export type VisualSearchResult = {
  keywords: string;
  description: string;
  confidence: VisualSearchConfidence | string;
  category?: string;
  title?: string;
  brand?: string;
  model?: string;
  source?: string;
};

/** Map i18n.language (any BCP-47) onto the AI locale set the API accepts. */
export function mapVisualSearchLanguage(raw: string | undefined | null): VisualSearchLanguage {
  const base = String(raw || "en").toLowerCase().split("-")[0];
  if (base === "fr" || base === "ht" || base === "es") return base;
  return "en";
}

function buildUrl(path: string): string {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * POST /api/listings/visual-search (multipart).
 * Do not set Content-Type manually — the browser must attach the boundary.
 */
export async function postVisualSearch(opts: {
  file: File;
  mode?: VisualSearchMode;
  language?: string | null;
  barcode?: string;
  qr?: string;
}): Promise<VisualSearchResult> {
  const form = new FormData();
  form.append("image", opts.file);
  form.append("mode", opts.mode ?? "search");
  form.append("language", mapVisualSearchLanguage(opts.language));
  if (opts.barcode) form.append("barcode", opts.barcode);
  if (opts.qr) form.append("qr", opts.qr);

  const token = getCurrentSessionToken();
  const headers: HeadersInit = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(buildUrl("/api/listings/visual-search"), {
    method: "POST",
    headers,
    body: form,
  });

  const data = (await res.json().catch(() => ({}))) as VisualSearchResult & {
    error?: string;
  };
  if (!res.ok) {
    const err = new Error(data.error || `Visual search failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data;
}
