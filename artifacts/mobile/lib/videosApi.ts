import { getApiBase } from "./api";
import { resolveMediaUrl } from "./mediaUrl";

import { getOrCreateBoostGuestId } from "./boostGuestId";

export type PromoVideo = {
  id: number;
  listingId?: number;
  title?: string | null;
  description?: string | null;
  videoUrl?: string | null;
  thumbnail?: string | null;
  thumbnailUrl?: string | null;
  posterUrl?: string | null;
  boostImageUrl?: string | null;
  sellerId?: number | null;
  sellerName?: string | null;
  sellerAvatar?: string | null;
  sellerIsVerified?: boolean;
  sellerIsFollowing?: boolean;
  price?: number | null;
  currency?: string | null;
  impressions?: number;
  clicks?: number;
  viewCount?: number;
  likeCount?: number;
  isLiked?: boolean;
  commentCount?: number;
  sharesCount?: number;
  saveCount?: number;
  isSaved?: boolean;
  isVideoOnly?: boolean;
  isBoosted?: boolean;
  boostEndAt?: string | null;
  durationSec?: number | null;
  country?: string | null;
  stockQuantity?: number | null;
};

export type RandomBoostAd = {
  id: number;
  title: string;
  price?: number | null;
  thumbnail: string | null;
  boostVideoUrl: string | null;
  boostImageUrl?: string | null;
  adFormat?: string | null;
  sellerName: string | null;
  sellerId?: number | null;
  boostCtaType: string | null;
  boostExternalLink: string | null;
  boostWhatsappNumber: string | null;
  boostCtaText: string | null;
  status?: string | null;
  isVideoOnly?: boolean;
};

export type PromoComment = {
  id: number;
  listingId: number;
  userId: number;
  userName: string;
  userAvatar: string | null;
  content: string;
  parentId?: number | null;
  likeCount?: number;
  isLiked?: boolean;
  isLikedByMe?: boolean;
  isDeleted?: boolean;
  isEdited?: boolean;
  isVerifiedBuyer?: boolean;
  userIsVerified?: boolean;
  createdAt?: string;
  editedAt?: string | null;
  replies?: PromoComment[];
};

export type ListingCommentsPage = {
  comments: PromoComment[];
  total: number;
  hasMore: boolean;
  limit: number;
  offset: number;
};

export type FeedSort = "all" | "following" | "trending" | "new" | "mine";

type AuthOpts = { token?: string | null; signal?: AbortSignal };

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function authHeaders(token?: string | null, json = false): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (json) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/** Cloudinary video → still poster when listing images are missing (mirrors API feed). */
export function cloudinaryVideoPoster(videoUrl: string | null | undefined): string | null {
  if (!videoUrl) return null;
  if (!videoUrl.includes("res.cloudinary.com") || !videoUrl.includes("/video/upload/")) {
    return null;
  }
  return videoUrl
    .replace("/video/upload/", "/video/upload/so_0,w_360,h_640,c_fill,q_70/")
    .replace(/\.(mp4|webm|mov|avi|mkv)(\?.*)?$/i, ".jpg");
}

/** Resolve home/feed poster: boostImage → thumbnail → gallery → Cloudinary still → empty. */
export function resolvePromoVideoPoster(video: {
  thumbnailUrl?: string | null;
  thumbnail?: string | null;
  posterUrl?: string | null;
  boostImageUrl?: string | null;
  images?: string[] | null;
  videoUrl?: string | null;
}): string {
  const galleryFirst = Array.isArray(video.images)
    ? video.images.find((u) => typeof u === "string" && u.trim().length > 0)
    : null;
  const direct =
    resolveMediaUrl(
      video.boostImageUrl
        || video.thumbnailUrl
        || video.thumbnail
        || video.posterUrl
        || galleryFirst,
    )
    || video.boostImageUrl
    || video.thumbnailUrl
    || video.thumbnail
    || video.posterUrl
    || galleryFirst
    || "";
  if (direct) return direct;
  const videoUrl = resolveMediaUrl(video.videoUrl) || video.videoUrl || "";
  return cloudinaryVideoPoster(videoUrl) || "";
}

export function isLiveBoost(video: PromoVideo, now = Date.now()): boolean {
  return video.isBoosted !== false && (!video.boostEndAt || Date.parse(video.boostEndAt) > now);
}

function normalizeVideo(raw: any): PromoVideo {
  const id = Number(raw.id);
  const videoUrl = resolveMediaUrl(raw.videoUrl || raw.boostVideoUrl) ?? raw.videoUrl ?? null;
  const galleryFirst = Array.isArray(raw.images)
    ? raw.images.find((u: unknown) => typeof u === "string" && String(u).trim().length > 0)
    : null;
  const thumb =
    resolveMediaUrl(
      raw.boostImageUrl
        || raw.thumbnailUrl
        || raw.thumbnail
        || raw.posterUrl
        || galleryFirst,
    )
    ?? cloudinaryVideoPoster(videoUrl)
    ?? null;
  return {
    id,
    listingId: raw.listingId != null ? Number(raw.listingId) : id,
    title: raw.title ?? null,
    description: raw.description ?? null,
    videoUrl,
    thumbnail: thumb,
    thumbnailUrl: thumb,
    posterUrl: thumb,
    boostImageUrl: resolveMediaUrl(raw.boostImageUrl) ?? raw.boostImageUrl ?? null,
    sellerId: raw.sellerId ?? null,
    sellerName: raw.sellerName ?? null,
    sellerAvatar: resolveMediaUrl(raw.sellerAvatar) ?? raw.sellerAvatar ?? null,
    sellerIsVerified: !!raw.sellerIsVerified,
    sellerIsFollowing: !!raw.sellerIsFollowing,
    price: raw.price ?? null,
    currency: raw.currency ?? null,
    impressions: raw.impressions ?? raw.viewCount ?? 0,
    clicks: raw.clicks ?? 0,
    viewCount: Number(raw.viewCount ?? raw.impressions ?? 0),
    likeCount: Number(raw.likeCount ?? raw.favoriteCount ?? 0),
    isLiked: !!raw.isLiked,
    commentCount: Number(raw.commentCount ?? 0),
    sharesCount: Number(raw.sharesCount ?? 0),
    saveCount: Number(raw.saveCount ?? 0),
    isSaved: !!raw.isSaved,
    isVideoOnly: !!raw.isVideoOnly || raw.status === "hidden",
    isBoosted: raw.isBoosted !== false,
    boostEndAt: raw.boostEndAt ?? raw.boostExpiresAt ?? null,
    durationSec: raw.durationSec ?? raw.duration ?? null,
    country: raw.country ?? null,
    stockQuantity: raw.stockQuantity ?? null,
  };
}

export async function fetchVideosFeed(
  params: {
    country?: string;
    allCountries?: boolean;
    page?: number;
    limit?: number;
    sort?: FeedSort | string;
    q?: string;
    seed?: number;
    exclude?: number[];
    selected?: number;
    placement?: "home";
    viewerKey?: string;
  } = {},
  opts: AuthOpts = {},
): Promise<{
  videos: PromoVideo[];
  hasMore: boolean;
  nextPage: number | null;
  requiresAuth?: boolean;
}> {
  const q = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 12),
  });
  if (params.allCountries) q.set("allCountries", "1");
  else if (params.country) q.set("country", params.country);
  if (params.sort) q.set("sort", params.sort);
  if (params.q) q.set("q", params.q);
  if (params.seed != null) q.set("seed", String(params.seed));
  if (params.selected) q.set("selected", String(params.selected));
  if (params.exclude?.length) q.set("exclude", params.exclude.join(","));
  if (params.placement) q.set("placement", params.placement);
  if (params.viewerKey) q.set("viewerKey", params.viewerKey);

  const res = await fetch(`${getApiBase()}/videos/feed?${q}`, {
    headers: authHeaders(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Videos feed failed (${res.status})`);
  const videos = (Array.isArray(data.videos) ? data.videos : []).map(normalizeVideo)
    .filter((video: PromoVideo) => params.sort === "mine" || isLiveBoost(video));
  return {
    videos,
    hasMore: !!data.hasMore,
    nextPage: data.nextPage ?? null,
    requiresAuth: !!data.requiresAuth,
  };
}

export async function fetchRandomBoostAd(
  params: {
    country?: string;
    allCountries?: boolean;
    videoOnly?: boolean;
    lat?: number | null;
    lng?: number | null;
    accuracyM?: number | null;
    capturedAt?: number | null;
    gpsAllowed?: boolean;
  } = {},
  opts: AuthOpts = {},
): Promise<RandomBoostAd | null> {
  const q = new URLSearchParams();
  if (params.allCountries) q.set("allCountries", "1");
  else if (params.country) q.set("country", params.country);
  if (params.videoOnly) q.set("videoOnly", "1");
  if (params.gpsAllowed === true) q.set("gpsAllowed", "1");
  if (params.gpsAllowed === false) q.set("gpsAllowed", "0");
  if (params.lat != null && Number.isFinite(params.lat)) q.set("lat", String(params.lat));
  if (params.lng != null && Number.isFinite(params.lng)) q.set("lng", String(params.lng));
  if (params.accuracyM != null && Number.isFinite(params.accuracyM)) {
    q.set("accuracyM", String(params.accuracyM));
  }
  if (params.capturedAt != null && Number.isFinite(params.capturedAt)) {
    q.set("capturedAt", String(Math.round(params.capturedAt)));
  }
  const res = await fetch(`${getApiBase()}/boost/random-video?${q}`, {
    headers: authHeaders(opts.token),
    signal: opts.signal,
  });
  if (res.status === 204 || res.status === 404) return null;
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Random boost failed (${res.status})`);
  const listing = data.listing || data;
  if (!listing?.id) return null;
  return {
    id: Number(listing.id),
    title: listing.title || "Sponsored",
    price: listing.price ?? null,
    thumbnail: resolveMediaUrl(listing.thumbnail) ?? listing.thumbnail ?? null,
    boostVideoUrl: resolveMediaUrl(listing.boostVideoUrl) ?? listing.boostVideoUrl ?? null,
    boostImageUrl: resolveMediaUrl(listing.boostImageUrl) ?? listing.boostImageUrl ?? null,
    adFormat: listing.adFormat ?? null,
    sellerName: listing.sellerName ?? null,
    sellerId: listing.sellerId ?? null,
    boostCtaType: listing.boostCtaType ?? null,
    boostExternalLink: listing.boostExternalLink ?? null,
    boostWhatsappNumber: listing.boostWhatsappNumber ?? null,
    boostCtaText: listing.boostCtaText ?? null,
    status: listing.status ?? null,
    isVideoOnly: !!listing.isVideoOnly || listing.status === "hidden",
  };
}

export async function trackVideoImpression(
  listingId: number,
  opts: AuthOpts & { source?: string; viewerKey?: string; country?: string; played?: boolean } = {},
): Promise<void> {
  const body: Record<string, string> = {
    source: opts.source || "promo_feed",
  };
  if (opts.played) body.played = "true";
  if (!opts.token) body.viewerKey = opts.viewerKey || await getOrCreateBoostGuestId();
  if (opts.country) body.country = opts.country;
  await fetch(`${getApiBase()}/videos/${listingId}/impression`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    body: JSON.stringify(body),
    signal: opts.signal,
  }).catch(() => {});
}

export async function trackBoosterEvent(
  listingId: number,
  type: "view" | "click" | "skip" | "video_view",
  opts: AuthOpts = {},
): Promise<void> {
  await fetch(`${getApiBase()}/booster/events`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    body: JSON.stringify({ listingId, type }),
    signal: opts.signal,
  }).catch(() => {});
}

export async function trackBuyClick(
  listingId: number,
  opts: AuthOpts = {},
): Promise<void> {
  await fetch(`${getApiBase()}/videos/${listingId}/buy-click`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    body: "{}",
    signal: opts.signal,
  }).catch(() => {});
}

export async function sharePromoVideo(
  listingId: number,
  opts: AuthOpts = {},
): Promise<void> {
  await fetch(`${getApiBase()}/listings/${listingId}/share`, {
    method: "POST",
    headers: authHeaders(opts.token),
    signal: opts.signal,
  }).catch(() => {});
}

/** Persist promo video to TikTok-style Saves (bookmark). */
export async function savePromoVideo(
  listingId: number,
  opts: AuthOpts = {},
): Promise<void> {
  const res = await fetch(`${getApiBase()}/video-saves/${listingId}`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    body: "{}",
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);
}

export async function unsavePromoVideo(
  listingId: number,
  opts: AuthOpts = {},
): Promise<void> {
  const res = await fetch(`${getApiBase()}/video-saves/${listingId}`, {
    method: "DELETE",
    headers: authHeaders(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Unsave failed (${res.status})`);
}

function mapComment(c: any, listingId: number, parentFallback?: number): PromoComment {
  const liked = !!(c.isLikedByMe ?? c.isLiked);
  return {
    id: Number(c.id),
    listingId: Number(c.listingId ?? listingId),
    userId: Number(c.userId),
    userName: c.userName || c.user?.name || "User",
    userAvatar: resolveMediaUrl(c.userAvatar || c.user?.avatar) ?? null,
    content: c.content || "",
    parentId: c.parentId ?? parentFallback ?? null,
    likeCount: Number(c.likeCount ?? 0),
    isLiked: liked,
    isLikedByMe: liked,
    isDeleted: !!c.isDeleted,
    isEdited: !!c.isEdited,
    isVerifiedBuyer: !!c.isVerifiedBuyer,
    userIsVerified: !!c.userIsVerified,
    createdAt: c.createdAt,
    editedAt: c.editedAt ?? null,
    replies: Array.isArray(c.replies) ? c.replies.map((r: any) => mapComment(r, listingId, Number(c.id))) : [],
  };
}

export async function fetchListingComments(
  listingId: number,
  opts: AuthOpts & { limit?: number; offset?: number; sort?: string } = {},
): Promise<PromoComment[]> {
  const page = await fetchListingCommentsPage(listingId, opts);
  return page.comments;
}

export async function fetchListingCommentsPage(
  listingId: number,
  opts: AuthOpts & { limit?: number; offset?: number; sort?: string } = {},
): Promise<ListingCommentsPage> {
  const q = new URLSearchParams();
  if (opts.limit != null) q.set("limit", String(opts.limit));
  if (opts.offset != null) q.set("offset", String(opts.offset));
  if (opts.sort) q.set("sort", opts.sort);
  const qs = q.toString();
  const res = await fetch(`${getApiBase()}/listings/${listingId}/comments${qs ? `?${qs}` : ""}`, {
    headers: authHeaders(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Comments failed (${res.status})`);
  const list = Array.isArray(data) ? data : Array.isArray(data.comments) ? data.comments : [];
  const comments = list.map((c: any) => mapComment(c, listingId));
  return {
    comments,
    total: Number(data.total ?? comments.length),
    hasMore: !!data.hasMore,
    limit: Number(data.limit ?? opts.limit ?? comments.length),
    offset: Number(data.offset ?? opts.offset ?? 0),
  };
}

export async function postListingComment(
  listingId: number,
  content: string,
  opts: AuthOpts & { parentId?: number | null },
): Promise<PromoComment> {
  if (!opts.token) throw new Error("Sign in required");
  const res = await fetch(`${getApiBase()}/listings/${listingId}/comments`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    body: JSON.stringify({ content, parentId: opts.parentId ?? undefined }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Could not post comment (${res.status})`);
  return {
    id: Number(data.id),
    listingId,
    userId: Number(data.userId),
    userName: data.userName || "You",
    userAvatar: resolveMediaUrl(data.userAvatar) ?? null,
    content: data.content || content,
    parentId: data.parentId ?? opts.parentId ?? null,
    likeCount: 0,
    isLiked: false,
    createdAt: data.createdAt,
  };
}

export async function deleteListingComment(
  commentId: number,
  opts: AuthOpts & { token: string },
): Promise<void> {
  const res = await fetch(`${getApiBase()}/comments/${commentId}`, {
    method: "DELETE",
    headers: authHeaders(opts.token),
    signal: opts.signal,
  });
  if (!res.ok) {
    const data = await readJson(res);
    throw new Error(data.error || `Could not delete comment (${res.status})`);
  }
}

export async function patchListingComment(
  commentId: number,
  content: string,
  opts: AuthOpts & { token: string },
): Promise<{ id: number; content: string; isEdited: boolean; editedAt?: string }> {
  const res = await fetch(`${getApiBase()}/comments/${commentId}`, {
    method: "PATCH",
    headers: authHeaders(opts.token, true),
    body: JSON.stringify({ content }),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Could not edit comment (${res.status})`);
  return {
    id: Number(data.id),
    content: data.content || content,
    isEdited: data.isEdited !== false,
    editedAt: data.editedAt,
  };
}

export async function likeListingComment(
  commentId: number,
  liked: boolean,
  opts: AuthOpts & { token: string },
): Promise<{ likeCount: number; isLikedByMe: boolean }> {
  const res = await fetch(`${getApiBase()}/comments/${commentId}/like`, {
    method: liked ? "POST" : "DELETE",
    headers: authHeaders(opts.token),
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Could not update like (${res.status})`);
  return {
    likeCount: Number(data.likeCount ?? 0),
    isLikedByMe: !!(data.isLikedByMe ?? data.isLiked ?? liked),
  };
}

export async function reportListing(
  listingId: number,
  reason: string,
  opts: AuthOpts & { token: string },
): Promise<void> {
  const res = await fetch(`${getApiBase()}/reports`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    body: JSON.stringify({
      targetType: "listing",
      targetId: listingId,
      reason,
    }),
    signal: opts.signal,
  });
  if (!res.ok && res.status !== 409) {
    const data = await readJson(res);
    throw new Error(data.error || `Report failed (${res.status})`);
  }
}

export async function reportUser(
  userId: number,
  reason: string,
  opts: AuthOpts & { token: string },
): Promise<void> {
  const res = await fetch(`${getApiBase()}/reports`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    body: JSON.stringify({
      targetType: "user",
      targetId: userId,
      reason,
    }),
    signal: opts.signal,
  });
  if (!res.ok && res.status !== 409) {
    const data = await readJson(res);
    throw new Error(data.error || `Report failed (${res.status})`);
  }
}

export async function blockUser(
  userId: number,
  opts: AuthOpts & { token: string },
): Promise<void> {
  const res = await fetch(`${getApiBase()}/users/${userId}/block`, {
    method: "POST",
    headers: authHeaders(opts.token, true),
    signal: opts.signal,
  });
  if (!res.ok && res.status !== 409) {
    const data = await readJson(res);
    throw new Error(data.error || `Block failed (${res.status})`);
  }
}

export function formatDuration(sec?: number | null): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function formatCompactCount(n?: number | null): string {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(v));
}

export function sellerHandle(name?: string | null, sellerId?: number | null): string {
  const raw = (name || "").trim().replace(/\s+/g, "");
  if (raw) return `@${raw}`;
  if (sellerId) return `@seller${sellerId}`;
  return "@seller";
}

export function buildPromoShareUrl(listingId: number): string {
  // OG card URL — WhatsApp shows listing photo; humans redirect to watch page.
  return `https://flexamarket.com/api/og/video/${listingId}`;
}
