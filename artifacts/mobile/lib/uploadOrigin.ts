import { getBaseUrl } from "./apiBase.ts";

/** The storage API issues first-party proxy URLs. Never send a bearer token
 * or a newly selected file to an absolute URL on any other origin. */
function sameOriginUrl(raw: unknown): URL {
  const origin = new URL(getBaseUrl()).origin;
  if (typeof raw !== "string" || !raw || raw.startsWith("//") || raw.includes("\\")) {
    throw new Error("Invalid upload URL");
  }
  const url = new URL(raw, origin);
  if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password || url.hash) {
    throw new Error("Upload URL must use the current API origin");
  }
  return url;
}

export function resolveUploadProxyUrl(raw: unknown): string {
  const url = sameOriginUrl(raw);
  if (!/^\/api\/storage\/uploads\/put-proxy\/[^/]+$/.test(url.pathname) || url.search) {
    throw new Error("Invalid upload proxy path");
  }
  return url.toString();
}

/** The response contains a root-relative Wasabi proxy URL. Persist the API
 * environment that served it rather than substituting the production host. */
export function resolveUploadedMediaUrl(raw: unknown): string {
  const url = sameOriginUrl(raw);
  return url.toString();
}
