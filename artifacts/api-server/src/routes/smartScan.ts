/**
 * Flexa Smart Scan — barcode, QR, photo, manual lookup for Marketplace + Auto Parts.
 * Secure QR: only flexa:product: / flexa:store: / flexa:signed: — never auto-open external URLs.
 * AI photo matches are always marked non-verified. Never fabricates catalog records.
 */
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { legacyPhotoHelp } from "../lib/legacyAi";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  db,
  autopartsCatalogProductsTable,
  autopartsListingsTable,
  autopartsStoresTable,
  listingsTable,
  categoriesTable,
  smartScanEventsTable,
} from "@workspace/db";
import { requireAuth, optionalAuth } from "../middlewares/auth";
import {
  AUTOPARTS_PUBLIC_LAUNCH,
  canAccessAutoparts,
} from "../lib/autopartsAccess";
import { getOwnedStore, normalizeIdentifier } from "../lib/autoparts";
import {
  buildFlexaProductQr,
  buildFlexaStoreQr,
  checkSmartScanRateLimit,
  isAllowedFlexaQrPayload,
  listEnabledBarcodeProviders,
  isWalletOrPaymentQrPayload,
  lookupExternalProviders,
  lookupInternal,
  normalizeBarcode,
  parseFlexaQrPayload,
  validateBarcodeChecksum,
  verifySignedFlexaQr,
} from "../lib/smartScanProviders";
import { resolveBuyerCountry, countriesMatch } from "../lib/wholesaleCountry";
import { validateAiImageUpload, compressImageForAi } from "../lib/aiImageSecurity";
import { analyzeVisualSearchImage, suggestProductFromImage } from "../lib/aiProductSuggest";
import { isCapabilityEnabled, isFlexaAiMasterEnabled } from "../lib/flexaAi";
import { assertWithinDailyQuota, recordAiUsage } from "../lib/flexaAiUsage";
import { isPubliclyDiscoverable } from "../lib/productEligibility";
import { fetchSmartScanWasabiImage } from "../lib/smartScanWasabi";
import { isGeminiConfigured, shouldPreferGemini } from "../lib/geminiProvider";

const router = Router();

/** Authenticated account country wins; body/query cannot spoof non-admin buyers. Never defaults to Haiti. */
function resolveScanCountry(req: Request): string | null {
  const resolved = resolveBuyerCountry({
    queryCountry: (req.body?.country ?? req.query?.country ?? null) as string | null,
    profileCountry: req.user?.country ?? null,
    admin: Boolean(req.user?.isSuperAdmin || req.user?.isAdmin),
  });
  return resolved.country;
}

function requireMarketplaceCountry(req: Request, res: Response): string | null {
  const isAdmin = Boolean(req.user?.isSuperAdmin || req.user?.isAdmin);
  const country = resolveScanCountry(req);
  if (!country && !isAdmin) {
    res.status(400).json({
      code: "COUNTRY_REQUIRED",
      error: req.userId
        ? "Your account country is required for Smart Scan. Update your profile country."
        : "Select a marketplace country.",
    });
    return null;
  }
  return country;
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

async function requireSmartScanAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  if (AUTOPARTS_PUBLIC_LAUNCH) {
    next();
    return;
  }
  await requireAuth(req, res, async () => {
    if (canAccessAutoparts(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Smart Scan preview is Super Admin only" });
  });
}

async function requireSmartScanAuth(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (canAccessAutoparts(req.user) || AUTOPARTS_PUBLIC_LAUNCH) {
      next();
      return;
    }
    res.status(403).json({ error: "Smart Scan preview is Super Admin only" });
  });
}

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

function escapeIlike(term: string): string {
  return term.replace(/[%_\\]/g, "\\$&");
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
        rawPayload: input.rawPayload ?? null,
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

async function findPublishedListingsForCatalog(catalogProductId: number, country?: string | null) {
  const conds = [
    eq(autopartsListingsTable.catalogProductId, catalogProductId),
    eq(autopartsListingsTable.status, "published"),
    eq(autopartsStoresTable.status, "approved"),
  ];
  if (country) {
    conds.push(sql`lower(${autopartsListingsTable.country}) = lower(${country})`);
  }
  const rows = await db
    .select({ listing: autopartsListingsTable })
    .from(autopartsListingsTable)
    .innerJoin(autopartsStoresTable, eq(autopartsListingsTable.storeId, autopartsStoresTable.id))
    .where(and(...conds))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(20);
  return rows.map((r) => r.listing);
}

async function searchAutopartsByText(q: string, country?: string | null) {
  const needle = q.trim().slice(0, 120);
  if (!needle) return [];
  const pat = `%${escapeIlike(needle)}%`;
  const conds = [
    eq(autopartsListingsTable.status, "published"),
    eq(autopartsStoresTable.status, "approved"),
    or(
      ilike(autopartsListingsTable.title, pat),
      ilike(autopartsListingsTable.brand, pat),
      ilike(autopartsListingsTable.oem, pat),
      ilike(autopartsListingsTable.description, pat),
    )!,
  ];
  if (country) {
    conds.push(sql`lower(${autopartsListingsTable.country}) = lower(${country})`);
  }
  const rows = await db
    .select({ listing: autopartsListingsTable })
    .from(autopartsListingsTable)
    .innerJoin(autopartsStoresTable, eq(autopartsListingsTable.storeId, autopartsStoresTable.id))
    .where(and(...conds))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(20);
  return rows.map((r) => r.listing);
}

/** Market listings search — reuses production catalog, never invents products. */
async function searchMarketByText(q: string, country?: string | null) {
  const needle = q.trim().slice(0, 120);
  if (!needle) return [];
  const pat = `%${escapeIlike(needle)}%`;
  const conds = [
    eq(listingsTable.status, "available"),
    or(ilike(listingsTable.title, pat), ilike(listingsTable.description, pat))!,
  ];
  if (country) {
    conds.push(sql`lower(${listingsTable.country}) = lower(${country})`);
  }
  const rows = await db
    .select({
      listing: listingsTable,
      categoryName: categoriesTable.name,
    })
    .from(listingsTable)
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .where(and(...conds))
    .orderBy(desc(listingsTable.isBoosted), desc(listingsTable.createdAt))
    .limit(20);

  return rows
    .filter((row) => isPubliclyDiscoverable(row.listing as any))
    .map((row) => ({
      id: row.listing.id,
      module: "market" as const,
      title: row.listing.title,
      description: row.listing.description,
      price: row.listing.price,
      currency: row.listing.currency,
      images: row.listing.images,
      country: row.listing.country,
      city: row.listing.city,
      category: row.categoryName,
      brand: null,
      oem: null,
      matchType: "fuzzy" as const,
      canonicalRoute: `/listings/${row.listing.id}`,
    }));
}

async function searchModuleAware(q: string, country?: string | null) {
  const [autoparts, market] = await Promise.all([
    searchAutopartsByText(q, country),
    searchMarketByText(q, country),
  ]);
  const autopartsHits = autoparts.map((listing) => ({
    id: listing.id,
    module: "autoparts" as const,
    title: listing.title,
    description: listing.description,
    price: listing.priceMinor / 100,
    currency: listing.currency,
    images: listing.photos,
    country: listing.country,
    city: listing.city,
    category: listing.categoryId,
    brand: listing.brand,
    oem: listing.oem,
    matchType: "fuzzy" as const,
    canonicalRoute: `/autoparts/product/${listing.id}`,
    listing,
  }));
  return { autopartsHits, marketHits: market, listings: autoparts };
}

/* ─── Barcode ────────────────────────────────────────────────────────────── */

router.post("/smart-scan/barcode", optionalAuth, requireSmartScanAccess, async (req, res): Promise<void> => {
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

  const country = requireMarketplaceCountry(req, res);
  if (country === null && !(req.user?.isSuperAdmin || req.user?.isAdmin)) return;
  // Admin may proceed with null (all countries); non-admin already rejected.

  const internal = await lookupInternal(code);
  if (internal) {
    const listings = await findPublishedListingsForCatalog(internal.catalogProductId, country);
    const marketHits = await searchMarketByText(code, country);
    const result = {
      verified: internal.product.verificationStatus === "verified",
      matchType: "exact",
      source: "internal",
      catalogProduct: internal.product,
      identifier: { type: internal.identifierType, value: internal.value },
      listings,
      modules: {
        autoparts: listings,
        market: marketHits,
      },
      providersEnabled: listEnabledBarcodeProviders(),
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "barcode",
      rawPayload: code,
      result,
      matchType: "exact",
      country,
    });
    res.json({ ...result, eventId });
    return;
  }

  const external = await lookupExternalProviders(code);
  if (external) {
    const result = {
      verified: false,
      matchType: "external",
      source: external.provider,
      external,
      catalogProduct: null,
      listings: [],
      modules: { autoparts: [], market: [] },
      note: "External barcode hits are informational until verified in the Flexa catalog.",
      providersEnabled: listEnabledBarcodeProviders(),
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "barcode",
      rawPayload: code,
      result,
      matchType: "external",
      country,
    });
    res.json({ ...result, eventId });
    return;
  }

  // Fallback: fuzzy text search across marketplace + autoparts for the code string
  const fuzzy = await searchModuleAware(code, country);
  const result = {
    verified: false,
    matchType: fuzzy.autopartsHits.length || fuzzy.marketHits.length ? "fuzzy" : "none",
    source: null,
    catalogProduct: null,
    listings: fuzzy.listings,
    modules: {
      autoparts: fuzzy.autopartsHits,
      market: fuzzy.marketHits,
    },
    providersEnabled: listEnabledBarcodeProviders(),
    message: fuzzy.autopartsHits.length || fuzzy.marketHits.length
      ? "No exact barcode match. Showing related catalog hits."
      : "No match found. You can enter the part manually.",
  };
  const eventId = await recordEvent({
    userId: req.userId,
    mode: "barcode",
    rawPayload: code,
    result,
    matchType: result.matchType,
    country,
  });
  res.json({ ...result, eventId });
});

/* ─── QR ─────────────────────────────────────────────────────────────────── */

router.post("/smart-scan/qr", optionalAuth, requireSmartScanAccess, async (req, res): Promise<void> => {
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
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "qr",
      rawPayload: payload.slice(0, 500),
      result,
      matchType: "rejected",
    });
    res.status(400).json({ ...result, eventId });
    return;
  }

  const parsed = parseFlexaQrPayload(payload);
  const country = requireMarketplaceCountry(req, res);
  if (country === null && !(req.user?.isSuperAdmin || req.user?.isAdmin)) return;
  const isAdmin = Boolean(req.user?.isSuperAdmin || req.user?.isAdmin);

  if (parsed.kind === "product" && parsed.id) {
    // Prefer listing id, fall back to catalog product id
    const [listing] = await db
      .select()
      .from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.id, parsed.id))
      .limit(1);

    if (
      listing &&
      listing.status === "published" &&
      (isAdmin || !country || countriesMatch(listing.country, country))
    ) {
      const [store] = await db
        .select()
        .from(autopartsStoresTable)
        .where(eq(autopartsStoresTable.id, listing.storeId))
        .limit(1);
      // Align with global search: only surface listings from approved stores.
      if (!store || store.status !== "approved") {
        // Fall through to catalog / market / 404 paths below.
      } else {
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
        openUrl: null,
      };
      const eventId = await recordEvent({
        userId: req.userId,
        mode: "qr",
        rawPayload: payload,
        result,
        matchType: "qr_product",
        country,
      });
      res.json({ ...result, eventId });
      return;
      }
    }

    // Also try marketplace listing id for global Smart Scan QR product payloads
    const [marketListing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, parsed.id))
      .limit(1);
    if (
      marketListing &&
      isPubliclyDiscoverable(marketListing as any) &&
      (isAdmin || !country || countriesMatch(marketListing.country, country))
    ) {
      const result = {
        allowed: true,
        matchType: "qr_product",
        module: "market",
        listing: {
          id: marketListing.id,
          title: marketListing.title,
          price: marketListing.price,
          currency: marketListing.currency,
          country: marketListing.country,
          images: marketListing.images,
        },
        openUrl: null,
        canonicalRoute: `/listings/${marketListing.id}`,
      };
      const eventId = await recordEvent({
        userId: req.userId,
        mode: "qr",
        rawPayload: payload,
        result,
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
      const result = {
        allowed: true,
        matchType: "qr_product",
        catalogProduct: catalog,
        listings,
        openUrl: null,
      };
      const eventId = await recordEvent({
        userId: req.userId,
        mode: "qr",
        rawPayload: payload,
        result,
        matchType: "qr_product",
        country,
      });
      res.json({ ...result, eventId });
      return;
    }

    res.status(404).json({ allowed: true, matchType: "none", error: "Product not found", openUrl: null });
    return;
  }

  if (parsed.kind === "store" && parsed.id) {
    const [store] = await db
      .select()
      .from(autopartsStoresTable)
      .where(eq(autopartsStoresTable.id, parsed.id))
      .limit(1);
    if (
      !store ||
      store.status !== "approved" ||
      (!isAdmin && country && !countriesMatch(store.country, country))
    ) {
      res.status(404).json({ allowed: true, matchType: "none", error: "Store not found", openUrl: null });
      return;
    }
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
      openUrl: null,
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "qr",
      rawPayload: payload,
      result,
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
    };
    const eventId = await recordEvent({
      userId: req.userId,
      mode: "qr",
      rawPayload: "flexa:signed:*",
      result,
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
  });
});

/* ─── Photo (AI visual — always non-verified; Gemini preferred) ──────────── */

router.post(
  "/smart-scan/photo",
  requireSmartScanAuth,
  upload.single("image"),
  async (req, res): Promise<void> => {
    if (!rateLimitOrReject(req, res)) return;

    const country = requireMarketplaceCountry(req, res);
    if (country === null && !(req.user?.isSuperAdmin || req.user?.isAdmin)) return;

    if (req.body?.aiConsent !== "photo-v1") {
      // Legacy clients render the error field verbatim. Do not return fake matches
      // or fetch/store the image when the user has not authorized AI sharing.
      res.status(403).json({
        code: "AI_CONSENT_REQUIRED",
        error: req.body?.aiConsent === undefined
          ? legacyPhotoHelp(req.user?.preferredLanguage)
          : "Confirm AI sharing first.",
      });
      return;
    }
    const wasabiKeyRaw = String(req.body?.wasabiKey || req.body?.imageKey || "").trim();

    if (!req.file && !wasabiKeyRaw) {
      res.status(400).json({
        error: "Provide multipart field 'image' or a wasabiKey for an already-uploaded photo",
      });
      return;
    }

    if (!isFlexaAiMasterEnabled() || !isCapabilityEnabled("visual_search")) {
      // Still allow keyword-only search if client provided keywords with wasabi key path —
      // but do not claim AI analysis.
    }

    let imageBuffer: Buffer | null = null;
    let imageMime: string | null = null;
    let wasabiKey: string | null = null;

    if (req.file) {
      const validated = validateAiImageUpload({
        buffer: req.file.buffer,
        declaredMime: req.file.mimetype,
      });
      if (!validated.ok) {
        res.status(400).json({ error: validated.error, code: validated.code });
        return;
      }
      const compressed = compressImageForAi(validated.buffer, validated.mimeType);
      imageBuffer = compressed.buffer;
      imageMime = compressed.mimeType;
    } else if (wasabiKeyRaw) {
      const fetched = await fetchSmartScanWasabiImage(wasabiKeyRaw);
      if (!fetched.ok) {
        res.status(fetched.code === "OBJECT_NOT_FOUND" ? 404 : 400).json({
          error: fetched.error,
          code: fetched.code,
        });
        return;
      }
      const validated = validateAiImageUpload({
        buffer: fetched.buffer,
        declaredMime: fetched.contentType || "image/jpeg",
      });
      if (!validated.ok) {
        res.status(400).json({ error: validated.error, code: validated.code });
        return;
      }
      const compressed = compressImageForAi(validated.buffer, validated.mimeType);
      imageBuffer = compressed.buffer;
      imageMime = compressed.mimeType;
      wasabiKey = fetched.key;
    }

    let keywords = "";
    let description = "";
    let confidence: "high" | "medium" | "low" = "low";
    let category: string | null = null;
    let aiAvailable = false;
    let provider: string | null = null;
    let model: string | null = null;

    if (imageBuffer && imageMime) {
      if (req.userId) {
        try {
          await assertWithinDailyQuota({ userId: req.userId, capability: "visual_search" });
        } catch (err: any) {
          res.status(429).json({
            error: err?.message || "Rate limit exceeded",
            code: err?.code || "AI_QUOTA_EXCEEDED",
          });
          return;
        }
      }

      try {
        if (shouldPreferGemini() && isGeminiConfigured() && isFlexaAiMasterEnabled()) {
          const moduleHint = String(req.body?.module || "").toLowerCase();
          if (moduleHint === "auto-parts" || moduleHint === "autoparts") {
            const { suggestion, model: m, provider: p } = await suggestProductFromImage({
              image: { mimeType: imageMime, data: imageBuffer },
              language: String(req.body?.language || "en"),
              module: "auto-parts",
            });
            keywords = String(
              suggestion.searchQuery ||
                (Array.isArray(suggestion.keywords) ? suggestion.keywords.join(" ") : "") ||
                suggestion.title ||
                ("partName" in suggestion ? suggestion.partName : null) ||
                "",
            ).trim();
            description = String(suggestion.description || "").trim();
            confidence = (["high", "medium", "low"].includes(String(suggestion.confidence))
              ? suggestion.confidence
              : "low") as "high" | "medium" | "low";
            category =
              suggestion.category
              || ("partCategory" in suggestion ? suggestion.partCategory : null)
              || "auto-parts";
            model = m;
            provider = p;
            aiAvailable = true;
          } else {
            const { suggestion, model: m, provider: p } = await analyzeVisualSearchImage({
              image: { mimeType: imageMime, data: imageBuffer },
              language: String(req.body?.language || "en"),
            });
            keywords = String(
              suggestion.keywords ||
                suggestion.searchQueries?.[0] ||
                "",
            ).trim();
            description = String(suggestion.description || "").trim();
            confidence = (["high", "medium", "low"].includes(String(suggestion.confidence))
              ? suggestion.confidence
              : "low") as "high" | "medium" | "low";
            category = suggestion.category || null;
            model = m;
            provider = p;
            aiAvailable = true;
          }

          if (req.userId) {
            await recordAiUsage({
              userId: req.userId,
              capability: "visual_search",
              model: model || "unknown",
              provider: provider || "gemini",
              inputChars: imageBuffer.length,
              outputChars: keywords.length + description.length,
              feature: "smart_scan_photo",
              success: true,
            });
          }
        } else {
          aiAvailable = false;
        }
      } catch (err) {
        req.log?.error({ err }, "Smart Scan photo AI error");
        aiAvailable = false;
      }
    }

    if (!keywords && !aiAvailable) {
      // Graceful degradation: allow client-supplied search hints only when AI unavailable
      keywords = String(req.body?.keywords || "").trim().slice(0, 120);
      description = description || "AI analysis unavailable; searching with provided keywords when present.";
      confidence = keywords ? "low" : "low";
    }

    if (!keywords && !aiAvailable && !isGeminiConfigured()) {
      res.status(503).json({
        error: "Visual Smart Scan is not configured",
        verified: false,
        matchType: "ai_unverified",
        code: "AI_NOT_CONFIGURED",
      });
      return;
    }

    const fuzzy = keywords ? await searchModuleAware(keywords, country) : {
      autopartsHits: [],
      marketHits: [],
      listings: [],
    };

    let catalog: (typeof autopartsCatalogProductsTable.$inferSelect)[] = [];
    if (keywords) {
      const pat = `%${escapeIlike(keywords)}%`;
      catalog = await db
        .select()
        .from(autopartsCatalogProductsTable)
        .where(
          or(
            ilike(autopartsCatalogProductsTable.canonicalName, pat),
            ilike(autopartsCatalogProductsTable.brand, pat),
          ),
        )
        .limit(10);
    }

    const result = {
      verified: false,
      matchType: "ai_unverified",
      ai: {
        keywords,
        description,
        confidence,
        category,
        available: aiAvailable,
        provider,
        model,
      },
      wasabiKey,
      catalog,
      listings: fuzzy.listings,
      modules: {
        autoparts: fuzzy.autopartsHits,
        market: fuzzy.marketHits,
      },
      note: "AI visual matches are non-verified. Confirm with barcode/OEM before purchase or listing. Never treat suggestions as product authenticity.",
    };

    const eventId = await recordEvent({
      userId: req.userId,
      mode: "photo",
      rawPayload: wasabiKey || (req.file ? `upload:${req.file.mimetype}` : null),
      result,
      matchType: "ai_unverified",
      country,
    });

    res.json({ ...result, eventId });
  },
);

/* ─── Manual ─────────────────────────────────────────────────────────────── */

router.post("/smart-scan/manual", optionalAuth, requireSmartScanAccess, async (req, res): Promise<void> => {
  if (!rateLimitOrReject(req, res)) return;

  const body = req.body || {};
  const q = String(body.q || body.query || body.title || "").trim().slice(0, 120);
  const oem = normalizeIdentifier(String(body.oem || ""));
  const brand = String(body.brand || "").trim().slice(0, 80);
  const country = requireMarketplaceCountry(req, res);
  if (country === null && !(req.user?.isSuperAdmin || req.user?.isAdmin)) return;

  if (!q && !oem && !brand) {
    res.status(400).json({ error: "Provide q, oem, or brand" });
    return;
  }

  const listingConds = [
    eq(autopartsListingsTable.status, "published"),
    eq(autopartsStoresTable.status, "approved"),
  ];
  if (country) listingConds.push(sql`lower(${autopartsListingsTable.country}) = lower(${country})`);
  if (q) {
    const pat = `%${escapeIlike(q)}%`;
    listingConds.push(
      or(
        ilike(autopartsListingsTable.title, pat),
        ilike(autopartsListingsTable.description, pat),
      )!,
    );
  }
  if (oem) listingConds.push(eq(autopartsListingsTable.oem, oem));
  if (brand) listingConds.push(ilike(autopartsListingsTable.brand, `%${escapeIlike(brand)}%`));

  const listingRows = await db
    .select({ listing: autopartsListingsTable })
    .from(autopartsListingsTable)
    .innerJoin(autopartsStoresTable, eq(autopartsListingsTable.storeId, autopartsStoresTable.id))
    .where(and(...listingConds))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(40);
  const listings = listingRows.map((r) => r.listing);

  const catalogConds = [];
  if (q) {
    const pat = `%${escapeIlike(q)}%`;
    catalogConds.push(
      or(
        ilike(autopartsCatalogProductsTable.canonicalName, pat),
        ilike(autopartsCatalogProductsTable.description, pat),
      )!,
    );
  }
  if (brand) catalogConds.push(ilike(autopartsCatalogProductsTable.brand, `%${escapeIlike(brand)}%`));

  const catalog = catalogConds.length
    ? await db
        .select()
        .from(autopartsCatalogProductsTable)
        .where(and(...catalogConds))
        .limit(40)
    : [];

  const marketQuery = [q, brand, oem].filter(Boolean).join(" ").trim();
  const marketHits = marketQuery ? await searchMarketByText(marketQuery, country) : [];

  const result = {
    verified: false,
    matchType: listings.length || catalog.length || marketHits.length ? "fuzzy" : "none",
    query: { q, oem, brand, country },
    catalog,
    listings,
    modules: {
      autoparts: listings.map((listing) => ({
        id: listing.id,
        module: "autoparts" as const,
        title: listing.title,
        brand: listing.brand,
        oem: listing.oem,
        price: listing.priceMinor / 100,
        currency: listing.currency,
        country: listing.country,
        canonicalRoute: `/autoparts/product/${listing.id}`,
        listing,
      })),
      market: marketHits,
    },
  };

  const eventId = await recordEvent({
    userId: req.userId,
    mode: "manual",
    rawPayload: JSON.stringify({ q, oem, brand }),
    result,
    matchType: result.matchType,
    country,
  });

  res.json({ ...result, eventId });
});

/* ─── History ────────────────────────────────────────────────────────────── */

router.get("/smart-scan/history", requireSmartScanAuth, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(smartScanEventsTable)
    .where(eq(smartScanEventsTable.userId, req.userId!))
    .orderBy(desc(smartScanEventsTable.createdAt))
    .limit(50);
  res.json({ events: rows });
});

/* ─── QR generate (merchant, published listing) ──────────────────────────── */

router.post("/smart-scan/qr/generate", requireSmartScanAuth, async (req, res): Promise<void> => {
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

  // Store QR
  const payload = buildFlexaStoreQr(store.id);
  res.json({
    payload,
    scheme: "flexa:store:",
    storeId: store.id,
    note: "Clients must resolve via POST /smart-scan/qr — never open arbitrary URLs from QR content.",
  });
});

export default router;
