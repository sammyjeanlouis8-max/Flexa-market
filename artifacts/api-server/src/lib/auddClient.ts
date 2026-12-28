/**
 * AudD music recognition — **server-side only**.
 * Never import this module from mobile/web bundles.
 * Token: AUDD_API_TOKEN (DigitalOcean / secret store).
 */
import { logger } from "./logger";

const AUDD_ENDPOINT = "https://api.audd.io/";

export type AuddMatch = {
  artist?: string;
  title?: string;
  album?: string;
  release_date?: string;
  label?: string;
  score?: number;
  song_link?: string;
  raw?: unknown;
};

export type AuddRecognizeResult =
  | { ok: true; configured: true; match: AuddMatch | null; rawStatus: string }
  | { ok: false; configured: false; error: "not_configured" }
  | { ok: false; configured: true; error: string };

function getToken(): string | null {
  const t = process.env.AUDD_API_TOKEN?.trim();
  return t || null;
}

export function isAuddConfigured(): boolean {
  return !!getToken();
}

/**
 * Recognize a publicly reachable audio URL (e.g. short-lived Wasabi signed URL).
 * Returns match:null when AudD finds nothing — **not** an ownership claim.
 */
export async function recognizeByUrl(audioUrl: string): Promise<AuddRecognizeResult> {
  const token = getToken();
  if (!token) return { ok: false, configured: false, error: "not_configured" };
  if (!audioUrl || typeof audioUrl !== "string") {
    return { ok: false, configured: true, error: "invalid_url" };
  }

  try {
    const body = new URLSearchParams();
    body.set("api_token", token);
    body.set("url", audioUrl);
    body.set("return", "apple_music,spotify");

    const res = await fetch(AUDD_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(25_000),
    });
    const json: any = await res.json().catch(() => null);
    if (!res.ok) {
      logger.warn({ status: res.status }, "AudD HTTP error");
      return { ok: false, configured: true, error: `http_${res.status}` };
    }
    const status = String(json?.status || "");
    if (status !== "success") {
      return { ok: false, configured: true, error: `audd_status_${status || "unknown"}` };
    }
    const result = json?.result;
    if (!result) {
      return { ok: true, configured: true, match: null, rawStatus: status };
    }
    const match: AuddMatch = {
      artist: result.artist,
      title: result.title,
      album: result.album,
      release_date: result.release_date,
      label: result.label,
      score: typeof result.score === "number" ? result.score : undefined,
      song_link: result.song_link,
      raw: result,
    };
    return { ok: true, configured: true, match, rawStatus: status };
  } catch (err: any) {
    logger.warn({ err: err?.message }, "AudD request failed");
    return { ok: false, configured: true, error: err?.message || "request_failed" };
  }
}
