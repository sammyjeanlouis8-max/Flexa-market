/**
 * Web Sell drafts — IndexedDB for metadata + media blobs (not localStorage).
 * Never stores auth tokens or payment credentials.
 */
const DB_NAME = "flexa-sell-drafts-v1";
const DB_VERSION = 1;
const STORE_DRAFTS = "drafts";
const STORE_BLOBS = "blobs";

export type WebSellDraftImage = {
  id: string;
  blobKey?: string;
  remoteUrl?: string | null;
  previewUrl?: string | null;
  isCover?: boolean;
  status: "local" | "uploading" | "uploaded" | "error";
  fileName?: string;
};

export type WebSellDraft = {
  id: string;
  ownerId: number;
  country: string;
  countryLocked: boolean;
  version: number;
  publishIdempotencyKey?: string | null;
  savedAt: string;
  updatedAt: string;
  form: Record<string, unknown>;
  currency?: string;
  uploadedImages: WebSellDraftImage[];
  listingVideoUrl?: string | null;
  videoBlobKey?: string | null;
  openSection?: string;
  sellerStep?: number;
  mediaTab?: "photos" | "videos";
  dominicanDeliveryChoice?: string;
  sellerDeliveryMethod?: string | null;
  shipping?: Record<string, unknown>;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        const store = db.createObjectStore(STORE_DRAFTS, { keyPath: "id" });
        store.createIndex("ownerId", "ownerId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

export function sanitizeWebDraft<T extends Record<string, unknown>>(obj: T): T {
  const clone = JSON.parse(JSON.stringify(obj)) as T;
  for (const key of Object.keys(clone)) {
    if (/token|password|secret|authorization|card|cvv|iban/i.test(key)) {
      delete (clone as Record<string, unknown>)[key];
    }
  }
  return clone;
}

export async function idbPutBlob(key: string, blob: Blob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, "readwrite");
  tx.objectStore(STORE_BLOBS).put({ key, blob, updatedAt: Date.now() });
  try {
    await txDone(tx);
  } catch (e) {
    const err = e instanceof Error ? e : new Error("Storage quota exceeded");
    (err as Error & { code?: string }).code = "DRAFT_QUOTA";
    throw err;
  } finally {
    db.close();
  }
}

export async function idbGetBlob(key: string): Promise<Blob | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, "readonly");
      const req = tx.objectStore(STORE_BLOBS).get(key);
      req.onsuccess = () => resolve((req.result?.blob as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function idbDeleteBlob(key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, "readwrite");
  tx.objectStore(STORE_BLOBS).delete(key);
  await txDone(tx);
  db.close();
}

export async function listWebSellDrafts(ownerId: number): Promise<WebSellDraft[]> {
  const db = await openDb();
  try {
    const rows = await new Promise<WebSellDraft[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, "readonly");
      const idx = tx.objectStore(STORE_DRAFTS).index("ownerId");
      const req = idx.getAll(ownerId);
      req.onsuccess = () => resolve((req.result as WebSellDraft[]) || []);
      req.onerror = () => reject(req.error);
    });
    return rows
      .filter((d) => d.ownerId === ownerId)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  } finally {
    db.close();
  }
}

export async function getWebSellDraft(id: string): Promise<WebSellDraft | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, "readonly");
      const req = tx.objectStore(STORE_DRAFTS).get(id);
      req.onsuccess = () => resolve((req.result as WebSellDraft) || null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function saveWebSellDraft(draft: WebSellDraft): Promise<WebSellDraft> {
  const cleaned = sanitizeWebDraft(draft as unknown as Record<string, unknown>) as unknown as WebSellDraft;
  const now = new Date().toISOString();
  const next = { ...cleaned, savedAt: now, updatedAt: now };
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, "readwrite");
  tx.objectStore(STORE_DRAFTS).put(next);
  try {
    await txDone(tx);
  } catch (e) {
    const err = e instanceof Error ? e : new Error("Unable to save draft");
    (err as Error & { code?: string }).code = "DRAFT_STORAGE_FAILED";
    throw err;
  } finally {
    db.close();
  }
  return next;
}

export async function deleteWebSellDraft(id: string): Promise<void> {
  const existing = await getWebSellDraft(id);
  const db = await openDb();
  const tx = db.transaction([STORE_DRAFTS, STORE_BLOBS], "readwrite");
  tx.objectStore(STORE_DRAFTS).delete(id);
  if (existing?.uploadedImages) {
    for (const img of existing.uploadedImages) {
      if (img.blobKey) tx.objectStore(STORE_BLOBS).delete(img.blobKey);
    }
  }
  if (existing?.videoBlobKey) tx.objectStore(STORE_BLOBS).delete(existing.videoBlobKey);
  await txDone(tx);
  db.close();
}

export function newWebDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `draft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
