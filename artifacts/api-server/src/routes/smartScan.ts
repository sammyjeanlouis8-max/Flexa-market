/**
 * Flexa Smart Scan — barcode, QR, photo, manual lookup for Auto Parts.
 * Secure QR: only flexa:product: / flexa:store: / flexa:signed: — never auto-open external URLs.
 * AI photo matches are always marked non-verified.
 */
import { Router, type Request, type Response } from "express";
import multer from "multer";
import Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  db,
  autopartsCatalogProductsTable,
  autopartsListingsTable,
  autopartsStoresTable,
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
  lookupExternalProviders,
  lookupInternal,
  normalizeBarcode,
  parseFlexaQrPayload,
} from "../lib/smartScanProviders";
import { resolveBuyerCountry } from "../lib/wholesaleCountry";

const router = Router();

/** Authenticated account country wins; body/query cannot spoof non-admin buyers. */
function resolveScanCountry(req: Request): string | null {
  const resolved = resolveBuyerCountry({
    queryCountry: (req.body?.country ?? req.query?.country ?? null) as string | null,
    profileCountry: req.user?.country ?? null,
    admin: Boolean(req.user?.isSuperAdmin || req.user?.isAdmin),
  });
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

const baseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL;
const apiKey = process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
const visionClient = baseURL && apiKey ? new Anthropic({ baseURL, apiKey }) : null;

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
    if (canAccessAutoparts(req.user)) {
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
  ];
  if (country) {
    conds.push(sql`lower(${autopartsListingsTable.country}) = lower(${country})`);
  }
  return db
    .select()
    .from(autopartsListingsTable)
    .where(and(...conds))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(20);
}

async function searchListingsByText(q: string, country?: string | null) {
  const needle = q.trim().slice(0, 120);
  if (!needle) return [];
  const conds = [
    eq(autopartsListingsTable.status, "published"),
    or(
      ilike(autopartsListingsTable.title, `%${needle}%`),
      ilike(autopartsListingsTable.brand, `%${needle}%`),
      ilike(autopartsListingsTable.oem, `%${needle}%`),
      ilike(autopartsListingsTable.description, `%${needle}%`),
    )!,
  ];
  if (country) {
    conds.push(sql`lower(${autopartsListingsTable.country}) = lower(${country})`);
  }
  return db
    .select()
    .from(autopartsListingsTable)
    .where(and(...conds))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(20);
}

/* ─── Barcode ────────────────────────────────────────────────────────────── */

router.post("/smart-scan/barcode", optionalAuth, requireSmartScanAccess, async (req, res): Promise<void> => {
  if (!rateLimitOrReject(req, res)) return;

  const code = normalizeBarcode(String(req.body?.code || req.body?.barcode || ""));
  if (!code) {
    res.status(400).json({ error: "code is required" });
    return;
  }

  const country = resolveScanCountry(req);
  const internal = await lookupInternal(code);
  if (internal) {
    const listings = await findPublishedListingsForCatalog(internal.catalogProductId, country);
    const result = {
      verified: internal.product.verificationStatus === "verified",
      matchType: "exact",
      source: "internal",
      catalogProduct: internal.product,
      identifier: { type: internal.identifierType, value: internal.value },
      listings,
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

  const result = {
    verified: false,
    matchType: "none",
    source: null,
    catalogProduct: null,
    listings: [],
    providersEnabled: listEnabledBarcodeProviders(),
    message: "No match found. You can enter the part manually.",
  };
  const eventId = await recordEvent({
    userId: req.userId,
    mode: "barcode",
    rawPayload: code,
    result,
    matchType: "none",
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
  const country = resolveScanCountry(req);

  if (parsed.kind === "product" && parsed.id) {
    // Prefer listing id, fall back to catalog product id
    const [listing] = await db
      .select()
      .from(autopartsListingsTable)
      .where(eq(autopartsListingsTable.id, parsed.id))
      .limit(1);

    if (listing && listing.status === "published") {
      const [store] = await db
        .select()
        .from(autopartsStoresTable)
        .where(eq(autopartsStoresTable.id, listing.storeId))
        .limit(1);
      const result = {
        allowed: true,
        matchType: "qr_product",
        listing,
        store: store
          ? {
              id: store.id,
              name: store.name,
              slug: store.slug,
              city: store.city,
              country: store.country,
              status: store.status,
            }
          : null,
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
    if (!store || store.status !== "approved") {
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
    // Signed tokens reserved for future HMAC verification — do not open external URLs.
    const result = {
      allowed: true,
      matchType: "signed",
      tokenPresent: !!parsed.token,
      verified: false,
      note: "Signed QR verification is server-side only; external URLs are never opened.",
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

/* ─── Photo (AI visual — always non-verified) ────────────────────────────── */

router.post(
  "/smart-scan/photo",
  requireSmartScanAuth,
  upload.single("image"),
  async (req, res): Promise<void> => {
    if (!rateLimitOrReject(req, res)) return;

    const country = resolveScanCountry(req);
    const wasabiKey = String(req.body?.wasabiKey || req.body?.imageKey || "").trim();

    if (!req.file && !wasabiKey) {
      res.status(400).json({
        error: "Provide multipart field 'image' or a wasabiKey for an already-uploaded photo",
      });
      return;
    }

    let keywords = "";
    let description = "";
    let confidence: "high" | "medium" | "low" = "low";
    let aiAvailable = !!visionClient;

    if (req.file && visionClient) {
      try {
        const base64Image = req.file.buffer.toString("base64");
        const response = await visionClient.messages.create({
          model: "claude-haiku-4-5",
          max_tokens: 256,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: req.file.mimetype as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
                    data: base64Image,
                  },
                },
                {
                  type: "text",
                  text: `You identify auto parts for Flexa Auto Parts marketplace.
Respond ONLY with valid JSON (no markdown):
{"keywords":"2-6 word search phrase","description":"one sentence","confidence":"high"|"medium"|"low","oem_guess":""}
If unsure, use low confidence. Never invent OEM numbers you cannot read from the image.`,
                },
              ],
            },
          ],
        });
        const text = response.content[0].type === "text" ? response.content[0].text.trim() : "";
        let parsed: { keywords?: string; description?: string; confidence?: string; oem_guess?: string };
        try {
          parsed = JSON.parse(text);
        } catch {
          const match = text.match(/\{[\s\S]*\}/);
          parsed = match ? JSON.parse(match[0]) : {};
        }
        keywords = String(parsed.keywords || "").trim();
        description = String(parsed.description || "").trim();
        confidence = (["high", "medium", "low"].includes(String(parsed.confidence))
          ? parsed.confidence
          : "low") as "high" | "medium" | "low";
      } catch (err) {
        req.log?.error({ err }, "Smart Scan photo AI error");
        aiAvailable = false;
      }
    } else if (wasabiKey && !req.file) {
      // Wasabi key path: client already uploaded; without fetching the object we only record the key.
      keywords = String(req.body?.keywords || "").trim().slice(0, 120);
      description = "Photo provided via storage key; AI analysis pending client keywords.";
      confidence = keywords ? "medium" : "low";
    } else if (!visionClient) {
      res.status(503).json({
        error: "Visual Smart Scan is not configured",
        verified: false,
        matchType: "ai_unverified",
      });
      return;
    }

    const listings = keywords ? await searchListingsByText(keywords, country) : [];
    let catalog: (typeof autopartsCatalogProductsTable.$inferSelect)[] = [];
    if (keywords) {
      catalog = await db
        .select()
        .from(autopartsCatalogProductsTable)
        .where(
          or(
            ilike(autopartsCatalogProductsTable.canonicalName, `%${keywords}%`),
            ilike(autopartsCatalogProductsTable.brand, `%${keywords}%`),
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
        available: aiAvailable,
      },
      wasabiKey: wasabiKey || null,
      catalog,
      listings,
      note: "AI visual matches are non-verified. Confirm with barcode/OEM before purchase or listing.",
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
  const country = String(body.country || req.user?.country || "").trim() || null;

  if (!q && !oem && !brand) {
    res.status(400).json({ error: "Provide q, oem, or brand" });
    return;
  }

  const listingConds = [eq(autopartsListingsTable.status, "published")];
  if (country) listingConds.push(sql`lower(${autopartsListingsTable.country}) = lower(${country})`);
  if (q) {
    listingConds.push(
      or(
        ilike(autopartsListingsTable.title, `%${q}%`),
        ilike(autopartsListingsTable.description, `%${q}%`),
      )!,
    );
  }
  if (oem) listingConds.push(eq(autopartsListingsTable.oem, oem));
  if (brand) listingConds.push(ilike(autopartsListingsTable.brand, `%${brand}%`));

  const listings = await db
    .select()
    .from(autopartsListingsTable)
    .where(and(...listingConds))
    .orderBy(desc(autopartsListingsTable.updatedAt))
    .limit(40);

  const catalogConds = [];
  if (q) {
    catalogConds.push(
      or(
        ilike(autopartsCatalogProductsTable.canonicalName, `%${q}%`),
        ilike(autopartsCatalogProductsTable.description, `%${q}%`),
      )!,
    );
  }
  if (brand) catalogConds.push(ilike(autopartsCatalogProductsTable.brand, `%${brand}%`));

  const catalog = catalogConds.length
    ? await db
        .select()
        .from(autopartsCatalogProductsTable)
        .where(and(...catalogConds))
        .limit(40)
    : [];

  const result = {
    verified: false,
    matchType: listings.length || catalog.length ? "fuzzy" : "none",
    query: { q, oem, brand, country },
    catalog,
    listings,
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
