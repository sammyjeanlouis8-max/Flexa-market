/**
 * POST /api/listings/visual-search — multipart image → keywords for marketplace search.
 */
import { getApiBase } from "./api";

export type VisualSearchResult = {
  keywords: string;
  description: string;
  confidence: "high" | "medium" | "low" | string;
  category?: string;
};

export async function visualSearchImage(
  uri: string,
  opts: { token: string; mimeType?: string; fileName?: string },
): Promise<VisualSearchResult> {
  const form = new FormData();
  form.append("image", {
    uri,
    type: opts.mimeType || "image/jpeg",
    name: opts.fileName || "search.jpg",
  } as any);

  const res = await fetch(`${getApiBase()}/listings/visual-search`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Visual search failed (${res.status})`);
  }
  return {
    keywords: String(data.keywords || ""),
    description: String(data.description || ""),
    confidence: data.confidence || "low",
    category: data.category,
  };
}
