/**
 * Visual search — Gemini multimodal identification → real DB listings search.
 * Never invents marketplace products. Distinguishes exact vs similar keyword matches.
 * Does NOT claim embedding-based visual similarity unless an embedding index exists.
 */
import { Router, type Request, type Response } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, listingsTable, categoriesTable, usersTable } from "@workspace/db";
import { requireAuth, optionalAuth } from "../middlewares/auth";
import { validateAiImageUpload, compressImageForAi } from "../lib/aiImageSecurity";
import { analyzeVisualSearchImage } from "../lib/aiProductSuggest";
import { assertWithinDailyQuota, recordAiUsage } from "../lib/flexaAiUsage";
import { isCapabilityEnabled, isFlexaAiMasterEnabled, publicAiStatus } from "../lib/flexaAi";
import { isPubliclyDiscoverable } from "../lib/productEligibility";
import { resolveBuyerCountry } from "../lib/wholesaleCountry";
import { logger } from "../lib/logger";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Only image files are allowed"));
    }
    cb(null, true);
  },
});

const visualLimiter = rateLimit({
  windowMs: 60_000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many visual search requests. Please wait a minute." },
});

function escapeIlike(term: string): string {
  return term.replace(/[%_\\]/g, "\\$&");
}

async function searchListingsByQueries(opts: {
  queries: string[];
  country?: string | null;
  limit?: number;
}) {
  const queries = opts.queries.map((q) => q.trim()).filter((q) => q.length >= 2).slice(0, 6);
  if (!queries.length) return { exact: [] as any[], similar: [] as any[] };

  const termConditions = queries.flatMap((term) => {
    const pat = `%${escapeIlike(term)}%`;
    return [
      ilike(listingsTable.title, pat),
      ilike(listingsTable.description, pat),
    ];
  });

  const conditions = [
    eq(listingsTable.status, "available"),
    or(...termConditions)!,
  ];
  if (opts.country) {
    conditions.push(sql`lower(${listingsTable.country}) = lower(${opts.country})`);
  }

  const rows = await db
    .select({
      listing: listingsTable,
      categorySlug: categoriesTable.slug,
      categoryName: categoriesTable.name,
      sellerName: usersTable.name,
    })
    .from(listingsTable)
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .where(and(...conditions))
    .orderBy(desc(listingsTable.isBoosted), desc(listingsTable.createdAt))
    .limit(opts.limit ?? 40);

  const primary = queries[0].toLowerCase();
  const exact: any[] = [];
  const similar: any[] = [];

  for (const row of rows) {
    if (!isPubliclyDiscoverable(row.listing as any)) continue;
    const title = String(row.listing.title || "").toLowerCase();
    const desc = String(row.listing.description || "").toLowerCase();
    const isExact =
      title.includes(primary) ||
      queries.some((q) => title === q.toLowerCase() || title.includes(q.toLowerCase()));
    const item = {
      id: row.listing.id,
      module: "market",
      title: row.listing.title,
      description: row.listing.description,
      price: row.listing.price,
      currency: row.listing.currency,
      images: row.listing.images,
      country: row.listing.country,
      city: row.listing.city,
      category: row.categoryName,
      categorySlug: row.categorySlug,
      sellerId: row.listing.sellerId,
      sellerName: row.sellerName,
      matchType: isExact ? "exact" : "similar",
      canonicalRoute: `/listings/${row.listing.id}`,
      // Honest labeling: keyword/text match from AI-derived queries — not embedding similarity.
      similarityMethod: "ai_keywords_db_text",
    };
    if (isExact) exact.push(item);
    else if (desc.includes(primary) || queries.some((q) => desc.includes(q.toLowerCase()))) similar.push(item);
    else similar.push(item);
  }

  return { exact, similar };
}

async function recordSearchAnalytics(params: {
  userId?: number | null;
  query: string;
  module?: string;
  country?: string | null;
  resultCount: number;
  source: string;
}) {
  try {
    await db.execute(sql`
      INSERT INTO search_analytics
        (user_id, query, module, country, result_count, source)
      VALUES
        (${params.userId ?? null}, ${params.query.slice(0, 300)}, ${params.module ?? "market"},
         ${params.country ?? null}, ${params.resultCount}, ${params.source})
    `);
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "search_analytics insert skipped");
  }
}

/**
 * POST /listings/visual-search
 * multipart field: image
 * optional: language, country
 *
 * Response preserves backward-compatible keywords/description/confidence/category
 * and adds structured DB matches.
 */
router.post(
  "/listings/visual-search",
  optionalAuth,
  visualLimiter,
  upload.single("image"),
  async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(400).json({ error: "No image provided. Send the image in a multipart field named 'image'." });
      return;
    }

    if (!isFlexaAiMasterEnabled() || !isCapabilityEnabled("visual_search")) {
      res.status(503).json({ error: "Visual search is disabled", code: "AI_DISABLED" });
      return;
    }

    const validated = validateAiImageUpload({
      buffer: req.file.buffer,
      declaredMime: req.file.mimetype,
    });
    if (!validated.ok) {
      res.status(400).json({ error: validated.error, code: validated.code });
      return;
    }

    const userId = req.userId;
    if (userId) {
      try {
        await assertWithinDailyQuota({ userId, capability: "visual_search" });
      } catch (err: any) {
        res.status(429).json({ error: err?.message || "Rate limit exceeded", code: err?.code || "AI_QUOTA_EXCEEDED" });
        return;
      }
    }

    const compressed = compressImageForAi(validated.buffer, validated.mimeType);
    const language = String(req.body?.language || req.query?.lang || "en").slice(0, 8);
    const role = String(req.user?.role || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
    const isAdmin = Boolean(
      req.user?.isSuperAdmin
        || req.user?.isAdmin
        || role === "superadmin"
        || role === "admin"
        || role === "moderator",
    );
    const resolved = resolveBuyerCountry({
      queryCountry: (req.body?.country ?? req.query?.country ?? null) as string | null,
      profileCountry: req.user?.country ?? null,
      admin: isAdmin,
    });
    // Authenticated buyers are locked to trusted account country (query/body cannot spoof).
    // Guests must explicitly select a supported marketplace country.
    // Staff who can switch marketplace country may filter with query/body country.
    if (!isAdmin && !resolved.country) {
      res.status(400).json({
        error: resolved.error
          || (req.userId
            ? "Your account country is required for visual search. Update your profile country."
            : "Select a marketplace country before using visual search."),
        code: "COUNTRY_REQUIRED",
      });
      return;
    }
    const country = resolved.country;

    try {
      const { suggestion, model, provider, cached } = await analyzeVisualSearchImage({
        image: { mimeType: compressed.mimeType, data: compressed.buffer },
        language,
      });

      if (userId) {
        await recordAiUsage({
          userId,
          capability: "visual_search",
          model,
          provider,
          inputChars: validated.byteLength,
          outputChars: JSON.stringify(suggestion).length,
          feature: "visual_search",
          success: true,
        });
      }

      const queries = [
        suggestion.keywords,
        ("searchQuery" in suggestion ? suggestion.searchQuery : null),
        ...(suggestion.searchQueries || []),
        suggestion.brand,
        suggestion.barcodeOrQr,
        ...(suggestion.partNumbers || []),
      ]
        .map((q) => String(q || "").trim())
        .filter(Boolean);

      const uniqueQueries = Array.from(new Set(queries));
      const { exact, similar } = await searchListingsByQueries({
        queries: uniqueQueries,
        country,
        limit: 36,
      });

      const primaryKeywords = String(suggestion.keywords || uniqueQueries[0] || "").trim();
      await recordSearchAnalytics({
        userId,
        query: primaryKeywords || "[visual]",
        module: suggestion.category || "market",
        country,
        resultCount: exact.length + similar.length,
        source: "visual_search",
      });

      res.json({
        // backward compatible
        keywords: primaryKeywords,
        description: suggestion.description ?? "",
        confidence: suggestion.confidence ?? "medium",
        category: suggestion.category ?? "other",
        // extended
        brand: suggestion.brand ?? null,
        color: suggestion.color ?? null,
        barcodeOrQr: suggestion.barcodeOrQr ?? null,
        partNumbers: suggestion.partNumbers ?? [],
        searchQueries: uniqueQueries,
        matchMethod: "ai_keywords_db_text",
        visualEmbeddingSearch: false,
        note: "Matches are from AI-derived keywords searched against live listings — not embedding visual similarity.",
        exactMatches: exact,
        similarMatches: similar,
        results: [...exact, ...similar],
        provider,
        model,
        cached,
        ai: publicAiStatus(),
      });
    } catch (err: any) {
      if (userId) {
        await recordAiUsage({
          userId,
          capability: "visual_search",
          model: "unknown",
          provider: "gemini",
          inputChars: validated.byteLength,
          outputChars: 0,
          feature: "visual_search",
          success: false,
        }).catch(() => undefined);
      }
      logger.warn({ err: err?.message }, "Visual search AI error");
      const status = err?.status === 429 ? 429 : err?.code === "AI_NOT_CONFIGURED" ? 503 : 500;
      res.status(status).json({
        error: status === 503
          ? "Visual search is not configured"
          : "Failed to analyze image. Please try text search instead.",
        code: err?.code || "AI_ERROR",
      });
    }
  },
);

export default router;
