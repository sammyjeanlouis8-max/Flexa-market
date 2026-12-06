/** Product + music social engagement client (native). */
import { getApiBase } from "./api";

const ENGAGEMENT_TIMEOUT_MS = 8_000;
const ENGAGEMENT_MAX_ATTEMPTS = 2;

function authHeaders(token?: string | null, json = true): HeadersInit {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export type ListingEngagement = {
  listingId: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  ratingAvg: number;
  ratingCount: number;
  likeCountLabel?: string;
  dislikeCountLabel?: string;
  commentCountLabel?: string;
  myReaction: "like" | "dislike" | null;
  myRating: number | null;
  canRate: boolean;
  distribution: Record<string, number>;
  distributionPct: Record<string, number>;
};

/** Safe zeroed engagement used when the optional social API is down / missing. */
export function emptyListingEngagement(listingId: number): ListingEngagement {
  return {
    listingId,
    likeCount: 0,
    dislikeCount: 0,
    commentCount: 0,
    ratingAvg: 0,
    ratingCount: 0,
    myReaction: null,
    myRating: null,
    canRate: false,
    distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
    distributionPct: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal | null,
): Promise<Response> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
  }
}

export async function fetchListingEngagement(
  listingId: number,
  token?: string | null,
  opts?: { signal?: AbortSignal | null; timeoutMs?: number; retries?: number },
): Promise<ListingEngagement> {
  const timeoutMs = opts?.timeoutMs ?? ENGAGEMENT_TIMEOUT_MS;
  const maxAttempts = Math.max(1, (opts?.retries ?? ENGAGEMENT_MAX_ATTEMPTS - 1) + 1);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (opts?.signal?.aborted) {
      throw new Error("Engagement request cancelled");
    }
    try {
      const res = await fetchWithTimeout(
        `${getApiBase()}/listings/${listingId}/engagement`,
        { headers: authHeaders(token, false) },
        timeoutMs,
        opts?.signal,
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // 404/501 = route not deployed yet — do not retry forever.
        if (res.status === 404 || res.status === 501 || res.status === 502) {
          throw new Error(data.error || `Engagement unavailable (${res.status})`);
        }
        throw new Error(data.error || "Failed to load engagement");
      }
      return data as ListingEngagement;
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (opts?.signal?.aborted) throw lastError;
      // Only retry transient failures once.
      const transient =
        /abort|network|timeout|failed to fetch|503|504/i.test(lastError.message) ||
        lastError.name === "AbortError";
      if (!transient || attempt >= maxAttempts - 1) break;
    }
  }
  throw lastError ?? new Error("Failed to load engagement");
}

export async function setListingReaction(
  listingId: number,
  reaction: "like" | "dislike" | null,
  token: string,
) {
  const res = await fetch(`${getApiBase()}/listings/${listingId}/reactions`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ reaction }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to update reaction");
  return data as {
    myReaction: "like" | "dislike" | null;
    likeCount: number;
    dislikeCount: number;
  };
}

export async function submitListingRating(
  listingId: number,
  rating: number,
  comment: string,
  token: string,
) {
  const res = await fetch(`${getApiBase()}/listings/${listingId}/ratings`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ rating, comment }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to submit rating");
  return data;
}

export type MusicEngagement = {
  playCount: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  followerCount: number;
  liked: boolean;
  disliked: boolean;
  following: boolean;
  artistUserId: number | null;
};

export async function fetchMusicEngagement(
  trackId: number,
  token?: string | null,
): Promise<MusicEngagement> {
  const res = await fetch(`${getApiBase()}/music/${trackId}/engagement`, {
    headers: authHeaders(token, false),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load music engagement");
  return data as MusicEngagement;
}

export async function reportMusicPlayProgress(input: {
  trackId: number;
  sessionId: string;
  listenedMs: number;
  durationMs?: number;
  completed?: boolean;
  token?: string | null;
}) {
  const res = await fetch(`${getApiBase()}/music/${input.trackId}/play-progress`, {
    method: "POST",
    headers: authHeaders(input.token),
    body: JSON.stringify({
      sessionId: input.sessionId,
      listenedMs: input.listenedMs,
      durationMs: input.durationMs ?? 0,
      completed: !!input.completed,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to report play");
  return data as { counted: boolean; playCount: number };
}

export async function toggleMusicDislike(trackId: number, token: string) {
  const res = await fetch(`${getApiBase()}/music/${trackId}/dislike`, {
    method: "POST",
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to dislike");
  return data;
}

export async function fetchMusicComments(trackId: number, sort = "newest") {
  const res = await fetch(
    `${getApiBase()}/music/${trackId}/comments?sort=${encodeURIComponent(sort)}`,
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load comments");
  return (data.comments || []) as any[];
}

export async function postMusicComment(
  trackId: number,
  body: { content: string; parentId?: number; timestampMs?: number },
  token: string,
) {
  const res = await fetch(`${getApiBase()}/music/${trackId}/comments`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to post comment");
  return data;
}

export async function toggleArtistFollow(artistUserId: number, following: boolean, token: string) {
  const res = await fetch(`${getApiBase()}/users/${artistUserId}/follow`, {
    method: following ? "DELETE" : "POST",
    headers: authHeaders(token, false),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to update follow");
  return data;
}

export async function setMusicCommentReaction(
  commentId: number,
  reaction: "like" | "dislike" | null,
  token: string,
) {
  const res = await fetch(`${getApiBase()}/music/comments/${commentId}/reactions`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ reaction }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to react");
  return data;
}

export async function reportContent(
  input: { targetType: string; targetId: number; reason: string },
  token: string,
) {
  const res = await fetch(`${getApiBase()}/reports`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to report");
  return data;
}

/** Block a user (marketplace UGC safety — Apple 1.2 / Play UGC). */
export async function blockUser(userId: number, token: string) {
  const res = await fetch(`${getApiBase()}/users/${userId}/block`, {
    method: "POST",
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 409) {
    throw new Error((data as { error?: string }).error || "Failed to block user");
  }
  return data;
}

export function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n < 1000) return String(Math.max(0, Math.floor(n || 0)));
  if (n < 1_000_000) {
    const v = n / 1000;
    return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}K`;
  }
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}
