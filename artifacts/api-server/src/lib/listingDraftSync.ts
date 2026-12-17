/** Keys we never persist inside draft payload (auth secrets, tokens). */
const SENSITIVE_PAYLOAD_KEY =
  /^(authorization|auth|token|access[_-]?token|refresh[_-]?token|id[_-]?token|bearer|api[_-]?key|secret|password|cookie)$/i;

/** UUID (preferred) or legacy client `draft_*` ids from native AsyncStorage. */
export const CLIENT_DRAFT_ID_RE =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|draft_[a-z0-9_-]{6,80})$/i;

export const PUBLISH_IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9_-]{8,128}$/;

export function isValidClientDraftId(id: string): boolean {
  return CLIENT_DRAFT_ID_RE.test(id);
}

export function sanitizeListingDraftPayload(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_PAYLOAD_KEY.test(key)) continue;
    if (val !== null && typeof val === "object" && !Array.isArray(val)) {
      out[key] = sanitizeListingDraftPayload(val);
    } else if (Array.isArray(val)) {
      out[key] = val.map((item) =>
        item !== null && typeof item === "object" && !Array.isArray(item)
          ? sanitizeListingDraftPayload(item)
          : item,
      );
    } else {
      out[key] = val;
    }
  }
  return out;
}

export type DraftVersionDecision =
  | { action: "conflict" }
  | { action: "save"; nextVersion: number };

/**
 * Optimistic concurrency for draft upserts.
 * Missing row is treated as server version 0; successful save sets version to server + 1.
 */
export function evaluateListingDraftVersionSync(
  clientVersion: number,
  serverVersion: number | null,
): DraftVersionDecision {
  if (!Number.isFinite(clientVersion) || clientVersion < 0) {
    return { action: "conflict" };
  }
  const server = serverVersion ?? 0;
  if (clientVersion < server) {
    return { action: "conflict" };
  }
  return { action: "save", nextVersion: server + 1 };
}

export function normalizePublishIdempotencyKey(raw: unknown): string | null {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return null;
  return PUBLISH_IDEMPOTENCY_KEY_RE.test(s) ? s : null;
}