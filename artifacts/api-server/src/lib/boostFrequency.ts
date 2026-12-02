/**
 * Server-side frequency caps for automatic promotional video impressions.
 *
 * Business rule:
 * - Max 3 automatic impressions of the same promo video per viewer / 24h
 * - Minimum 30 minutes between automatic repetitions of the same video
 *
 * Enforced for authenticated users across devices (viewer_user_id) and for
 * anonymous viewers via a privacy-preserving opaque viewer_key. Client
 * localStorage alone is not authoritative.
 *
 * DB access is lazy so pure unit tests do not require DATABASE_URL.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { logger } from "./logger";

export const BOOST_AUTO_MAX_IMPRESSIONS_24H = 3;
export const BOOST_AUTO_MIN_GAP_MS = 30 * 60_000;
export const BOOST_AUTO_WINDOW_MS = 24 * 60 * 60_000;

export type BoostViewerIdentity = {
  /** Opaque session / device key (hashed before persistence when raw). */
  viewerKey: string;
  viewerUserId?: number | null;
};

function signingSecret(): string {
  const secret = process.env["SESSION_SECRET"];
  if (!secret) throw new Error("SESSION_SECRET is required for boost delivery tokens");
  return secret;
}

/** Normalize a client-supplied viewer key into a stable opaque fingerprint. */
export function normalizeBoostViewerKey(raw: string | null | undefined, userId?: number | null): string {
  if (userId != null && Number.isFinite(userId) && userId > 0) {
    return `u:${userId}`;
  }
  const trimmed = (raw ?? "").trim().slice(0, 120);
  // Already-normalized server keys must round-trip (delivery token verify).
  if (/^u:\d+$/.test(trimmed) || /^a:[a-f0-9]{40}$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed) {
    return `a:${createHash("sha256").update(trimmed).digest("hex").slice(0, 40)}`;
  }
  return `a:${createHash("sha256").update(randomBytes(16)).digest("hex").slice(0, 40)}`;
}

export function createBoostDeliveryToken(input: {
  listingId: number;
  boostId?: number | null;
  viewerKey: string;
  ttlMs?: number;
}): string {
  const expiresAt = Date.now() + (input.ttlMs ?? 15 * 60_000);
  const nonce = randomBytes(8).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      listingId: input.listingId,
      boostId: input.boostId ?? null,
      viewerKey: input.viewerKey,
      expiresAt,
      nonce,
    }),
  ).toString("base64url");
  const sig = createHmac("sha256", signingSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyBoostDeliveryToken(
  token: string,
  expected: { listingId: number; viewerKey: string },
): { ok: true; boostId: number | null } | { ok: false; reason: string } {
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra) return { ok: false, reason: "malformed" };
  const expectedSig = createHmac("sha256", signingSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "bad_signature" };
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      listingId?: number;
      boostId?: number | null;
      viewerKey?: string;
      expiresAt?: number;
    };
    if (!Number.isFinite(parsed.listingId) || parsed.listingId !== expected.listingId) {
      return { ok: false, reason: "listing_mismatch" };
    }
    if (parsed.viewerKey !== expected.viewerKey) return { ok: false, reason: "viewer_mismatch" };
    if (!Number.isFinite(parsed.expiresAt) || (parsed.expiresAt as number) < Date.now()) {
      return { ok: false, reason: "expired" };
    }
    return { ok: true, boostId: parsed.boostId ?? null };
  } catch {
    return { ok: false, reason: "parse_error" };
  }
}

export type FrequencyDecision =
  | { allowed: true }
  | { allowed: false; reason: "min_gap" | "daily_cap"; nextEligibleAt: Date };

/**
 * Pure evaluation of exposure timestamps (newest-first or unsorted).
 */
export function evaluateBoostFrequencyCap(
  exposureTimesMs: number[],
  nowMs: number = Date.now(),
): FrequencyDecision {
  const windowStart = nowMs - BOOST_AUTO_WINDOW_MS;
  const inWindow = exposureTimesMs
    .filter((t) => Number.isFinite(t) && t >= windowStart && t <= nowMs)
    .sort((a, b) => b - a);

  if (inWindow.length > 0) {
    const latest = inWindow[0]!;
    const gapRemaining = BOOST_AUTO_MIN_GAP_MS - (nowMs - latest);
    if (gapRemaining > 0) {
      return {
        allowed: false,
        reason: "min_gap",
        nextEligibleAt: new Date(latest + BOOST_AUTO_MIN_GAP_MS),
      };
    }
  }

  if (inWindow.length >= BOOST_AUTO_MAX_IMPRESSIONS_24H) {
    const oldestBlocking = inWindow[BOOST_AUTO_MAX_IMPRESSIONS_24H - 1]!;
    return {
      allowed: false,
      reason: "daily_cap",
      nextEligibleAt: new Date(oldestBlocking + BOOST_AUTO_WINDOW_MS),
    };
  }

  return { allowed: true };
}

async function boostDb() {
  const mod = await import("@workspace/db");
  return mod;
}

export async function getBoostAutoExposureTimes(
  viewerKey: string,
  listingId: number,
): Promise<number[]> {
  try {
    const { db, boostAutoExposuresTable } = await boostDb();
    const { and, eq, sql } = await import("drizzle-orm");
    const rows = await db
      .select({ exposedAt: boostAutoExposuresTable.exposedAt })
      .from(boostAutoExposuresTable)
      .where(
        and(
          eq(boostAutoExposuresTable.viewerKey, viewerKey),
          eq(boostAutoExposuresTable.listingId, listingId),
          sql`${boostAutoExposuresTable.exposedAt} > now() - interval '24 hours'`,
        ),
      )
      .orderBy(sql`${boostAutoExposuresTable.exposedAt} desc`)
      .limit(BOOST_AUTO_MAX_IMPRESSIONS_24H + 2);
    return rows.map((r) => new Date(r.exposedAt).getTime()).filter(Number.isFinite);
  } catch (err) {
    logger.warn({ err, viewerKey, listingId }, "getBoostAutoExposureTimes failed");
    return [];
  }
}

export async function canServeAutomaticBoost(
  viewerKey: string,
  listingId: number,
  nowMs: number = Date.now(),
): Promise<FrequencyDecision> {
  const times = await getBoostAutoExposureTimes(viewerKey, listingId);
  return evaluateBoostFrequencyCap(times, nowMs);
}

/**
 * Atomically record an automatic exposure if frequency rules allow.
 * delivery_token uniqueness makes retries idempotent.
 */
export async function tryRecordAutomaticBoostExposure(input: {
  viewerKey: string;
  listingId: number;
  boostId?: number | null;
  deliveryToken?: string | null;
  viewerUserId?: number | null;
  source?: string | null;
}): Promise<{ recorded: boolean; reason?: string }> {
  const decision = await canServeAutomaticBoost(input.viewerKey, input.listingId);
  if (!decision.allowed) {
    return { recorded: false, reason: decision.reason };
  }

  try {
    const { db, boostAutoExposuresTable } = await boostDb();
    const inserted = await db
      .insert(boostAutoExposuresTable)
      .values({
        viewerKey: input.viewerKey.slice(0, 80),
        listingId: input.listingId,
        boostId: input.boostId ?? null,
        deliveryToken: input.deliveryToken?.slice(0, 200) || null,
        viewerUserId: input.viewerUserId ?? null,
        source: (input.source ?? "homepage").slice(0, 40),
      })
      .onConflictDoNothing()
      .returning({ id: boostAutoExposuresTable.id });

    if (inserted.length === 0 && input.deliveryToken) {
      return { recorded: true, reason: "idempotent" };
    }
    if (inserted.length === 0) {
      return { recorded: false, reason: "conflict" };
    }

    const times = await getBoostAutoExposureTimes(input.viewerKey, input.listingId);
    if (times.length > BOOST_AUTO_MAX_IMPRESSIONS_24H) {
      return { recorded: true, reason: "overshoot_recorded" };
    }
    return { recorded: true };
  } catch (err) {
    logger.warn({ err, listingId: input.listingId }, "tryRecordAutomaticBoostExposure failed");
    return { recorded: false, reason: "error" };
  }
}

/** Listing ids currently blocked by frequency for this viewer (for SQL exclude). */
export async function listFrequencyBlockedListingIds(
  viewerKey: string,
  candidateIds: number[],
  nowMs: number = Date.now(),
): Promise<number[]> {
  if (!viewerKey || candidateIds.length === 0) return [];
  const blocked: number[] = [];
  for (const id of candidateIds.slice(0, 40)) {
    const decision = await canServeAutomaticBoost(viewerKey, id, nowMs);
    if (!decision.allowed) blocked.push(id);
  }
  return blocked;
}
