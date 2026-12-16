/**
 * Flexa Music API — same ingress as marketplace (DigitalOcean / flexamarket.com/api).
 */
import { getApiBase } from "./api";

export type MusicTrack = {
  id: number;
  title: string;
  artist: string;
  album?: string | null;
  genre?: string | null;
  cover_url?: string | null;
  audio_url?: string | null;
  duration_seconds?: number | null;
  type?: string | null;
  is_featured?: boolean;
  play_count?: number;
  created_at?: string;
  lyrics?: string | null;
  /** Uploading artist user id from API (`music_tracks.artist_user_id`) — for block/report UGC. */
  artist_user_id?: number | null;
};

export type MusicPlaylist = {
  id: number;
  title: string;
  description?: string | null;
  cover_url?: string | null;
  track_count?: number;
  is_featured?: boolean;
  is_public?: boolean;
  created_by?: number | null;
};

type FetchOpts = { token?: string | null; signal?: AbortSignal };

async function musicFetch(path: string, opts: FetchOpts & { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${getApiBase()}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  });
  return res;
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

/** Origin without trailing /api — for relative /api/music/stream paths */
export function musicMediaOrigin(): string {
  return getApiBase().replace(/\/api\/?$/, "");
}

export function absoluteMusicUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) return pathOrUrl;
  if (pathOrUrl.startsWith("/api/")) return `${musicMediaOrigin()}${pathOrUrl}`;
  if (pathOrUrl.startsWith("/")) return `${getApiBase()}${pathOrUrl}`;
  return pathOrUrl;
}

export async function fetchMusicCatalog(
  params: { search?: string; featured?: boolean; limit?: number; offset?: number; genre?: string },
  opts: FetchOpts = {},
): Promise<MusicTrack[]> {
  const q = new URLSearchParams();
  if (params.search) q.set("search", params.search);
  if (params.featured) q.set("featured", "1");
  if (params.limit != null) q.set("limit", String(params.limit));
  if (params.offset != null) q.set("offset", String(params.offset));
  if (params.genre) q.set("genre", params.genre);
  const suffix = q.toString() ? `?${q}` : "";
  const res = await musicFetch(`/music${suffix}`, opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Music list failed (${res.status})`);
  return Array.isArray(data.tracks) ? data.tracks : [];
}

export async function fetchMusicTrack(
  id: number | string,
  opts: FetchOpts = {},
): Promise<MusicTrack> {
  const res = await musicFetch(`/music/${id}`, opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Track failed (${res.status})`);
  return data.track as MusicTrack;
}

export async function fetchMusicStreamUrl(
  trackId: number | string,
  opts: FetchOpts = {},
): Promise<string> {
  const res = await musicFetch(`/music/stream-url/${trackId}`, opts);
  const data = await readJson(res);
  if (!res.ok) {
    const code = data.code ? ` [${data.code}]` : "";
    throw new Error((data.error || `Stream URL failed (${res.status})`) + code);
  }
  const url = data.url as string | undefined;
  if (!url) throw new Error("No stream URL");
  return absoluteMusicUrl(url) ?? url;
}

/** Personalized For You mix (interest + popular + recent). */
export async function fetchMusicForYou(
  opts: FetchOpts & { token: string; signal?: AbortSignal },
): Promise<MusicTrack[]> {
  const res = await musicFetch("/music/personalized", opts);
  if (res.status === 401 || res.status === 403) return [];
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `For You failed (${res.status})`);
  return Array.isArray(data.tracks) ? data.tracks : [];
}

/** Authenticated liked-tracks library (Favorites). */
export async function fetchMusicLibrary(opts: FetchOpts & { token: string }): Promise<MusicTrack[]> {
  const res = await musicFetch("/music/library", opts);
  if (res.status === 401 || res.status === 403) return [];
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Library failed (${res.status})`);
  return Array.isArray(data.tracks) ? data.tracks : [];
}

/** Server listening history (music_play_events). Falls back empty on 404. */
export async function fetchMusicHistory(
  opts: FetchOpts & { token: string; limit?: number },
): Promise<MusicTrack[]> {
  const q = opts.limit != null ? `?limit=${opts.limit}` : "";
  const res = await musicFetch(`/music/me/history${q}`, opts);
  if (res.status === 401 || res.status === 403 || res.status === 404) return [];
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `History failed (${res.status})`);
  return Array.isArray(data.tracks) ? data.tracks : [];
}

export async function fetchPlaylists(opts: FetchOpts = {}): Promise<MusicPlaylist[]> {
  const res = await musicFetch("/music/playlists", opts);
  if (res.status === 404) return [];
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Playlists failed (${res.status})`);
  return Array.isArray(data.playlists) ? data.playlists : [];
}

export async function fetchPlaylist(
  id: number | string,
  opts: FetchOpts = {},
): Promise<{ playlist: MusicPlaylist; tracks: MusicTrack[] }> {
  const res = await musicFetch(`/music/playlists/${id}`, opts);
  if (res.status === 404) {
    return {
      playlist: { id: Number(id), title: "Playlist", track_count: 0 },
      tracks: [],
    };
  }
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Playlist failed (${res.status})`);
  return {
    playlist: data.playlist ?? { id: Number(id), title: "Playlist" },
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
  };
}

export type TrackLikes = { count: number; liked: boolean };

export async function fetchTrackLikes(
  trackId: number | string,
  opts: FetchOpts = {},
): Promise<TrackLikes> {
  const res = await musicFetch(`/music/${trackId}/likes`, opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Likes failed (${res.status})`);
  return { count: Number(data.count) || 0, liked: Boolean(data.liked) };
}

export async function toggleTrackLike(
  trackId: number | string,
  opts: FetchOpts & { token: string },
): Promise<TrackLikes> {
  const res = await musicFetch(`/music/${trackId}/like`, { ...opts, method: "POST" });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Like failed (${res.status})`);
  return { count: Number(data.count) || 0, liked: Boolean(data.liked) };
}

export type UploadSignatureResponse = {
  backend: string;
  audio: { uploadUrl: string };
  cover: { uploadUrl: string } | null;
};

export async function requestMusicUploadSignature(
  body: {
    audio: { size: number; contentType: string; name?: string };
    cover?: { size: number; contentType: string; name?: string } | null;
  },
  opts: FetchOpts & { token: string },
): Promise<UploadSignatureResponse> {
  const res = await musicFetch("/music/upload-signature", {
    ...opts,
    method: "POST",
    body,
  });
  const data = await readJson(res);
  if (!res.ok) {
    const code = data.error === "ARTIST_AGREEMENT_REQUIRED" ? "ARTIST_AGREEMENT_REQUIRED" : null;
    throw new Error(code || data.error || `Upload signature failed (${res.status})`);
  }
  return data as UploadSignatureResponse;
}

export async function fetchArtistPlan(opts: FetchOpts & { token: string }): Promise<{
  canUpload: boolean;
  songCount?: number;
  freeSongLimit?: number;
  licensingAgreement?: {
    requiredVersion: string;
    signed: boolean;
    agreementId: string | null;
    expiresAt: string | null;
    verificationId: string | null;
  };
}> {
  const res = await musicFetch("/music/artist/plan", opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Artist plan failed (${res.status})`);
  return data;
}

export async function fetchLicensingAgreementPreview(opts: FetchOpts & { token: string }): Promise<{
  title: string;
  contractVersion: string;
  bodyTemplate: string;
  defaults: {
    artist_legal_name: string;
    artist_name: string;
    artist_email: string;
    artist_country: string;
    artist_address: string;
    artist_account_id: number;
  };
  activeAgreement: {
    agreementId: string;
    verificationId: string;
    contractVersion: string;
    effectiveDate: string;
    expiresAt: string;
    integrityHash: string;
    signedAt: string;
  } | null;
}> {
  const res = await musicFetch("/music/artist/licensing-agreement", opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Licensing agreement failed (${res.status})`);
  return data;
}

export async function signLicensingAgreement(
  body: Record<string, unknown>,
  opts: FetchOpts & { token: string },
): Promise<{ agreementId: string; verificationId: string; integrityHash?: string; expiresAt?: string }> {
  const res = await musicFetch("/music/artist/licensing-agreement/sign", {
    ...opts,
    method: "POST",
    body,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Sign agreement failed (${res.status})`);
  return {
    agreementId: data.agreement?.agreementId,
    verificationId: data.agreement?.verificationId,
    integrityHash: data.agreement?.integrityHash,
    expiresAt: data.agreement?.expiresAt,
  };
}

export async function registerMusicTrack(
  body: Record<string, unknown>,
  opts: FetchOpts & { token: string },
): Promise<MusicTrack> {
  const res = await musicFetch("/music/register", { ...opts, method: "POST", body });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Register failed (${res.status})`);
  return (data.track ?? data) as MusicTrack;
}

export function proxyUploadUrl(relative: string): string {
  if (relative.startsWith("http")) return relative;
  return `${musicMediaOrigin()}${relative.startsWith("/") ? relative : `/${relative}`}`;
}

/** Valid listen impression (≥30s) — feeds artist stats / CPM honesty. */
export async function reportMusicImpression(
  body: { trackId: number; sessionId: string; listeningSeconds: number },
  opts: FetchOpts = {},
): Promise<{ accepted: boolean; reason?: string }> {
  const res = await musicFetch("/music/impression", { ...opts, method: "POST", body });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Impression failed (${res.status})`);
  return {
    accepted: Boolean(data.accepted),
    reason: typeof data.reason === "string" ? data.reason : undefined,
  };
}

export async function fetchArtistStats(opts: FetchOpts & { token: string }): Promise<{
  tracks: any[];
  totals: { impressions: number; estimated: number; confirmed: number; cpm: number };
  freeLaunch?: boolean;
}> {
  const res = await musicFetch("/music/artist/stats", opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Artist stats failed (${res.status})`);
  return {
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
    totals: data.totals ?? { impressions: 0, estimated: 0, confirmed: 0, cpm: 0 },
    freeLaunch: data.freeLaunch !== false,
  };
}

/** Listener-owned playlists */
export async function fetchMyPlaylists(opts: FetchOpts & { token: string }): Promise<MusicPlaylist[]> {
  const res = await musicFetch("/music/me/playlists", opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `My playlists failed (${res.status})`);
  return Array.isArray(data.playlists) ? data.playlists : [];
}

export async function createMyPlaylist(
  body: { title: string; description?: string; is_public?: boolean; cover_url?: string | null },
  opts: FetchOpts & { token: string },
): Promise<MusicPlaylist> {
  const res = await musicFetch("/music/me/playlists", { ...opts, method: "POST", body });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Create playlist failed (${res.status})`);
  return data.playlist as MusicPlaylist;
}

export async function updateMyPlaylist(
  id: number | string,
  body: { title?: string; description?: string; is_public?: boolean; cover_url?: string | null },
  opts: FetchOpts & { token: string },
): Promise<MusicPlaylist> {
  const res = await musicFetch(`/music/me/playlists/${id}`, { ...opts, method: "PATCH", body });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Update playlist failed (${res.status})`);
  return data.playlist as MusicPlaylist;
}

export async function deleteMyPlaylist(
  id: number | string,
  opts: FetchOpts & { token: string },
): Promise<void> {
  const res = await musicFetch(`/music/me/playlists/${id}`, { ...opts, method: "DELETE" });
  if (!res.ok) {
    const data = await readJson(res);
    throw new Error(data.error || `Delete playlist failed (${res.status})`);
  }
}

export async function addTrackToMyPlaylist(
  playlistId: number | string,
  trackId: number,
  opts: FetchOpts & { token: string },
): Promise<void> {
  const res = await musicFetch(`/music/me/playlists/${playlistId}/tracks`, {
    ...opts,
    method: "POST",
    body: { trackId },
  });
  if (!res.ok) {
    const data = await readJson(res);
    throw new Error(data.error || `Add track failed (${res.status})`);
  }
}

export async function removeTrackFromMyPlaylist(
  playlistId: number | string,
  trackId: number,
  opts: FetchOpts & { token: string },
): Promise<void> {
  const res = await musicFetch(`/music/me/playlists/${playlistId}/tracks/${trackId}`, {
    ...opts,
    method: "DELETE",
  });
  if (!res.ok) {
    const data = await readJson(res);
    throw new Error(data.error || `Remove track failed (${res.status})`);
  }
}

export async function reorderMyPlaylistTracks(
  playlistId: number | string,
  trackIds: number[],
  opts: FetchOpts & { token: string },
): Promise<void> {
  const res = await musicFetch(`/music/me/playlists/${playlistId}/reorder`, {
    ...opts,
    method: "PUT",
    body: { trackIds },
  });
  if (!res.ok) {
    const data = await readJson(res);
    throw new Error(data.error || `Reorder failed (${res.status})`);
  }
}