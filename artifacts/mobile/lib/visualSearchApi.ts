/**
 * Visual / AI scan client — POST /listings/visual-search (multipart).
 * Auth required. Anthropic keys stay server-side.
 */
import { getApiBase } from "./api";
import type { NativePickedPhoto } from "./nativePhotoPicker";

export type AiScanLanguage = "en" | "fr" | "ht" | "es";
export type AiScanMode = "search" | "product_suggest";
export type AiScanConfidence = "high" | "medium" | "low";

export type VisualSearchResult = {
  keywords: string;
  description: string;
  confidence: AiScanConfidence | string;
  category?: string;
  source?: string;
  cached?: boolean;
};

export type ProductSuggestResult = VisualSearchResult & {
  title?: string;
  brand?: string;
  model?: string;
};

type AuthOpts = { token: string; signal?: AbortSignal };

export function resolveAiScanLanguage(lang: string | null | undefined): AiScanLanguage {
  const code = String(lang || "en").trim().toLowerCase();
  if (code === "fr" || code === "ht" || code === "es") return code;
  return "en";
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function appendImage(form: FormData, photo: NativePickedPhoto) {
  form.append("image", {
    uri: photo.localUri,
    name: photo.fileName || "scan.jpg",
    type: photo.mimeType || "image/jpeg",
  } as unknown as Blob);
}

export async function postVisualSearch(
  input: {
    photo?: NativePickedPhoto | null;
    barcode?: string | null;
    qr?: string | null;
    language?: string | null;
    mode?: AiScanMode;
  },
  opts: AuthOpts,
): Promise<VisualSearchResult | ProductSuggestResult> {
  const form = new FormData();
  const language = resolveAiScanLanguage(input.language);
  const mode: AiScanMode = input.mode === "product_suggest" ? "product_suggest" : "search";
  form.append("language", language);
  form.append("mode", mode);

  const barcode = String(input.barcode || "").trim();
  const qr = String(input.qr || "").trim();
  if (barcode) form.append("barcode", barcode.slice(0, 128));
  if (qr) form.append("qr", qr.slice(0, 128));
  if (input.photo) appendImage(form, input.photo);

  if (!input.photo && !barcode && !qr) {
    throw new Error("No image or barcode provided");
  }

  const res = await fetch(`${getApiBase()}/listings/visual-search`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
      // Do not set Content-Type — RN sets multipart boundary.
    },
    body: form,
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    throw new Error(data.error || `Visual search failed (${res.status})`);
  }
  return data as VisualSearchResult | ProductSuggestResult;
}
