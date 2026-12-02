/**
 * In-memory LRU + TTL cache for AI image scan results.
 * Keyed by sha256(buffer) + language + mode. No image bytes stored.
 */
import { createHash } from "node:crypto";

export type AiScanMode = "search" | "product_suggest";

export type AiScanCachePayload = Record<string, unknown>;

type CacheEntry = {
  value: AiScanCachePayload;
  expiresAt: number;
};

const TTL_MS = 60 * 60 * 1000; // ~1 hour
const MAX_ENTRIES = 200;

const cache = new Map<string, CacheEntry>();

/** Approximate token/cost accounting for ops visibility (process-local). */
let approxTokenTotal = 0;
let scanCallCount = 0;

export function buildAiScanCacheKey(
  buffer: Buffer,
  language: string,
  mode: AiScanMode,
): string {
  const hash = createHash("sha256").update(buffer).digest("hex");
  return `${hash}:${language}:${mode}`;
}

export function hashImageBuffer(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function touch(key: string, entry: CacheEntry): void {
  // Re-insert to move to Map insertion-order tail (LRU)
  cache.delete(key);
  cache.set(key, entry);
}

function evictExpiredAndOverflow(): void {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest == null) break;
    cache.delete(oldest);
  }
}

export function getAiScanCache(key: string): AiScanCachePayload | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  touch(key, entry);
  return entry.value;
}

export function setAiScanCache(key: string, value: AiScanCachePayload): void {
  evictExpiredAndOverflow();
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS });
  // Ensure we never exceed max after insert
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest == null) break;
    cache.delete(oldest);
  }
}

export function incrementAiScanCost(tokensApprox: number): void {
  const n = Number.isFinite(tokensApprox) ? Math.max(0, Math.floor(tokensApprox)) : 0;
  approxTokenTotal += n;
  scanCallCount += 1;
}

export function getAiScanCostStats(): { approxTokens: number; calls: number; cacheSize: number } {
  return { approxTokens: approxTokenTotal, calls: scanCallCount, cacheSize: cache.size };
}

/** Test helper — clears cache and counters. */
export function _resetAiScanCacheForTests(): void {
  cache.clear();
  approxTokenTotal = 0;
  scanCallCount = 0;
}
