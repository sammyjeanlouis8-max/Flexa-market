/**
 * Optional server sync for Sell drafts (same Postgres).
 * Conflict rule: never overwrite newer local changes with stale server data.
 */
import { getApiBase } from "./api";
import type { SellDraftRecord } from "./sellDraftStore";
import { saveSellDraft } from "./sellDraftStore";

type ServerDraft = {
  clientDraftId: string;
  version: number;
  country: string;
  payload: SellDraftRecord["payload"];
  publishIdempotencyKey?: string | null;
  updatedAt?: string;
};

async function apiJson<T>(
  path: string,
  opts: { token: string; method?: string; body?: unknown },
): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(`${getApiBase()}${path.startsWith("/") ? path : `/${path}`}`, {
    method: opts.method || "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
      ...(opts.body != null ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

/** Push local draft if local version is ahead or server missing. */
export async function syncSellDraftToServer(input: {
  token: string;
  draft: SellDraftRecord;
}): Promise<{ status: "synced" | "conflict" | "skipped" | "error"; serverVersion?: number; error?: string }> {
  const body = {
    version: input.draft.version,
    country: input.draft.payload.country,
    payload: input.draft.payload,
    publishIdempotencyKey: input.draft.publishIdempotencyKey ?? null,
  };
  const res = await apiJson<ServerDraft & { error?: string; draft?: ServerDraft }>(
    `/listings/drafts/${encodeURIComponent(input.draft.id)}`,
    { token: input.token, method: "PUT", body },
  );
  if (res.status === 409 && res.data?.draft) {
    const server = res.data.draft;
    // Keep local if local version is newer; otherwise adopt server payload fields that don't clobber local media-in-progress
    if ((server.version || 0) > input.draft.version) {
      await saveSellDraft(input.draft.ownerId, input.draft.id, {
        payload: {
          ...server.payload,
          // Preserve in-progress local media URIs
          images: input.draft.payload.images.some((i) => i.status === "local" || i.status === "uploading")
            ? input.draft.payload.images
            : server.payload.images,
          video:
            input.draft.payload.video.status === "local" ||
            input.draft.payload.video.status === "uploading"
              ? input.draft.payload.video
              : server.payload.video,
          country: input.draft.payload.countryLocked
            ? input.draft.payload.country
            : server.payload.country,
          countryLocked: true,
        },
        publishIdempotencyKey:
          input.draft.publishIdempotencyKey || server.publishIdempotencyKey || null,
      });
      return { status: "conflict", serverVersion: server.version };
    }
    return { status: "conflict", serverVersion: server.version };
  }
  if (!res.ok) {
    return { status: "error", error: (res.data as { error?: string })?.error || `Sync failed (${res.status})` };
  }
  return { status: "synced", serverVersion: (res.data as ServerDraft).version };
}

export async function fetchServerSellDrafts(token: string): Promise<ServerDraft[]> {
  const res = await apiJson<{ drafts?: ServerDraft[] }>("/listings/drafts", { token });
  if (!res.ok) return [];
  return res.data.drafts || [];
}

export async function deleteServerSellDraft(token: string, clientDraftId: string): Promise<void> {
  await apiJson(`/listings/drafts/${encodeURIComponent(clientDraftId)}`, {
    token,
    method: "DELETE",
  });
}
