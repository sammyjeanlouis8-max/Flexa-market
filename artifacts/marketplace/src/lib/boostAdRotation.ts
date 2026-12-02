/**
 * Automatic promotional interstitial rotation.
 *
 * Exposure history is persisted locally (survives force-close) and scoped to
 * the signed-in account (or a stable guest device id) AND the current browsing
 * country. An exposure is only recorded when playback actually begins on
 * screen — fetch/preload does not count. History is separate from billable
 * booster view counters.
 */

/** Global pause between any automatic interstitial (different creatives may rotate sooner). */
export const BOOST_AD_INTERVAL_MS = 5 * 60_000;
/** Minimum gap before the same video may auto-repeat for one viewer. */
export const BOOST_AD_SAME_VIDEO_COOLDOWN_MS = 30 * 60_000;
/** Rolling window for per-video automatic impression caps. */
export const BOOST_AD_ROLLING_WINDOW_MS = 24 * 60 * 60_000;
/** Max automatic impressions per viewer per video per rolling 24h. */
export const BOOST_AD_MAX_IMPRESSIONS_PER_VIDEO_24H = 3;
export const BOOST_AD_COOLDOWN_KEY_PREFIX = "flexamarket_boost_last_shown_";
/** Legacy global cooldown key — cleared on country switch for older clients. */
export const BOOST_AD_COOLDOWN_KEY = "flexamarket_boost_last_shown";
export const BOOST_AD_ROTATION_KEY_PREFIX = "flexamarket_boost_rotation_";
/** Full exposure log (allows duplicate video ids) for frequency caps. */
export const BOOST_AD_EXPOSURE_LOG_KEY_PREFIX = "flexamarket_boost_exposure_log_";
export const BOOST_AD_GUEST_ID_KEY = "flexamarket_boost_guest_id";
/** Reuse the registration fingerprint id when present. */
export const BOOST_AD_LEGACY_DEVICE_ID_KEY = "bh_device_id";
export const BOOST_AD_MAX_HISTORY = 20;
export const BOOST_AD_MAX_EXPOSURE_LOG = 80;

export type BoostExposure = { id: number; at: number };

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private / quota */
  }
}

function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* private */
  }
}

/** Normalize browsing country for storage keys (empty → unknown). */
export function normalizeBoostBrowsingCountry(
  country?: string | null,
): string {
  const c = (country ?? "").trim().toLowerCase();
  return c || "unknown";
}

/** Stable local guest identity for rotation when no account is signed in. */
export function getOrCreateBoostGuestId(): string {
  const existing =
    safeGet(BOOST_AD_GUEST_ID_KEY) || safeGet(BOOST_AD_LEGACY_DEVICE_ID_KEY);
  if (existing) {
    if (!safeGet(BOOST_AD_GUEST_ID_KEY)) safeSet(BOOST_AD_GUEST_ID_KEY, existing);
    return existing;
  }
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `guest_${crypto.randomUUID()}`
      : `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  safeSet(BOOST_AD_GUEST_ID_KEY, id);
  return id;
}

/**
 * Scope key for the signed-in user (or stable guest id) + browsing country.
 * Country switch must not reuse another market's playback history.
 */
export function getBoostViewerScopeKey(
  userId?: number | null,
  browsingCountry?: string | null,
): string {
  const country = normalizeBoostBrowsingCountry(browsingCountry);
  const viewer =
    userId != null && Number.isFinite(userId) && userId > 0
      ? `user_${userId}`
      : `guest_${getOrCreateBoostGuestId()}`;
  return `${viewer}|${country}`;
}

export function boostRotationStorageKey(scopeKey: string): string {
  return `${BOOST_AD_ROTATION_KEY_PREFIX}${scopeKey}`;
}

export function boostCooldownStorageKey(scopeKey: string): string {
  return `${BOOST_AD_COOLDOWN_KEY_PREFIX}${scopeKey}`;
}

export function boostExposureLogStorageKey(scopeKey: string): string {
  return `${BOOST_AD_EXPOSURE_LOG_KEY_PREFIX}${scopeKey}`;
}

/** Parse and normalize persisted exposure history (most recent first). */
export function parseBoostRotationHistory(raw: string | null): BoostExposure[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: BoostExposure[] = [];
    const seen = new Set<number>();
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const id = Number((entry as BoostExposure).id);
      const at = Number((entry as BoostExposure).at);
      if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(at)) continue;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, at });
    }
    return out
      .sort((a, b) => b.at - a.at || b.id - a.id)
      .slice(0, BOOST_AD_MAX_HISTORY);
  } catch {
    return [];
  }
}

export function getBoostRotationHistory(scopeKey: string): BoostExposure[] {
  return parseBoostRotationHistory(safeGet(boostRotationStorageKey(scopeKey)));
}

/** Parse exposure log preserving duplicate video ids (most recent first). */
export function parseBoostExposureLog(raw: string | null): BoostExposure[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: BoostExposure[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const id = Number((entry as BoostExposure).id);
      const at = Number((entry as BoostExposure).at);
      if (!Number.isFinite(id) || id <= 0 || !Number.isFinite(at)) continue;
      out.push({ id, at });
    }
    return out
      .sort((a, b) => b.at - a.at || b.id - a.id)
      .slice(0, BOOST_AD_MAX_EXPOSURE_LOG);
  } catch {
    return [];
  }
}

export function getBoostExposureLog(scopeKey: string): BoostExposure[] {
  return parseBoostExposureLog(safeGet(boostExposureLogStorageKey(scopeKey)));
}

/** Count automatic exposures of one video inside a rolling window. */
export function countBoostVideoExposuresInWindow(
  scopeKey: string,
  listingId: number,
  windowMs: number = BOOST_AD_ROLLING_WINDOW_MS,
  nowMs: number = Date.now(),
): number {
  if (!Number.isFinite(listingId) || listingId <= 0) return 0;
  const cutoff = nowMs - windowMs;
  return getBoostExposureLog(scopeKey).filter(
    (e) => e.id === listingId && e.at >= cutoff,
  ).length;
}

/**
 * True when this video must not auto-play again yet for this viewer:
 * already at the 24h cap, or last auto exposure was within 30 minutes.
 */
export function isBoostVideoFrequencyBlocked(
  scopeKey: string,
  listingId: number,
  nowMs: number = Date.now(),
): boolean {
  if (!Number.isFinite(listingId) || listingId <= 0) return false;
  const recent = getBoostExposureLog(scopeKey).filter((e) => e.id === listingId);
  if (recent.length === 0) return false;
  if (nowMs - recent[0]!.at < BOOST_AD_SAME_VIDEO_COOLDOWN_MS) return true;
  return (
    countBoostVideoExposuresInWindow(scopeKey, listingId, BOOST_AD_ROLLING_WINDOW_MS, nowMs)
    >= BOOST_AD_MAX_IMPRESSIONS_PER_VIDEO_24H
  );
}

/** Videos that must be hard-excluded from automatic delivery right now. */
export function getBoostHardExcludeIds(
  scopeKey: string,
  nowMs: number = Date.now(),
): number[] {
  const ids = new Set<number>();
  for (const e of getBoostExposureLog(scopeKey)) {
    if (ids.has(e.id)) continue;
    if (isBoostVideoFrequencyBlocked(scopeKey, e.id, nowMs)) ids.add(e.id);
  }
  return [...ids];
}

/**
 * Record that listingId actually began playback on screen.
 * Updates last-shown cooldown and rotation history for this viewer+country scope.
 */
export function recordBoostPlaybackExposure(
  scopeKey: string,
  listingId: number,
  atMs: number = Date.now(),
): BoostExposure[] {
  if (!Number.isFinite(listingId) || listingId <= 0) {
    return getBoostRotationHistory(scopeKey);
  }
  const prev = getBoostRotationHistory(scopeKey).filter((e) => e.id !== listingId);
  const next = [{ id: listingId, at: atMs }, ...prev].slice(0, BOOST_AD_MAX_HISTORY);
  safeSet(boostRotationStorageKey(scopeKey), JSON.stringify(next));
  const log = [{ id: listingId, at: atMs }, ...getBoostExposureLog(scopeKey)]
    .slice(0, BOOST_AD_MAX_EXPOSURE_LOG);
  safeSet(boostExposureLogStorageKey(scopeKey), JSON.stringify(log));
  markBoostAdShown(scopeKey, atMs);
  return next;
}

/** Most-recent-first listing ids for the selection API `exclude` soft-rank. */
export function getBoostExcludeIds(scopeKey: string): number[] {
  return getBoostRotationHistory(scopeKey).map((e) => e.id);
}

export function shouldShowBoostAd(
  scopeKey?: string,
  nowMs: number = Date.now(),
): boolean {
  const raw = scopeKey
    ? safeGet(boostCooldownStorageKey(scopeKey))
    : safeGet(BOOST_AD_COOLDOWN_KEY);
  if (!raw) return true;
  const last = Number(raw);
  if (!Number.isFinite(last)) return true;
  return nowMs - last >= BOOST_AD_INTERVAL_MS;
}

export function markBoostAdShown(
  scopeKey?: string,
  atMs: number = Date.now(),
): void {
  if (scopeKey) {
    safeSet(boostCooldownStorageKey(scopeKey), String(atMs));
  } else {
    safeSet(BOOST_AD_COOLDOWN_KEY, String(atMs));
  }
}

/**
 * Clear frequency cooldown for a country scope (and legacy global key) so a
 * market switch can show a fresh eligible ad immediately.
 */
export function clearBoostAdCooldown(scopeKey?: string): void {
  if (scopeKey) safeRemove(boostCooldownStorageKey(scopeKey));
  safeRemove(BOOST_AD_COOLDOWN_KEY);
}

/**
 * Pure selection helper for tests: given eligible ids and recent history
 * (most recent first), pick the next id — prefer never-seen, then least
 * recently shown. Returns null when the pool is empty.
 */
export function pickNextBoostRotationId(
  eligibleIds: number[],
  recentIdsMostRecentFirst: number[],
): number | null {
  const pool = [...new Set(eligibleIds.filter((id) => Number.isFinite(id) && id > 0))];
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0]!;

  const recentIndex = new Map<number, number>();
  recentIdsMostRecentFirst.forEach((id, i) => {
    if (!recentIndex.has(id)) recentIndex.set(id, i);
  });
  const rank = (id: number): number => {
    const idx = recentIndex.get(id);
    if (idx == null) return -1; // never seen — highest priority
    // Most recent (idx 0) → worst rank; oldest → better among seen.
    return recentIdsMostRecentFirst.length - idx;
  };
  return [...pool].sort((a, b) => rank(a) - rank(b) || a - b)[0] ?? null;
}
