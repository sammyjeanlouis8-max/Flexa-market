/**
 * Smart Scan barcode / identifier providers.
 * External paid APIs are env-gated stubs — never call without keys; never put keys in client.
 */
import { and, eq, gt, or } from "drizzle-orm";
import {
  db,
  autopartsCatalogIdentifiersTable,
  autopartsCatalogProductsTable,
  smartScanExternalCacheTable,
} from "@workspace/db";
import { normalizeIdentifier } from "./autoparts";

export type BarcodeProviderName = "barcode_lookup" | "upcitemdb" | "tecdoc";

export type ExternalBarcodeHit = {
  provider: BarcodeProviderName;
  title?: string;
  brand?: string;
  description?: string;
  gtin?: string;
  raw?: Record<string, unknown>;
};

export type InternalBarcodeHit = {
  catalogProductId: number;
  identifierType: string;
  value: string;
  product: typeof autopartsCatalogProductsTable.$inferSelect;
};

export interface BarcodeProvider {
  name: BarcodeProviderName;
  enabled: boolean;
  lookup(code: string): Promise<ExternalBarcodeHit | null>;
}

/** Strip spaces/dashes; keep digits+letters for OEM-like codes. */
export function normalizeBarcode(raw: string | null | undefined): string {
  return normalizeIdentifier(raw);
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkSmartScanRateLimit(
  key: string,
  limit = 30,
  windowMs = 60_000,
): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterMs: 0 };
  }
  if (bucket.count >= limit) {
    return { allowed: false, retryAfterMs: Math.max(0, bucket.resetAt - now) };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterMs: 0 };
}

function envFlag(name: string): boolean {
  const v = String(process.env[name] || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

function envKey(name: string): string {
  return String(process.env[name] || "").trim();
}

async function readCache(provider: string, queryKey: string): Promise<Record<string, unknown> | null> {
  const [row] = await db
    .select()
    .from(smartScanExternalCacheTable)
    .where(
      and(
        eq(smartScanExternalCacheTable.provider, provider),
        eq(smartScanExternalCacheTable.queryKey, queryKey),
        gt(smartScanExternalCacheTable.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row?.payload ?? null;
}

async function writeCache(
  provider: string,
  queryKey: string,
  payload: Record<string, unknown>,
  ttlMs = 7 * 24 * 60 * 60 * 1000,
): Promise<void> {
  const expiresAt = new Date(Date.now() + ttlMs);
  try {
    const existing = await db
      .select({ id: smartScanExternalCacheTable.id })
      .from(smartScanExternalCacheTable)
      .where(
        and(
          eq(smartScanExternalCacheTable.provider, provider),
          eq(smartScanExternalCacheTable.queryKey, queryKey),
        ),
      )
      .limit(1);
    if (existing[0]) {
      await db
        .update(smartScanExternalCacheTable)
        .set({ payload, expiresAt })
        .where(eq(smartScanExternalCacheTable.id, existing[0].id));
    } else {
      await db.insert(smartScanExternalCacheTable).values({ provider, queryKey, payload, expiresAt });
    }
  } catch {
    /* cache is best-effort */
  }
}

/** Internal catalog lookup by any identifier type. */
export async function lookupInternal(code: string): Promise<InternalBarcodeHit | null> {
  const normalized = normalizeBarcode(code);
  if (!normalized) return null;

  const [row] = await db
    .select({
      id: autopartsCatalogIdentifiersTable.id,
      catalogProductId: autopartsCatalogIdentifiersTable.catalogProductId,
      idType: autopartsCatalogIdentifiersTable.idType,
      value: autopartsCatalogIdentifiersTable.value,
      product: autopartsCatalogProductsTable,
    })
    .from(autopartsCatalogIdentifiersTable)
    .innerJoin(
      autopartsCatalogProductsTable,
      eq(autopartsCatalogProductsTable.id, autopartsCatalogIdentifiersTable.catalogProductId),
    )
    .where(
      or(
        eq(autopartsCatalogIdentifiersTable.value, normalized),
        eq(autopartsCatalogIdentifiersTable.value, code.trim()),
      ),
    )
    .limit(1);

  if (!row) return null;
  return {
    catalogProductId: row.catalogProductId,
    identifierType: row.idType,
    value: row.value,
    product: row.product,
  };
}

const barcodeLookupProvider: BarcodeProvider = {
  name: "barcode_lookup",
  get enabled() {
    return envFlag("SMART_SCAN_BARCODE_LOOKUP_ENABLED") && !!envKey("BARCODE_LOOKUP_API_KEY");
  },
  async lookup(code) {
    if (!this.enabled) return null;
    const cached = await readCache(this.name, code);
    if (cached) {
      return {
        provider: this.name,
        title: String(cached.title || ""),
        brand: cached.brand ? String(cached.brand) : undefined,
        description: cached.description ? String(cached.description) : undefined,
        gtin: cached.gtin ? String(cached.gtin) : undefined,
        raw: cached,
      };
    }
    // Stub: do not call paid API without explicit wiring beyond env gate.
    // When a real integration lands, fetch here and writeCache on success.
    return null;
  },
};

const upcitemdbProvider: BarcodeProvider = {
  name: "upcitemdb",
  get enabled() {
    return envFlag("SMART_SCAN_UPCITEMDB_ENABLED") && !!envKey("UPCITEMDB_API_KEY");
  },
  async lookup(code) {
    if (!this.enabled) return null;
    const cached = await readCache(this.name, code);
    if (cached) {
      return {
        provider: this.name,
        title: String(cached.title || ""),
        brand: cached.brand ? String(cached.brand) : undefined,
        description: cached.description ? String(cached.description) : undefined,
        gtin: cached.gtin ? String(cached.gtin) : undefined,
        raw: cached,
      };
    }
    return null;
  },
};

const tecdocProvider: BarcodeProvider = {
  name: "tecdoc",
  get enabled() {
    return envFlag("SMART_SCAN_TECDOC_ENABLED") && !!envKey("TECDOC_API_KEY");
  },
  async lookup(code) {
    if (!this.enabled) return null;
    const cached = await readCache(this.name, code);
    if (cached) {
      return {
        provider: this.name,
        title: String(cached.title || ""),
        brand: cached.brand ? String(cached.brand) : undefined,
        description: cached.description ? String(cached.description) : undefined,
        gtin: cached.gtin ? String(cached.gtin) : undefined,
        raw: cached,
      };
    }
    return null;
  },
};

export const BARCODE_PROVIDERS: BarcodeProvider[] = [
  barcodeLookupProvider,
  upcitemdbProvider,
  tecdocProvider,
];

export function listEnabledBarcodeProviders(): BarcodeProviderName[] {
  return BARCODE_PROVIDERS.filter((p) => p.enabled).map((p) => p.name);
}

/** Try enabled external providers in order; cache only when a provider returns data. */
export async function lookupExternalProviders(code: string): Promise<ExternalBarcodeHit | null> {
  const normalized = normalizeBarcode(code);
  if (!normalized) return null;

  for (const provider of BARCODE_PROVIDERS) {
    if (!provider.enabled) continue;
    try {
      const hit = await provider.lookup(normalized);
      if (hit) {
        await writeCache(provider.name, normalized, {
          title: hit.title,
          brand: hit.brand,
          description: hit.description,
          gtin: hit.gtin,
          ...(hit.raw || {}),
        });
        return hit;
      }
    } catch {
      /* provider failure is non-fatal */
    }
  }
  return null;
}

/** Secure Flexa QR schemes — never auto-open external URLs. */
export const FLEXA_QR_SCHEMES = ["flexa:product:", "flexa:store:"] as const;

export function isAllowedFlexaQrPayload(payload: string): boolean {
  const raw = String(payload || "").trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  if (FLEXA_QR_SCHEMES.some((s) => lower.startsWith(s))) return true;
  // Signed token form: flexa:signed:<base64url>
  if (lower.startsWith("flexa:signed:")) return true;
  return false;
}

export function parseFlexaQrPayload(payload: string): {
  kind: "product" | "store" | "signed" | "rejected";
  id?: number;
  token?: string;
  reason?: string;
} {
  const raw = String(payload || "").trim();
  if (!isAllowedFlexaQrPayload(raw)) {
    return { kind: "rejected", reason: "External or unsupported QR payloads are not auto-opened" };
  }
  const lower = raw.toLowerCase();
  if (lower.startsWith("flexa:product:")) {
    const id = Number(raw.slice("flexa:product:".length));
    if (!Number.isFinite(id) || id <= 0) return { kind: "rejected", reason: "Invalid product id" };
    return { kind: "product", id };
  }
  if (lower.startsWith("flexa:store:")) {
    const id = Number(raw.slice("flexa:store:".length));
    if (!Number.isFinite(id) || id <= 0) return { kind: "rejected", reason: "Invalid store id" };
    return { kind: "store", id };
  }
  if (lower.startsWith("flexa:signed:")) {
    return { kind: "signed", token: raw.slice("flexa:signed:".length) };
  }
  return { kind: "rejected", reason: "Unsupported scheme" };
}

export function buildFlexaProductQr(listingOrProductId: number, kind: "product" | "listing" = "product"): string {
  // Canonical product scheme uses catalog/listing numeric id.
  return `flexa:product:${listingOrProductId}`;
}

export function buildFlexaStoreQr(storeId: number): string {
  return `flexa:store:${storeId}`;
}

/** Exported for tests — confirms secrets stay server-side. */
export function getProviderEnvSecretNames(): string[] {
  return ["BARCODE_LOOKUP_API_KEY", "UPCITEMDB_API_KEY", "TECDOC_API_KEY"];
}
