/**
 * Offline-first Sell draft store (native).
 * - Multiple drafts per authenticated owner
 * - Media files copied into app documentDirectory (not ephemeral picker URIs)
 * - Never stores auth tokens or payment credentials
 * - Versioned for optional server sync conflict detection
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";

export const SELL_DRAFT_INDEX_KEY = "flexa_sell_drafts_index_v1";
export const SELL_DRAFT_MAX_AGE_MS = 30 * 24 * 3_600_000;
export const SELL_DRAFT_DEBOUNCE_MS = 500;

export type SellDraftSaveState =
  | "idle"
  | "saving"
  | "saved"
  | "saved_offline"
  | "syncing"
  | "interrupted"
  | "error";

export type SellDraftImage = {
  id: string;
  /** Persistent FileSystem URI under documentDirectory */
  localUri: string;
  remoteUrl?: string | null;
  isCover?: boolean;
  status: "local" | "uploading" | "uploaded" | "error";
  error?: string;
};

export type SellDraftVideo = {
  localUri?: string | null;
  remoteUrl?: string | null;
  status: "none" | "local" | "uploading" | "uploaded" | "error";
  error?: string;
};

export type SellDraftPayload = {
  title: string;
  description: string;
  price: string;
  promotionalPrice?: string;
  currency: "USD" | "HTG" | "DOP" | string;
  condition: string;
  categoryId: number | null;
  subcategoryId: number | null;
  stock: string;
  city: string;
  location: string;
  country: string;
  /** Locked at draft creation — do not silently rewrite on global country change */
  countryLocked: boolean;
  deliveryMethod?: string | null;
  variations?: unknown;
  shipping?: unknown;
  images: SellDraftImage[];
  video: SellDraftVideo;
  step: number;
  openSection?: string;
  mediaTab?: "photos" | "videos";
};

export type SellDraftRecord = {
  id: string;
  ownerId: number;
  payload: SellDraftPayload;
  version: number;
  serverVersion?: number;
  publishIdempotencyKey?: string | null;
  savedAt: string;
  updatedAt: string;
  lastSyncAt?: string | null;
  syncError?: string | null;
};

type DraftIndex = {
  /** active draft id per owner */
  activeByOwner: Record<string, string>;
  idsByOwner: Record<string, string[]>;
};

function ownerKey(ownerId: number): string {
  return String(ownerId);
}

function draftStorageKey(ownerId: number, draftId: string): string {
  return `flexa_sell_draft_v3:${ownerId}:${draftId}`;
}

function newId(prefix: string): string {
  // Prefer UUID so server draft sync (`clientDraftId`) accepts the id.
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c && typeof c.randomUUID === "function") return c.randomUUID();
  } catch {
    /* fall through */
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function readIndex(): Promise<DraftIndex> {
  try {
    const raw = await AsyncStorage.getItem(SELL_DRAFT_INDEX_KEY);
    if (!raw) return { activeByOwner: {}, idsByOwner: {} };
    const parsed = JSON.parse(raw) as DraftIndex;
    return {
      activeByOwner: parsed.activeByOwner || {},
      idsByOwner: parsed.idsByOwner || {},
    };
  } catch {
    return { activeByOwner: {}, idsByOwner: {} };
  }
}

async function writeIndex(index: DraftIndex): Promise<void> {
  await AsyncStorage.setItem(SELL_DRAFT_INDEX_KEY, JSON.stringify(index));
}

function mediaDir(ownerId: number, draftId: string): string {
  const base = FileSystem.documentDirectory || FileSystem.cacheDirectory || "";
  return `${base}flexa-sell-drafts/${ownerId}/${draftId}/`;
}

async function ensureMediaDir(ownerId: number, draftId: string): Promise<string> {
  const dir = mediaDir(ownerId, draftId);
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

/** Strip secrets if a caller accidentally nests them into payload. */
export function sanitizeDraftPayload(payload: SellDraftPayload): SellDraftPayload {
  const clone = JSON.parse(JSON.stringify(payload)) as SellDraftPayload & Record<string, unknown>;
  for (const key of Object.keys(clone)) {
    if (/token|password|secret|authorization|card|cvv|iban/i.test(key)) {
      delete clone[key];
    }
  }
  return clone;
}

export function emptySellDraftPayload(input: {
  country: string;
  currency?: string;
  city?: string;
  location?: string;
}): SellDraftPayload {
  return {
    title: "",
    description: "",
    price: "",
    promotionalPrice: "",
    currency: input.currency || "USD",
    condition: "good",
    categoryId: null,
    subcategoryId: null,
    stock: "1",
    city: input.city || "",
    location: input.location || "",
    country: input.country,
    countryLocked: true,
    deliveryMethod: null,
    variations: null,
    shipping: null,
    images: [],
    video: { localUri: null, remoteUrl: null, status: "none" },
    step: 1,
    openSection: "photos",
    mediaTab: "photos",
  };
}

export function computeDraftCompletion(payload: SellDraftPayload): {
  percent: number;
  missing: string[];
} {
  const missing: string[] = [];
  const hasPhoto = payload.images.some((i) => i.remoteUrl || i.localUri);
  if (!hasPhoto) missing.push("photos");
  if (!payload.title.trim()) missing.push("title");
  if (!payload.categoryId) missing.push("category");
  if (!payload.price.trim() || !(Number(payload.price) > 0)) missing.push("price");
  if (!payload.city.trim() && !payload.location.trim()) missing.push("location");
  const total = 5;
  const done = total - missing.length;
  return { percent: Math.round((done / total) * 100), missing };
}

export async function listSellDrafts(ownerId: number): Promise<SellDraftRecord[]> {
  if (!Number.isSafeInteger(ownerId) || ownerId < 1) return [];
  const index = await readIndex();
  const ids = index.idsByOwner[ownerKey(ownerId)] || [];
  const out: SellDraftRecord[] = [];
  const now = Date.now();
  for (const id of ids) {
    try {
      const raw = await AsyncStorage.getItem(draftStorageKey(ownerId, id));
      if (!raw) continue;
      const draft = JSON.parse(raw) as SellDraftRecord;
      if (draft.ownerId !== ownerId) continue;
      const savedAt = Date.parse(draft.updatedAt || draft.savedAt || "") || 0;
      if (savedAt && now - savedAt > SELL_DRAFT_MAX_AGE_MS) {
        await deleteSellDraft(ownerId, id);
        continue;
      }
      out.push(draft);
    } catch {
      /* skip corrupt */
    }
  }
  return out.sort(
    (a, b) => Date.parse(b.updatedAt || b.savedAt) - Date.parse(a.updatedAt || a.savedAt),
  );
}

export async function getActiveSellDraftId(ownerId: number): Promise<string | null> {
  const index = await readIndex();
  return index.activeByOwner[ownerKey(ownerId)] || null;
}

export async function getSellDraft(
  ownerId: number,
  draftId: string,
): Promise<SellDraftRecord | null> {
  if (!ownerId || !draftId) return null;
  try {
    const raw = await AsyncStorage.getItem(draftStorageKey(ownerId, draftId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as SellDraftRecord;
    if (draft.ownerId !== ownerId) return null;
    return draft;
  } catch {
    return null;
  }
}

export async function createSellDraft(input: {
  ownerId: number;
  country: string;
  currency?: string;
  city?: string;
  location?: string;
  makeActive?: boolean;
}): Promise<SellDraftRecord> {
  const id = newId("draft");
  const now = new Date().toISOString();
  const record: SellDraftRecord = {
    id,
    ownerId: input.ownerId,
    payload: sanitizeDraftPayload(
      emptySellDraftPayload({
        country: input.country,
        currency: input.currency,
        city: input.city,
        location: input.location,
      }),
    ),
    version: 1,
    publishIdempotencyKey: null,
    savedAt: now,
    updatedAt: now,
  };
  await AsyncStorage.setItem(draftStorageKey(input.ownerId, id), JSON.stringify(record));
  const index = await readIndex();
  const ok = ownerKey(input.ownerId);
  const ids = new Set(index.idsByOwner[ok] || []);
  ids.add(id);
  index.idsByOwner[ok] = [...ids];
  if (input.makeActive !== false) index.activeByOwner[ok] = id;
  await writeIndex(index);
  await ensureMediaDir(input.ownerId, id);
  return record;
}

export async function setActiveSellDraft(ownerId: number, draftId: string): Promise<void> {
  const index = await readIndex();
  index.activeByOwner[ownerKey(ownerId)] = draftId;
  await writeIndex(index);
}

export async function saveSellDraft(
  ownerId: number,
  draftId: string,
  patch: {
    payload?: SellDraftPayload;
    publishIdempotencyKey?: string | null;
    bumpVersion?: boolean;
  },
): Promise<SellDraftRecord> {
  const existing = await getSellDraft(ownerId, draftId);
  if (!existing) throw new Error("Draft not found");
  if (existing.ownerId !== ownerId) throw new Error("Draft owner mismatch");

  const now = new Date().toISOString();
  const next: SellDraftRecord = {
    ...existing,
    payload: sanitizeDraftPayload(patch.payload ?? existing.payload),
    publishIdempotencyKey:
      patch.publishIdempotencyKey !== undefined
        ? patch.publishIdempotencyKey
        : existing.publishIdempotencyKey,
    version: patch.bumpVersion ? existing.version + 1 : existing.version,
    savedAt: now,
    updatedAt: now,
  };

  // Preserve locked country from first save
  if (existing.payload.countryLocked) {
    next.payload.country = existing.payload.country;
    next.payload.countryLocked = true;
  }

  try {
    await AsyncStorage.setItem(draftStorageKey(ownerId, draftId), JSON.stringify(next));
  } catch (e) {
    const err = e instanceof Error ? e : new Error("Unable to save draft");
    (err as Error & { code?: string }).code = "DRAFT_STORAGE_FAILED";
    throw err;
  }
  return next;
}

export async function deleteSellDraft(ownerId: number, draftId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(draftStorageKey(ownerId, draftId));
  } catch {
    /* ignore */
  }
  try {
    const dir = mediaDir(ownerId, draftId);
    await FileSystem.deleteAsync(dir, { idempotent: true });
  } catch {
    /* ignore */
  }
  const index = await readIndex();
  const ok = ownerKey(ownerId);
  index.idsByOwner[ok] = (index.idsByOwner[ok] || []).filter((id) => id !== draftId);
  if (index.activeByOwner[ok] === draftId) {
    index.activeByOwner[ok] = index.idsByOwner[ok][0] || "";
    if (!index.activeByOwner[ok]) delete index.activeByOwner[ok];
  }
  await writeIndex(index);
}

/** Clear all drafts for an owner (account switch hygiene). */
export async function clearSellDraftsForOwner(ownerId: number): Promise<void> {
  const drafts = await listSellDrafts(ownerId);
  for (const d of drafts) {
    await deleteSellDraft(ownerId, d.id);
  }
}

/**
 * Copy a picker/camera URI into durable draft storage.
 * Returns the persistent localUri.
 */
export async function persistDraftMediaFile(input: {
  ownerId: number;
  draftId: string;
  sourceUri: string;
  kind: "image" | "video";
  extHint?: string;
}): Promise<string> {
  const dir = await ensureMediaDir(input.ownerId, input.draftId);
  const ext =
    input.extHint ||
    (/\.([a-z0-9]+)(\?|$)/i.exec(input.sourceUri)?.[1] ||
      (input.kind === "video" ? "mp4" : "jpg"));
  const dest = `${dir}${input.kind}_${Date.now().toString(36)}.${ext}`;
  await FileSystem.copyAsync({ from: input.sourceUri, to: dest });
  return dest;
}

export async function getOrCreateActiveSellDraft(input: {
  ownerId: number;
  country: string;
  currency?: string;
  city?: string;
  location?: string;
}): Promise<SellDraftRecord> {
  const activeId = await getActiveSellDraftId(input.ownerId);
  if (activeId) {
    const existing = await getSellDraft(input.ownerId, activeId);
    if (existing) return existing;
  }
  const drafts = await listSellDrafts(input.ownerId);
  if (drafts[0]) {
    await setActiveSellDraft(input.ownerId, drafts[0].id);
    return drafts[0];
  }
  return createSellDraft({ ...input, makeActive: true });
}
