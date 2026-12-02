/**
 * Flexa Smart Scan — barcode, QR, photo, manual lookup across Marketplace modules.
 * Secure QR: only flexa:product: / flexa:store: / flexa:signed: — never auto-open external URLs.
 * AI photo matches use server-side Gemini and are always marked non-verified.
 * Never invents listings, OEM numbers, or prices.
 */
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  db,
  autopartsCatalogProductsTable,
  autopartsListingsTable,
  autopartsStoresTable,
  smartScanEventsTable,
  wholesaleProductsTable,
} from "@workspace/db";
import { requireAuth, optionalAuth } from "../middlewares/auth";
import { getOwnedStore, normalizeIdentifier } from "../lib/autoparts";
import {
  buildFlexaProductQr,
  buildFlexaStoreQr,
  checkSmartScanRateLimit,
  isAllowedFlexaQrPayload,
  isWalletOrPaymentQrPayload,
  listEnabledBarcodeProviders,
  lookupExternalProviders,
  lookupInternal,
  normalizeBarcode,
  parseFlexaQrPayload,
  validateBarcodeChecksum,
  verifySignedFlexaQr,
} from "../lib/smartScanProviders";
import { resolveBuyerCountry, countriesMatch } from "../lib/wholesaleCountry";
import { analyzeVisualSearchImage } from "../lib/aiProductSuggest";
import { compressImageForAi, validateAiImageUpload } from "../lib/aiImageSecurity";
import { assertWithinDailyQuota, recordAiUsage } from "../lib/flexaAiUsage";
import { isCapabilityEnabled, isFlexaAiMasterEnabled } from "../lib/flexaAi";
import { getWasabiObject } from "../lib/s3";
import { runGlobalSearchQuery } from "./global-search";

const router = Router();

/** Authenticated account country wins; body/query cannot spoof non-admin buyers. */
function resolveScanCountry(req: Request): ReturnType<typeof resolveBuyerCountry> {
  return resolveBuyerCountry({
    queryCountry: (req.body?.country ?? req.query?.country ?? null) as string | null,
    profileCountry: req.user?.country ?? null,
    admin: Boolean(req.user?.isSuperAdmin || req.user?.isAdmin),
  });
}

function requireScanCountry(req: Request, res: Response): string | null {
  const isAdmin = Boolean(req.user?.isSuperAdmin || req.user?.isAdmin);
  const resolved = resolveScanCountry(req);
  if (!isAdmin && !resolved.country) {
    res.status(400).json({
      error: resolved.error
        || (req.userId
          ? "Your account country is required for Smart Scan. Update your profile country."
          : "Select a marketplace country before using Smart Scan."),
      code: "COUNTRY_REQUIRED",
      listings: [],
      matches: [],
    });
    return null;
  }
  return resolved.country;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Only image files are allowed"));
    }
    cb(null, true);
  },
});

function rateLimitOrReject(req: Request, res: Response): boolean {
  const key = `smart-scan:${req.userId || req.ip || "anon"}`;
  const check = checkSmartScanRateLimit(key, 40, 60_000);
  if (!check.allowed) {
    res.status(429).json({
      error: "Too many Smart Scan requests. Please wait and try again.",
      retryAfterMs: check.retryAfterMs,
    });
    return false;
  }
  return true;
}

async function recordEvent(input: {
  userId?: number | null;
  mode: string;
  rawPayload?: string | null;
  result: Record<string, unknown>;
  matchType?: string | null;
  country?: string | null;
}) {
  try {
    const [row] = await db
      .insert(smartScanEventsTable)
      .values({
        userId: input.userId ?? null,
        mode: input.mode,
        // Minimize retention of raw QR / image payloads
        rawPayload: input.rawPayload ? String(input.rawPayload).slice(0, 120) : null,
        result: input.result,
        matchType: input.matchType ?? null,
        country: input.country ?? null,
      })
      .returning({ id: smartScanEventsTable.id });
    return row?.id ?? null;
  } catch {
    return null;
  }
}

function globalHitsToMatches(hits: Awaited<ReturnType<typeof runGlobalSearchQuery>>["results"]) {
  return hits.map((hit) => ({
    id: hit.id,
    module: hit.module,
    title: hit.title,
    subtitle: hit.sellerName || hit.category || undefined,
    imageUrl: hit.image ?? null,
    price: hit.price ?? null,
    currency: hit.currency ?? null,
    sellerName: hit.sellerName ?? null,
    listingId: hit.module === "auto-parts" || hit.module === "market" ? Number(hit.id) : null,
    storeId: null as number | null,
    href: hit.canonicalRoute,
    canonicalRoute: hit.canonicalRoute,
    matchReason: hit.matchReason,
    verified: false,
    availability: hit.inventory != null ? (hit.inventory > 0 ? "in_stock" : "out_of_stock") : "unknown",
  }));
}

async function findPublishedListingsForCatalog(catalogProductId: number, country: string) {
  return db
    .select()
    .from(autopartsListingsTable)
    .where(
      and(
        eq(autopartsListingsTable.catalogProductId, catalogProductId),
        eq(autopartsListingsTable.status, "published"),
        sql`lower(${autopartsListingsTable.country}) = lower(${country})`,
      ),
    )
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(20);
}

async function searchWholesaleBySkuOrBarcode(code: string, country: string) {
  try {
    const needle = code.slice(0, 64);
    return await db
      .select()
      .from(wholesaleProductsTable)
      .where(
        and(
          eq(wholesaleProductsTable.status, "active"),
          sql`lower(coalesce(${wholesaleProductsTable.country}, '')) = lower(${country})`,
          or(
            eq(wholesaleProductsTable.sku, needle),
            ilike(wholesaleProductsTable.title, `%${needle}%`),
          )!,
        ),
      )
      .limit(20);
  } catch {
    return [];
  }
}

/** Only accept relative Wasabi keys under uploads/ that are scoped to the caller. */
function assertOwnedWasabiKey(rawKey: string, userId: number): string | null {
  const key = String(rawKey || "").trim().replace(/^\/+/, "");
  if (!key || key.includes("..") || key.includes("://") || key.includes("\\")) return null;
  if (!key.startsWith("uploads/")) return null;
  if (!(key.includes(`/${userId}/`) || key.includes(`/user-${userId}/`) || key.includes(`uploads/${userId}/`))) {
    return null;
  }
  return key;
}

async function bufferFromWasabiKey(key: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  try {
    const obj = await getWasabiObject(key);
    const body = obj.Body;
    if (!body) return null;
    const bytes = Buffer.from(await body.transformToByteArray());
    const mimeType = (obj.ContentType || "image/jpeg").split(";")[0].trim();
    if (!mimeType.startsWith("image/")) return null;
    return { buffer: bytes, mimeType };
  } catch {
    return null;
  }
}

/* ─── Barcode ────────────────────────────────────────────────────────────── */

router.post("/smart-scan/barcode", optionalAuth, async (req, res): Promise<void> => {
  if (!rateLimitOrReject(req, res)) return;

  const code = normalizeBarcode(String(req.body?.code || req.body?.barcode || ""));
  if (!code) {
    res.status(400).json({ error: "code is required" });
    return;
  }

  const checksum = validateBarcodeChecksum(code);
  if (!checksum.ok) {
    res.status(400).json({
      error: "Invalid barcode checksum",
      code: "INVALID_BARCODE",
      reason: checksum.reason,
      listings: [],
      matches: [],
    });
    return;
  }

  const country = requireScanCountry(req, res);
  if (country === null) return;

  const internal = await lookupInternal(code);
  if (internal) {
    const listings = await findPublishedListingsForCatalog(internal.catalogProductId, country);
    const matches = listings.map((listing) => ({
      id: listing.id,
      module: "auto-parts" as const,
      title: listing.title,
      subtitle: listing.brand || listing.oem || undefined,
      listingId: listing.id,
      storeId: listing.storeId,
      href: `/autoparts/product/${listing.id}`,
      canonicalRoute: `/autoparts/product/${listing.id}`,
      price: typeof listing.priceMinor === "number" ? listing.priceMinor / 100 : null,
      currency: listing.currency,
      verified: internal.product.verificationStatus === "verified",
      matchReason: "exact_barcode",
    }));
    const result = {
      verified: internal.product.verificationStatus === "verified",
      matchType: "exact",
      source: "internal",
      catalogProduct: internal.product,
      identifier: { type: internal.identifierType, value: internal.value, format: checksum.format },
      listings,
      matches,
      providersEnabled: listEnabledBarcodeProviders(),
      note: "Barcode is not a unique merchant listing id — all eligible offers are returned.",
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "barcode",
      rawPayload: code,
      result: { matchType: result.matchType, count: matches.length },
      matchType: "exact",
      country,
    });
    res.json({ ...result, eventId });
    return;
  }

  // Cross-module: wholesale SKU + text global search on the barcode digits (no invented hits)
  const wholesaleHits = await searchWholesaleBySkuOrBarcode(code, country);
  const global = await runGlobalSearchQuery({ q: code, country, limit: 24 });
  const matches = [
    ...wholesaleHits.map((p) => ({
      id: p.id,
      module: "wholesale" as const,
      title: p.title,
      subtitle: p.sku || undefined,
      href: `/wholesale/products/${p.id}`,
      canonicalRoute: `/wholesale/products/${p.id}`,
      price: p.unitPrice ?? null,
      currency: p.currency ?? "USD",
      verified: false,
      matchReason: "wholesale_sku_or_title",
    })),
    ...globalHitsToMatches(global.results),
  ];

  const external = await lookupExternalProviders(code);
  if (external) {
    const result = {
      verified: false,
      matchType: "external",
      source: external.provider,
      external,
      catalogProduct: null,
      listings: [],
      matches,
      note: "External barcode hits are informational until verified in the Flexa catalog. Never simulated.",
      providersEnabled: listEnabledBarcodeProviders(),
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "barcode",
      rawPayload: code,
      result: { matchType: "external", count: matches.length },
      matchType: "external",
      country,
    });
    res.json({ ...result, eventId });
    return;
  }

  const result = {
    verified: false,
    matchType: matches.length ? "fuzzy" : "none",
    source: null,
    catalogProduct: null,
    listings: [],
    matches,
    providersEnabled: listEnabledBarcodeProviders(),
    message: matches.length ? undefined : "No match found. You can enter the product manually.",
  };
  const eventId = await recordEvent({
    userId: req.userId,
    mode: "barcode",
    rawPayload: code,
    result: { matchType: result.matchType, count: matches.length },
    matchType: result.matchType,
    country,
  });
  res.json({ ...result, eventId });
});

/* ─── QR ─────────────────────────────────────────────────────────────────── */

router.post("/smart-scan/qr", optionalAuth, async (req, res): Promise<void> => {
  if (!rateLimitOrReject(req, res)) return;

  const payload = String(req.body?.payload || req.body?.qr || req.body?.data || "").trim();
  if (!payload) {
    res.status(400).json({ error: "payload is required" });
    return;
  }

  if (isWalletOrPaymentQrPayload(payload)) {
    res.status(400).json({
      allowed: false,
      matchType: "rejected",
      reason: "Wallet or payment QR codes are not product codes.",
      openUrl: null,
      matches: [],
    });
    return;
  }

  // Security: never auto-open external URLs
  if (!isAllowedFlexaQrPayload(payload)) {
    const result = {
      allowed: false,
      matchType: "rejected",
      reason: "External or unsupported QR payloads are not auto-opened. Only flexa:product: / flexa:store: / flexa:signed: are accepted.",
      openUrl: null,
      matches: [],
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "qr",
      rawPayload: payload.slice(0, 80),
      result,
      matchType: "rejected",
    });
    res.status(400).json({ ...result, eventId });
    return;
  }

  const country = requireScanCountry(req, res);
  if (country === null) return;

  const parsed = parseFlexaQrPayload(payload);

  if (parsed.kind === "product" && parsed.id) {
    const [listing] = await db
      .select()
      .from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.id, parsed.id))
      .limit(1);

    if (listing && listing.status === "published") {
      if (!countriesMatch(listing.country, country)) {
        res.status(404).json({
          allowed: true,
          matchType: "none",
          error: "Product not available in your country",
          code: "COUNTRY_MISMATCH",
          openUrl: null,
          matches: [],
        });
        return;
      }
      const [store] = await db
        .select()
        .from(autopartsStoresTable)
        .where(eq(autopartsStoresTable.id, listing.storeId))
        .limit(1);
      if (!store || String(store.status).toLowerCase() !== "approved") {
        res.status(404).json({
          allowed: true,
          matchType: "none",
          error: "Product not found",
          openUrl: null,
          matches: [],
        });
        return;
      }
      const match = {
        id: listing.id,
        module: "auto-parts" as const,
        title: listing.title,
        listingId: listing.id,
        storeId: listing.storeId,
        href: `/autoparts/product/${listing.id}`,
        canonicalRoute: `/autoparts/product/${listing.id}`,
        verified: false,
      };
      const result = {
        allowed: true,
        matchType: "qr_product",
        listing,
        store: {
          id: store.id,
          name: store.name,
          slug: store.slug,
          city: store.city,
          country: store.country,
          status: store.status,
        },
        matches: [match],
        openUrl: null,
      };
      const eventId = await recordEvent({
        userId: req.userId,
        mode: "qr",
        rawPayload: `flexa:product:${parsed.id}`,
        result: { matchType: "qr_product", id: listing.id },
        matchType: "qr_product",
        country,
      });
      res.json({ ...result, eventId });
      return;
    }

    const [catalog] = await db
      .select()
      .from(autopartsCatalogProductsTable)
      .where(eq(autopartsCatalogProductsTable.id, parsed.id))
      .limit(1);
    if (catalog) {
      const listings = await findPublishedListingsForCatalog(catalog.id, country);
      const matches = listings.map((row) => ({
        id: row.id,
        module: "auto-parts" as const,
        title: row.title,
        listingId: row.id,
        storeId: row.storeId,
        href: `/autoparts/product/${row.id}`,
        canonicalRoute: `/autoparts/product/${row.id}`,
        verified: false,
      }));
      const result = {
        allowed: true,
        matchType: "qr_product",
        catalogProduct: catalog,
        listings,
        matches,
        openUrl: null,
      };
      const eventId = await recordEvent({
        userId: req.userId,
        mode: "qr",
        rawPayload: `flexa:product:${parsed.id}`,
        result: { matchType: "qr_product", count: matches.length },
        matchType: "qr_product",
        country,
      });
      res.json({ ...result, eventId });
      return;
    }

    res.status(404).json({ allowed: true, matchType: "none", error: "Product not found", openUrl: null, matches: [] });
    return;
  }

  if (parsed.kind === "store" && parsed.id) {
    const [store] = await db
      .select()
      .from(autopartsStoresTable)
      .where(eq(autopartsStoresTable.id, parsed.id))
      .limit(1);
    if (!store || store.status !== "approved") {
      res.status(404).json({ allowed: true, matchType: "none", error: "Store not found", openUrl: null, matches: [] });
      return;
    }
    if (!countriesMatch(store.country, country)) {
      res.status(404).json({
        allowed: true,
        matchType: "none",
        error: "Store not available in your country",
        code: "COUNTRY_MISMATCH",
        openUrl: null,
        matches: [],
      });
      return;
    }
    const match = {
      id: store.id,
      module: "auto-parts" as const,
      title: store.name,
      storeId: store.id,
      href: `/autoparts/${store.id}`,
      canonicalRoute: `/autoparts/store/${store.id}`,
      verified: false,
    };
    const result = {
      allowed: true,
      matchType: "qr_store",
      store: {
        id: store.id,
        name: store.name,
        slug: store.slug,
        city: store.city,
        country: store.country,
        status: store.status,
        logoUrl: store.logoUrl,
      },
      matches: [match],
      openUrl: null,
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "qr",
      rawPayload: `flexa:store:${parsed.id}`,
      result: { matchType: "qr_store", id: store.id },
      matchType: "qr_store",
      country,
    });
    res.json({ ...result, eventId });
    return;
  }

  if (parsed.kind === "signed") {
    const verified = verifySignedFlexaQr(parsed.token);
    const result = {
      allowed: true,
      matchType: "signed",
      tokenPresent: !!parsed.token,
      verified: verified.verified,
      note: verified.verified
        ? "Signed QR verified server-side; external URLs are never opened."
        : `Signed QR not verified (${verified.reason}). External URLs are never opened.`,
      openUrl: null,
      matches: [],
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "qr",
      rawPayload: "flexa:signed:*",
      result: { matchType: "signed", verified: verified.verified },
      matchType: "signed",
      country,
    });
    res.json({ ...result, eventId });
    return;
  }

  res.status(400).json({
    allowed: false,
    matchType: "rejected",
    reason: parsed.reason || "Unsupported QR",
    openUrl: null,
    matches: [],
  });
});

/* ─── Photo (Gemini visual — always non-verified) ────────────────────────── */

router.post(
  "/smart-scan/photo",
  requireAuth,
  upload.single("image"),
  async (req, res): Promise<void> => {
    if (!rateLimitOrReject(req, res)) return;

    const country = requireScanCountry(req, res);
    if (country === null) return;

    const wasabiKeyRaw = String(req.body?.wasabiKey || req.body?.imageKey || "").trim();
    let imageBuffer: Buffer | null = null;
    let mimeType = "image/jpeg";
    let wasabiKey: string | null = null;

    if (req.file) {
      const validated = validateAiImageUpload({
        buffer: req.file.buffer,
        declaredMime: req.file.mimetype,
      });
      if (!validated.ok) {
        res.status(400).json({ error: validated.error || "Invalid image", verified: false, matchType: "ai_unverified", matches: [] });
        return;
      }
      const compressed = compressImageForAi(validated.buffer, validated.mimeType);
      imageBuffer = compressed.buffer;
      mimeType = compressed.mimeType;
    } else if (wasabiKeyRaw) {
      if (!req.userId) {
        res.status(401).json({ error: "Authentication required for storage-key photo scan" });
        return;
      }
      const owned = assertOwnedWasabiKey(wasabiKeyRaw, req.userId);
      if (!owned) {
        res.status(403).json({
          error: "Wasabi key is not an owned upload under uploads/{userId}/",
          code: "WASABI_KEY_FORBIDDEN",
          matches: [],
        });
        return;
      }
      const fetched = await bufferFromWasabiKey(owned);
      if (!fetched) {
        res.status(404).json({ error: "Could not load image from storage", matches: [] });
        return;
      }
      const validated = validateAiImageUpload({
        buffer: fetched.buffer,
        declaredMime: fetched.mimeType,
      });
      if (!validated.ok) {
        res.status(400).json({ error: validated.error || "Invalid stored image", matches: [] });
        return;
      }
      const compressed = compressImageForAi(validated.buffer, validated.mimeType);
      imageBuffer = compressed.buffer;
      mimeType = compressed.mimeType;
      wasabiKey = owned;
    } else {
      res.status(400).json({
        error: "Provide multipart field 'image' or an owned wasabiKey under uploads/{userId}/",
        matches: [],
      });
      return;
    }

    if (!isFlexaAiMasterEnabled() || !isCapabilityEnabled("visual_search")) {
      res.status(503).json({
        error: "Visual Smart Scan is not configured",
        verified: false,
        matchType: "ai_unverified",
        matches: [],
      });
      return;
    }

    try {
      await assertWithinDailyQuota({ userId: req.userId!, capability: "visual_search" });
    } catch (err: any) {
      res.status(429).json({ error: err?.message || "AI quota exceeded", code: err?.code || "AI_QUOTA_EXCEEDED", matches: [] });
      return;
    }

    let keywords = "";
    let description = "";
    let confidence: "high" | "medium" | "low" = "low";
    let brand: string | null = null;
    let barcodeOrQr: string | null = null;
    let searchQueries: string[] = [];
    let model = "unknown";
    let provider = "gemini";

    try {
      const analyzed = await analyzeVisualSearchImage({
        image: { mimeType, data: imageBuffer! },
        language: String(req.body?.language || "en").slice(0, 8),
      });
      model = analyzed.model;
      provider = analyzed.provider;
      keywords = String(analyzed.suggestion.keywords || "").trim();
      description = String(analyzed.suggestion.description || "").trim();
      confidence = (["high", "medium", "low"].includes(String(analyzed.suggestion.confidence))
        ? analyzed.suggestion.confidence
        : "low") as "high" | "medium" | "low";
      brand = analyzed.suggestion.brand ?? null;
      barcodeOrQr = analyzed.suggestion.barcodeOrQr ?? null;
      searchQueries = Array.from(
        new Set(
          [
            keywords,
            ...(analyzed.suggestion.searchQueries || []),
            brand,
            barcodeOrQr,
            ...(analyzed.suggestion.partNumbers || []),
          ]
            .map((q) => String(q || "").trim())
            .filter((q) => q.length >= 2),
        ),
      ).slice(0, 6);

      await recordAiUsage({
        userId: req.userId!,
        capability: "visual_search",
        model,
        provider,
        inputChars: imageBuffer!.byteLength,
        outputChars: JSON.stringify(analyzed.suggestion).length,
        feature: "smart_scan_photo",
        success: true,
      }).catch(() => undefined);
    } catch (err: any) {
      await recordAiUsage({
        userId: req.userId!,
        capability: "visual_search",
        model: "unknown",
        provider: "gemini",
        inputChars: imageBuffer!.byteLength,
        outputChars: 0,
        feature: "smart_scan_photo",
        success: false,
      }).catch(() => undefined);
      const status = err?.status === 429 ? 429 : err?.code === "AI_NOT_CONFIGURED" ? 503 : 500;
      res.status(status).json({
        error: status === 503
          ? "Visual Smart Scan is not configured"
          : "Failed to analyze image. Please try text or barcode search.",
        code: err?.code || "AI_ERROR",
        verified: false,
        matchType: "ai_unverified",
        matches: [],
      });
      return;
    }

    // Search actual catalogs — never invent products. Keyword text match only (no embedding index).
    const matchBuckets = await Promise.all(
      (searchQueries.length ? searchQueries : keywords ? [keywords] : []).map((q) =>
        runGlobalSearchQuery({ q, country, limit: 16 }),
      ),
    );
    const seen = new Set<string>();
    const matches = [];
    for (const bucket of matchBuckets) {
      for (const hit of globalHitsToMatches(bucket.results)) {
        const key = `${hit.module}:${hit.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        matches.push(hit);
      }
    }

    const result = {
      verified: false,
      matchType: "ai_unverified",
      ai: {
        keywords,
        description,
        confidence,
        brand,
        barcodeOrQr,
        searchQueries,
        available: true,
        provider,
        model,
      },
      wasabiKey,
      listings: [],
      matches,
      matchMethod: "ai_keywords_db_text",
      visualEmbeddingSearch: false,
      note: "AI visual matches are non-verified keyword/text matches against live catalogs — not embedding visual similarity. Confirm before purchase.",
    };

    const eventId = await recordEvent({
      userId: req.userId,
      mode: "photo",
      rawPayload: wasabiKey || `upload:${mimeType}`,
      result: { matchType: "ai_unverified", count: matches.length, keywords },
      matchType: "ai_unverified",
      country,
    });

    res.json({ ...result, eventId });
  },
);

/* ─── Manual ─────────────────────────────────────────────────────────────── */

router.post("/smart-scan/manual", optionalAuth, async (req, res): Promise<void> => {
  if (!rateLimitOrReject(req, res)) return;

  const body = req.body || {};
  const q = String(body.q || body.query || body.title || "").trim().slice(0, 120);
  const oem = normalizeIdentifier(String(body.oem || ""));
  const brand = String(body.brand || "").trim().slice(0, 80);
  // Authoritative country — never let body.country override the buyer profile for non-admins.
  const country = requireScanCountry(req, res);
  if (country === null) return;

  if (!q && !oem && !brand) {
    res.status(400).json({ error: "Provide q, oem, or brand", matches: [] });
    return;
  }

  const queryText = [q, brand, oem].filter(Boolean).join(" ").trim();
  const global = queryText.length >= 2
    ? await runGlobalSearchQuery({ q: queryText, country, limit: 40 })
    : { results: [], groups: {} };

  // Keep Autoparts OEM exact filter as an additive precision pass
  let oemListings: (typeof autopartsListingsTable.$inferSelect)[] = [];
  if (oem) {
    oemListings = await db
      .select()
      .from(autopartsListingsTable)
      .where(
        and(
          eq(autopartsListingsTable.status, "published"),
          eq(autopartsListingsTable.oem, oem),
          sql`lower(${autopartsListingsTable.country}) = lower(${country})`,
        ),
      )
      .orderBy(desc(autopartsListingsTable.updatedAt))
      .limit(40);
  }

  const matches = [
    ...oemListings.map((listing) => ({
      id: listing.id,
      module: "auto-parts" as const,
      title: listing.title,
      listingId: listing.id,
      storeId: listing.storeId,
      href: `/autoparts/product/${listing.id}`,
      canonicalRoute: `/autoparts/product/${listing.id}`,
      verified: false,
      matchReason: "exact_oem",
    })),
    ...globalHitsToMatches(global.results),
  ];

  const result = {
    verified: false,
    matchType: matches.length ? "fuzzy" : "none",
    query: { q, oem, brand, country },
    listings: oemListings,
    matches,
  };

  const eventId = await recordEvent({
    userId: req.userId,
    mode: "manual",
    rawPayload: JSON.stringify({ q, oem, brand }),
    result: { matchType: result.matchType, count: matches.length },
    matchType: result.matchType,
    country,
  });

  res.json({ ...result, eventId });
});

/* ─── History ────────────────────────────────────────────────────────────── */

router.get("/smart-scan/history", requireAuth, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(smartScanEventsTable)
    .where(eq(smartScanEventsTable.userId, req.userId!))
    .orderBy(desc(smartScanEventsTable.createdAt))
    .limit(50);
  res.json({ events: rows });
});

/* ─── QR generate (merchant, published listing) ──────────────────────────── */

router.post("/smart-scan/qr/generate", requireAuth, async (req, res): Promise<void> => {
  const body = req.body || {};
  const listingId = Number(body.listingId);
  const storeId = body.storeId != null ? Number(body.storeId) : null;

  const store = await getOwnedStore(req.userId!);
  if (!store || store.status !== "approved") {
    res.status(403).json({ error: "Approved store required to generate Flexa QR" });
    return;
  }

  if (storeId && storeId !== store.id) {
    res.status(403).json({ error: "Not your store" });
    return;
  }

  if (listingId) {
    const [listing] = await db
      .select()
      .from(autopartsListingsTable)
      .where(
        and(
          eq(autopartsListingsTable.id, listingId),
          eq(autopartsListingsTable.storeId, store.id),
        ),
      )
      .limit(1);
    if (!listing || listing.status !== "published") {
      res.status(400).json({ error: "Only published listings can get a Flexa product QR" });
      return;
    }
    const payload = buildFlexaProductQr(listing.id);
    res.json({
      payload,
      scheme: "flexa:product:",
      listingId: listing.id,
      note: "Clients must resolve via POST /smart-scan/qr — never open arbitrary URLs from QR content.",
    });
    return;
  }

  const payload = buildFlexaStoreQr(store.id);
  res.json({
    payload,
    scheme: "flexa:store:",
    storeId: store.id,
    note: "Clients must resolve via POST /smart-scan/qr — never open arbitrary URLs from QR content.",
  });
});

export default router;
