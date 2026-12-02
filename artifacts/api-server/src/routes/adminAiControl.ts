/**
 * Super Admin AI Control Center + Search Intelligence.
 * Uses recorded usage / search analytics only — never mock statistics.
 * Never exposes API key values.
 */
import { Router } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireSuperAdmin, requireAdmin } from "../middlewares/auth";
import { getProviderStatus, publicAiStatus, isFlexaAiMasterEnabled } from "../lib/flexaAi";
import { getAiUsageSummary } from "../lib/flexaAiUsage";
import {
  geminiPublicStatus,
  pingGemini,
  getConfiguredGeminiModel,
  setAiEnabledOverride,
} from "../lib/geminiProvider";
import { logger } from "../lib/logger";

const router = Router();

/** Runtime flags stored in DB (non-destructive). Env remains source of truth for keys. */
async function getAiRuntimeFlags(): Promise<{ aiEnabled: boolean | null; notes: string | null }> {
  try {
    const rows = await db.execute(sql`
      SELECT ai_enabled, notes FROM ai_runtime_settings WHERE id = 1 LIMIT 1
    `);
    const row = (rows as unknown as { rows?: any[] }).rows?.[0]
      ?? (rows as unknown as any[])[0];
    if (!row) return { aiEnabled: null, notes: null };
    const aiEnabled = row.ai_enabled == null ? null : Boolean(row.ai_enabled);
    setAiEnabledOverride(aiEnabled);
    return { aiEnabled, notes: row.notes ?? null };
  } catch {
    return { aiEnabled: null, notes: null };
  }
}

router.get("/admin/ai/control", requireSuperAdmin, async (_req, res): Promise<void> => {
  const status = getProviderStatus();
  const gemini = geminiPublicStatus();
  const usage = await getAiUsageSummary({ days: 30 });
  const flags = await getAiRuntimeFlags();

  res.json({
    providerStatus: {
      masterEnabled: status.masterEnabled,
      preferredProvider: status.preferredProvider,
      primaryProvider: status.primaryProvider,
      activeModel: status.defaultModel,
      geminiModel: getConfiguredGeminiModel(),
      geminiConfigured: status.gemini,
      geminiKeyPresent: gemini.keyPresent,
      // Never return key material — only presence boolean
      anthropicConfigured: status.anthropic,
      groqConfigured: status.groq,
      openaiConfigured: status.openai,
      capabilities: status.capabilities,
    },
    runtimeFlags: {
      envAiEnabled: isFlexaAiMasterEnabled(),
      dbAiEnabledOverride: flags.aiEnabled,
      notes: flags.notes,
    },
    rateLimits: {
      perUserDaily: {
        support: Number(process.env.FLEXA_AI_DAILY_SUPPORT_LIMIT ?? 60),
        descriptions: Number(process.env.FLEXA_AI_DAILY_DESCRIPTIONS_LIMIT ?? 40),
        visual_search: Number(process.env.FLEXA_AI_DAILY_VISUAL_SEARCH_LIMIT ?? 40),
        chatbot: Number(process.env.FLEXA_AI_DAILY_CHATBOT_LIMIT ?? 80),
        product_assist: Number(process.env.FLEXA_AI_DAILY_PRODUCT_ASSIST_LIMIT ?? 40),
      },
      globalDailyRequests: Number(process.env.AI_GLOBAL_DAILY_REQUEST_LIMIT ?? 5000),
      dailySpendLimitUsd: Number(process.env.AI_DAILY_SPEND_LIMIT_USD ?? 5),
    },
    usage,
    publicStatus: publicAiStatus(),
  });
});

router.post("/admin/ai/ping", requireSuperAdmin, async (_req, res): Promise<void> => {
  const result = await pingGemini();
  res.json({
    ...result,
    keyPresent: geminiPublicStatus().keyPresent,
  });
});

/**
 * Soft enable/disable override stored in DB.
 * Does not modify DigitalOcean env / billing. Does not reveal keys.
 */
router.patch("/admin/ai/control", requireSuperAdmin, async (req, res): Promise<void> => {
  const enabled = req.body?.aiEnabled;
  const notes = typeof req.body?.notes === "string" ? req.body.notes.slice(0, 500) : null;
  if (typeof enabled !== "boolean" && enabled !== null && enabled !== undefined) {
    res.status(400).json({ error: "aiEnabled must be boolean or null (clear override)" });
    return;
  }
  try {
    const next = enabled === undefined ? null : (enabled as boolean | null);
    await db.execute(sql`
      INSERT INTO ai_runtime_settings (id, ai_enabled, notes, updated_at, updated_by)
      VALUES (1, ${next}, ${notes}, NOW(), ${req.userId!})
      ON CONFLICT (id) DO UPDATE SET
        ai_enabled = EXCLUDED.ai_enabled,
        notes = COALESCE(EXCLUDED.notes, ai_runtime_settings.notes),
        updated_at = NOW(),
        updated_by = EXCLUDED.updated_by
    `);
    setAiEnabledOverride(next);
    res.json({ ok: true, aiEnabled: next, notes });
  } catch (err: any) {
    logger.warn({ err: err?.message }, "ai_runtime_settings update failed");
    res.status(500).json({ error: "Could not update AI runtime settings" });
  }
});

router.get("/admin/ai/usage", requireAdmin, async (req, res): Promise<void> => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  const usage = await getAiUsageSummary({ days });
  res.json(usage);
});

router.get("/admin/ai/search-intelligence", requireSuperAdmin, async (req, res): Promise<void> => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  try {
    const mostProducts = await db.execute(sql`
      SELECT query, COUNT(*)::int AS searches, SUM(result_count)::int AS total_results
      FROM search_analytics
      WHERE created_at >= NOW() - (${days} || ' days')::interval
        AND module IN ('market', 'all', 'auto-parts')
        AND source IN ('global_search', 'text', 'visual_search', 'search')
      GROUP BY query
      ORDER BY searches DESC
      LIMIT 25
    `);
    const mostServices = await db.execute(sql`
      SELECT query, COUNT(*)::int AS searches
      FROM search_analytics
      WHERE created_at >= NOW() - (${days} || ' days')::interval
        AND module ILIKE '%service%'
      GROUP BY query
      ORDER BY searches DESC
      LIMIT 25
    `);
    const mostAutoParts = await db.execute(sql`
      SELECT query, COUNT(*)::int AS searches
      FROM search_analytics
      WHERE created_at >= NOW() - (${days} || ' days')::interval
        AND module ILIKE '%auto%'
      GROUP BY query
      ORDER BY searches DESC
      LIMIT 25
    `);
    const zeroResults = await db.execute(sql`
      SELECT query, country, COUNT(*)::int AS searches
      FROM search_analytics
      WHERE created_at >= NOW() - (${days} || ' days')::interval
        AND result_count = 0
      GROUP BY query, country
      ORDER BY searches DESC
      LIMIT 40
    `);
    const byCountry = await db.execute(sql`
      SELECT COALESCE(country, 'unknown') AS country, COUNT(*)::int AS searches
      FROM search_analytics
      WHERE created_at >= NOW() - (${days} || ' days')::interval
      GROUP BY COALESCE(country, 'unknown')
      ORDER BY searches DESC
      LIMIT 40
    `);
    const trending = await db.execute(sql`
      SELECT query, COUNT(*)::int AS searches
      FROM search_analytics
      WHERE created_at >= NOW() - INTERVAL '7 days'
      GROUP BY query
      ORDER BY searches DESC
      LIMIT 25
    `);

    const pick = (r: unknown) =>
      (r as { rows?: any[] }).rows ?? (r as any[]) ?? [];

    res.json({
      windowDays: days,
      mostSearchedProducts: pick(mostProducts),
      mostSearchedServices: pick(mostServices),
      mostSearchedAutoParts: pick(mostAutoParts),
      searchesWithoutResults: pick(zeroResults),
      searchDemandByCountry: pick(byCountry),
      trendingSearches: pick(trending),
      mock: false,
    });
  } catch (err: any) {
    logger.warn({ err: err?.message }, "search intelligence failed");
    res.json({
      windowDays: days,
      mostSearchedProducts: [],
      mostSearchedServices: [],
      mostSearchedAutoParts: [],
      searchesWithoutResults: [],
      searchDemandByCountry: [],
      trendingSearches: [],
      mock: false,
      note: "search_analytics unavailable until migration applies",
    });
  }
});

export default router;
