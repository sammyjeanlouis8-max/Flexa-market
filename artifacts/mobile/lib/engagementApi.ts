/** Product + music social engagement client (native). */
import { getApiBase } from "./api";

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

export async function fetchListingEngagement(
  listingId: number,
  token?: string | null,
): Promise<ListingEngagement> {
  const res = await fetch(`${getApiBase()}/listings/${listingId}/engagement`, {
    headers: authHeaders(token, false),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load engagement");
  return data as ListingEngagement;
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

export function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n < 1000) return String(Math.max(0, Math.floor(n || 0)));
  if (n < 1_000_000) {
    const v = n / 1000;
    return `${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}K`;
  }
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}
