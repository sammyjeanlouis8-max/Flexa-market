/**
 * Per-user "For You" ranking helpers + continuous personalized pagination.
 *
 * Two people in the same house with different accounts and different search
 * histories must see different top recommendations. Ranking is driven by each
 * user's own signals, not by household / IP / geo alone.
 */

export type WeightedSearchTerm = {
  query: string;
  /** Higher = searched more often by this user. */
  weight: number;
};

/**
 * Organic mix targets — less strict than 70/20/10 so brand-new listings
 * surface for other accounts (not only interest matches).
 * ~50% personalized / 20% popular / 30% recent.
 */
export const ORGANIC_FEED_MIX = {
  personalized: 0.5,
  popular: 0.2,
  recent: 0.3,
} as const;

/** Initial configurable interaction weights (not validated production metrics). */
export const RECOMMENDATION_WEIGHTS = {
  productView: 1,
  meaningfulView: 2,
  repeatView: 3,
  categorySearch: 5,
  favorite: 6,
  share: 7,
  sellerContact: 8,
  addToCart: 10,
  completedPurchase: 12,
  notInterested: -15,
} as const;

export type FeedMode = "for_you" | "newest" | "nearby" | "popular" | "promotions";

export const ALLOWED_FEED_MODES = new Set<FeedMode>([
  "for_you",
  "newest",
  "nearby",
  "popular",
  "promotions",
]);

/** Escape `%` / `_` so user search terms cannot widen ILIKE matches. */
export function escapeIlikePattern(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

/** Normalize multilingual search / title text (FR / HT / EN / ES). */
export function normalizeSearchText(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Exponential interest decay — recent signals outweigh old ones.
 * halfLifeDays=14 → weight halves every two weeks.
 */
export function calculateInterestDecay(
  createdAt: Date,
  now: Date = new Date(),
  halfLifeDays = 14,
): number {
  const timestamp = createdAt.getTime();
  if (
    !Number.isFinite(timestamp)
    || !Number.isFinite(now.getTime())
    || !Number.isFinite(halfLifeDays)
    || halfLifeDays <= 0
  ) {
    return 0;
  }
  const ageMs = Math.max(0, now.getTime() - timestamp);
  const ageDays = ageMs / 86_400_000;
  return Math.pow(0.5, ageDays / halfLifeDays);
}

/**
 * Score how well a listing matches this user's search history.
 * Exact normalized title hits outweigh substring / description hits.
 */
export function scoreSearchRelevance(
  title: string | null | undefined,
  description: string | null | undefined,
  terms: WeightedSearchTerm[],
  brand?: string | null,
  categoryName?: string | null,
): number {
  if (!terms.length) return 0;
  const titleNorm = normalizeSearchText(title ?? "");
  const descNorm = normalizeSearchText(description ?? "");
  const brandNorm = normalizeSearchText(brand ?? "");
  const catNorm = normalizeSearchText(categoryName ?? "");
  let score = 0;
  for (const term of terms) {
    const q = normalizeSearchText(term.query);
    if (q.length < 2) continue;
    const w = Math.max(1, term.weight);
    if (titleNorm === q) score += 14 * w;
    else if (titleNorm.includes(q)) score += 10 * w;
    else if (brandNorm && brandNorm.includes(q)) score += 8 * w;
    else if (catNorm && catNorm.includes(q)) score += 6 * w;
    else if (descNorm.includes(q)) score += 4 * w;
  }
  return score;
}

export type PersonalizedRankInput = {
  id: number;
  relevance: number;
  isBoosted: boolean;
  distanceKm: number | null;
  proximity: number;
  createdAt: Date | string | null;
};

/**
 * Stable sort: relevance first (per-user), then boost, then nearer, then newer.
 * Same household geo must not collapse distinct search preferences into one order.
 */
export function comparePersonalizedRank(a: PersonalizedRankInput, b: PersonalizedRankInput): number {
  if (b.relevance !== a.relevance) return b.relevance - a.relevance;
  if (Number(b.isBoosted) !== Number(a.isBoosted)) return Number(b.isBoosted) - Number(a.isBoosted);
  const da = a.distanceKm;
  const db = b.distanceKm;
  if (da != null && db != null && da !== db) return da - db;
  if (da != null && db == null) return -1;
  if (da == null && db != null) return 1;
  if (b.proximity !== a.proximity) return b.proximity - a.proximity;
  const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
  const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (tb !== ta) return tb - ta;
  return b.id - a.id;
}

export function sortPersonalizedRank<T extends PersonalizedRankInput>(rows: T[]): T[] {
  return [...rows].sort(comparePersonalizedRank);
}

export type RecommendationSignals = {
  searchRelevance: number;
  categoryInterest: number;
  brandInterest: number;
  cartInterest: number;
  favoriteInterest: number;
  purchaseInterest: number;
  proximityScore: number;
  freshnessScore: number;
  popularityScore: number;
  repetitionPenalty: number;
  negativeFeedbackPenalty: number;
};

function safeScore(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export function calculateRecommendationScore(signals: RecommendationSignals): number {
  // Freshness is weighted higher so newly published products climb for
  // viewers whose interests don't yet match the listing category.
  const score =
    safeScore(signals.searchRelevance) * 22
    + safeScore(signals.categoryInterest) * 14
    + safeScore(signals.cartInterest) * 12
    + safeScore(signals.favoriteInterest) * 10
    + safeScore(signals.purchaseInterest) * 8
    + safeScore(signals.brandInterest) * 7
    + safeScore(signals.proximityScore) * 8
    + safeScore(signals.freshnessScore) * 14
    + safeScore(signals.popularityScore) * 5
    - safeScore(signals.repetitionPenalty) * 25
    - safeScore(signals.negativeFeedbackPenalty) * 50;
  return Number(score.toFixed(4));
}

export type DiverseListing = {
  id: number;
  sellerId: number;
  categoryId: number | null;
};

/**
 * Soft diversity: max 2 from one seller in last 6, avoid 3 consecutive same category.
 * Deferred items remain available for later pages / fill.
 */
export function diversifyProducts<T extends DiverseListing>(
  candidates: T[],
  limit = 20,
  previousItems: T[] = [],
): T[] {
  const result: T[] = [];
  const deferred: T[] = [];
  const seen = new Set<number>(previousItems.map((item) => item.id));

  for (const item of candidates) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);

    const recent = [...previousItems.slice(-5), ...result.slice(-5)].slice(-5);
    const sellerCount = recent.filter((product) => product.sellerId === item.sellerId).length;
    const lastThree = recent.slice(-3);
    const repeatedCategory =
      item.categoryId != null
      && lastThree.length === 3
      && lastThree.every((product) => product.categoryId === item.categoryId);

    if (sellerCount >= 2 || repeatedCategory) {
      deferred.push(item);
      continue;
    }

    result.push(item);
    if (result.length >= limit) return result;
  }

  for (const item of deferred) {
    if (result.length >= limit) break;
    result.push(item);
  }
  return result;
}

/**
 * Mix personalized / popular / recent with configurable page size.
 * Discovery reserves three fresh slots. The personalized mix reserves one.
 * Music and home both depend on default limit=20.
 */
export function mixHomePicks<T extends { id: number }>(
  matched: T[],
  popular: T[],
  recent: T[],
  limit = 20,
  profile: "personalized" | "discovery" = "personalized",
): T[] {
  const pattern = profile === "discovery"
    ? [0, 0, 2, 0, 1, 0, 2, 0, 1, 2]
    : [0, 0, 0, 0, 1, 0, 0, 0, 1, 2];
  const pools = [matched, popular, recent];
  const offsets = [0, 0, 0];
  const used = new Set<number>();
  const result: T[] = [];
  const max = Math.max(0, Math.floor(Number(limit) || 20));

  function take(i: number) {
    while (offsets[i] < pools[i].length) {
      const item = pools[i][offsets[i]++];
      if (used.has(item.id)) continue;
      used.add(item.id);
      result.push(item);
      return true;
    }
    return false;
  }

  for (let n = 0; n < max; n++) {
    const slot = matched.length ? pattern[n % pattern.length] : (n % 2) + 1;
    if (!(take(slot) || take(2) || take((n % 2) + 1) || take(0))) break;
  }
  return result;
}

/**
 * First-page exploration: weave newest marketplace listings into early slots
 * so brand-new posts are visible to other accounts (not only the seller / interest matches).
 * `pinCount` keeps seller own-pins (or other reserved prefix) at the front.
 */
export function injectFreshExploration<T extends { id: number }>(
  page: T[],
  fresh: T[],
  opts: { maxFresh?: number; limit?: number; pinCount?: number } = {},
): T[] {
  const maxFresh = Math.max(0, Math.floor(opts.maxFresh ?? 4));
  const limit = Math.max(0, Math.floor((opts.limit ?? page.length) || 20));
  const pinCount = Math.min(Math.max(0, Math.floor(opts.pinCount ?? 0)), page.length);
  if (!maxFresh || !fresh.length || limit === 0) return page.slice(0, limit);

  const pins = page.slice(0, pinCount);
  const rest = page.slice(pinCount);
  const used = new Set(page.map((p) => p.id));
  const inject = fresh.filter((f) => !used.has(f.id)).slice(0, maxFresh);
  if (!inject.length) return page.slice(0, limit);

  const woven: T[] = [];
  let ii = 0;
  let ri = 0;
  while (pins.length + woven.length < limit && (ri < rest.length || ii < inject.length)) {
    // fresh, rest, rest, fresh, …
    if (ii < inject.length && woven.length % 3 === 0) {
      woven.push(inject[ii++]);
      continue;
    }
    if (ri < rest.length) {
      woven.push(rest[ri++]);
      continue;
    }
    if (ii < inject.length) {
      woven.push(inject[ii++]);
      continue;
    }
    break;
  }
  return [...pins, ...woven].slice(0, limit);
}

/** Encode a stable opaque cursor bound to user / mode / country / session. */
export function encodeFeedCursor(payload: {
  userId: number;
  mode: string;
  country: string;
  offset: number;
  sessionId: string;
}): string {
  const raw = JSON.stringify({
    v: 1,
    u: payload.userId,
    m: payload.mode,
    c: payload.country,
    o: Math.max(0, Math.floor(payload.offset)),
    s: String(payload.sessionId || "").slice(0, 64),
  });
  return Buffer.from(raw, "utf8").toString("base64url");
}

export function decodeFeedCursor(
  raw: string | null | undefined,
  expect: { userId: number; mode: string; country: string; sessionId?: string },
): { offset: number; sessionId: string } | null {
  if (!raw) return { offset: 0, sessionId: expect.sessionId || `s-${expect.userId}` };
  try {
    const parsed = JSON.parse(Buffer.from(String(raw), "base64url").toString("utf8")) as {
      v?: number;
      u?: number;
      m?: string;
      c?: string;
      o?: number;
      s?: string;
    };
    if (parsed.v !== 1) return null;
    if (Number(parsed.u) !== Number(expect.userId)) return null;
    if (String(parsed.m) !== String(expect.mode)) return null;
    if (String(parsed.c) !== String(expect.country)) return null;
    if (expect.sessionId && parsed.s && parsed.s !== expect.sessionId) return null;
    const offset = Number(parsed.o);
    if (!Number.isFinite(offset) || offset < 0) return null;
    return {
      offset: Math.floor(offset),
      sessionId: String(parsed.s || expect.sessionId || `s-${expect.userId}`),
    };
  } catch {
    return null;
  }
}

export function clampFeedLimit(raw: unknown, fallback = 20): number {
  const n = Number(raw ?? fallback);
  if (!Number.isSafeInteger(n)) return fallback;
  return Math.min(50, Math.max(1, n));
}

export function parseFeedMode(raw: unknown): FeedMode {
  const mode = String(raw || "for_you");
  return ALLOWED_FEED_MODES.has(mode as FeedMode) ? (mode as FeedMode) : "for_you";
}

/** Cap repeated listing signals within a session (prevent score inflation). */
export function cappedSignalWeight(
  rawWeight: number,
  occurrenceCount: number,
  maxOccurrences = 3,
): number {
  const n = Math.max(0, Math.min(maxOccurrences, Math.floor(occurrenceCount)));
  if (n <= 0) return 0;
  // Diminishing returns: 1 + 0.5 + 0.25 …
  let factor = 0;
  for (let i = 0; i < n; i++) factor += Math.pow(0.5, i);
  return rawWeight * factor;
}

export function whyThisProductReasons(input: {
  searchHit: boolean;
  favoriteRelated: boolean;
  categoryRelated: boolean;
  nearby: boolean;
  isNew: boolean;
  isSponsored: boolean;
}): string[] {
  const reasons: string[] = [];
  if (input.isSponsored) reasons.push("sponsored");
  if (input.searchHit) reasons.push("recent_searches");
  if (input.favoriteRelated) reasons.push("similar_favorites");
  if (input.categoryRelated) reasons.push("browsed_categories");
  if (input.nearby) reasons.push("popular_nearby");
  if (input.isNew) reasons.push("new_on_flexa");
  return reasons.slice(0, 3);
}
