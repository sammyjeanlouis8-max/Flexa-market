/**
 * Per-user daily usage limits + durable AI usage ledger for Flexa AI / Gemini.
 * Never stores secrets. Supports token accounting and global/daily spend caps.
 */
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";
import type { FlexaAiCapability } from "./flexaAi";

type UsageKey = string;

const memoryCounts = new Map<UsageKey, { day: string; count: number }>();
const globalMemory = new Map<string, { day: string; count: number }>();

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function memoryKey(userId: number, capability: FlexaAiCapability): UsageKey {
  return `${userId}:${capability}`;
}

function dailyLimitFor(capability: FlexaAiCapability, isAdmin: boolean): number {
  if (isAdmin && capability === "admin") {
    return Number(process.env.FLEXA_AI_DAILY_ADMIN_LIMIT ?? 80) || 80;
  }
  const defaults: Record<FlexaAiCapability, number> = {
    support: Number(process.env.FLEXA_AI_DAILY_SUPPORT_LIMIT ?? 60) || 60,
    descriptions: Number(process.env.FLEXA_AI_DAILY_DESCRIPTIONS_LIMIT ?? 40) || 40,
    translation: Number(process.env.FLEXA_AI_DAILY_TRANSLATION_LIMIT ?? 80) || 80,
    boost: Number(process.env.FLEXA_AI_DAILY_BOOST_LIMIT ?? 30) || 30,
    analytics: Number(process.env.FLEXA_AI_DAILY_ANALYTICS_LIMIT ?? 30) || 30,
    admin: Number(process.env.FLEXA_AI_DAILY_ADMIN_LIMIT ?? 80) || 80,
    visual_search: Number(process.env.FLEXA_AI_DAILY_VISUAL_SEARCH_LIMIT ?? 40) || 40,
    image_recognition: Number(process.env.FLEXA_AI_DAILY_IMAGE_LIMIT ?? 40) || 40,
    chatbot: Number(process.env.FLEXA_AI_DAILY_CHATBOT_LIMIT ?? 80) || 80,
    product_assist: Number(process.env.FLEXA_AI_DAILY_PRODUCT_ASSIST_LIMIT ?? 40) || 40,
    autoparts: Number(process.env.FLEXA_AI_DAILY_AUTOPARTS_LIMIT ?? 40) || 40,
    services_assist: Number(process.env.FLEXA_AI_DAILY_SERVICES_ASSIST_LIMIT ?? 40) || 40,
  };
  return defaults[capability] ?? 40;
}

function globalDailyLimit(): number {
  return Number(process.env.AI_GLOBAL_DAILY_REQUEST_LIMIT ?? 5000) || 5000;
}

/** Rough USD estimate from tokens — configurable; free-tier default assumes $0. */
export function estimateCostUsd(inputTokens: number, outputTokens: number, provider: string): number {
  if ((process.env.AI_COST_ESTIMATE_ENABLED ?? "1") === "0") return 0;
  // Free-tier / conservative flash pricing estimate (configurable).
  const inPerM = Number(process.env.AI_COST_INPUT_PER_MILLION ?? (provider === "gemini" ? 0.1 : 0.25)) || 0;
  const outPerM = Number(process.env.AI_COST_OUTPUT_PER_MILLION ?? (provider === "gemini" ? 0.4 : 1.25)) || 0;
  return (inputTokens / 1_000_000) * inPerM + (outputTokens / 1_000_000) * outPerM;
}

function dailySpendLimitUsd(): number {
  return Number(process.env.AI_DAILY_SPEND_LIMIT_USD ?? 5) || 5;
}

async function countFromDb(userId: number, capability: FlexaAiCapability, day: string): Promise<number | null> {
  try {
    const rows = await db.execute(sql`
      SELECT COUNT(*)::int AS c
      FROM flexa_ai_usage
      WHERE user_id = ${userId}
        AND capability = ${capability}
        AND day = ${day}::date
    `);
    const row = (rows as unknown as { rows?: Array<{ c: number }> }).rows?.[0]
      ?? (rows as unknown as Array<{ c: number }>)[0];
    return Number(row?.c ?? 0);
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "flexa_ai_usage count skipped");
    return null;
  }
}

async function countGlobalFromDb(day: string): Promise<number | null> {
  try {
    const rows = await db.execute(sql`
      SELECT COUNT(*)::int AS c
      FROM flexa_ai_usage
      WHERE day = ${day}::date
    `);
    const row = (rows as unknown as { rows?: Array<{ c: number }> }).rows?.[0]
      ?? (rows as unknown as Array<{ c: number }>)[0];
    return Number(row?.c ?? 0);
  } catch {
    return null;
  }
}

async function sumSpendFromDb(day: string): Promise<number | null> {
  try {
    const rows = await db.execute(sql`
      SELECT COALESCE(SUM(estimated_cost_usd), 0)::float AS s
      FROM flexa_ai_usage
      WHERE day = ${day}::date
    `);
    const row = (rows as unknown as { rows?: Array<{ s: number }> }).rows?.[0]
      ?? (rows as unknown as Array<{ s: number }>)[0];
    return Number(row?.s ?? 0);
  } catch {
    return null;
  }
}

async function insertUsage(params: {
  userId: number;
  capability: FlexaAiCapability;
  day: string;
  model: string;
  provider: string;
  inputChars: number;
  outputChars: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  success?: boolean;
  feature?: string | null;
  estimatedCostUsd?: number;
}): Promise<void> {
  try {
    await db.execute(sql`
      INSERT INTO flexa_ai_usage
        (user_id, capability, day, model, provider, input_chars, output_chars,
         input_tokens, output_tokens, success, feature, estimated_cost_usd)
      VALUES
        (${params.userId}, ${params.capability}, ${params.day}::date,
         ${params.model}, ${params.provider}, ${params.inputChars}, ${params.outputChars},
         ${params.inputTokens ?? 0}, ${params.outputTokens ?? 0},
         ${params.success !== false}, ${params.feature ?? null},
         ${params.estimatedCostUsd ?? 0})
    `);
  } catch (err) {
    // Fallback for pre-migration schema without new columns
    try {
      await db.execute(sql`
        INSERT INTO flexa_ai_usage
          (user_id, capability, day, model, provider, input_chars, output_chars)
        VALUES
          (${params.userId}, ${params.capability}, ${params.day}::date,
           ${params.model}, ${params.provider}, ${params.inputChars}, ${params.outputChars})
      `);
    } catch (err2) {
      logger.warn({ err: (err2 as Error)?.message }, "flexa_ai_usage insert skipped");
    }
  }
}

export async function assertWithinDailyQuota(opts: {
  userId: number;
  capability: FlexaAiCapability;
  isAdmin?: boolean;
}): Promise<{ limit: number; used: number; remaining: number }> {
  const day = utcDay();
  const limit = dailyLimitFor(opts.capability, Boolean(opts.isAdmin));
  const key = memoryKey(opts.userId, opts.capability);

  const mem = memoryCounts.get(key);
  if (!mem || mem.day !== day) memoryCounts.set(key, { day, count: 0 });

  const dbCount = await countFromDb(opts.userId, opts.capability, day);
  const used = dbCount ?? memoryCounts.get(key)!.count;

  if (used >= limit) {
    throw Object.assign(
      new Error(`Daily Flexa AI limit reached for ${opts.capability} (${limit}/day). Try again tomorrow.`),
      { code: "AI_QUOTA_EXCEEDED", status: 429, limit, used },
    );
  }

  const gLimit = globalDailyLimit();
  const gMem = globalMemory.get("all");
  if (!gMem || gMem.day !== day) globalMemory.set("all", { day, count: 0 });
  const gDb = await countGlobalFromDb(day);
  const gUsed = gDb ?? globalMemory.get("all")!.count;
  if (gUsed >= gLimit) {
    throw Object.assign(
      new Error(`Global AI daily request limit reached (${gLimit}/day).`),
      { code: "AI_GLOBAL_LIMIT", status: 429, limit: gLimit, used: gUsed },
    );
  }

  const spend = await sumSpendFromDb(day);
  const spendLimit = dailySpendLimitUsd();
  if (spend != null && spend >= spendLimit) {
    throw Object.assign(
      new Error(`Daily AI spend estimate limit reached ($${spendLimit}).`),
      { code: "AI_SPEND_LIMIT", status: 429 },
    );
  }

  return { limit, used, remaining: Math.max(0, limit - used) };
}

export async function recordAiUsage(opts: {
  userId: number;
  capability: FlexaAiCapability;
  model: string;
  provider: string;
  inputChars: number;
  outputChars: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  success?: boolean;
  feature?: string | null;
}): Promise<void> {
  const day = utcDay();
  const key = memoryKey(opts.userId, opts.capability);
  const mem = memoryCounts.get(key);
  if (!mem || mem.day !== day) memoryCounts.set(key, { day, count: 1 });
  else mem.count += 1;

  const g = globalMemory.get("all");
  if (!g || g.day !== day) globalMemory.set("all", { day, count: 1 });
  else g.count += 1;

  const estimatedCostUsd = estimateCostUsd(
    Number(opts.inputTokens ?? 0),
    Number(opts.outputTokens ?? 0),
    opts.provider,
  );

  await insertUsage({ ...opts, day, estimatedCostUsd });
}

export async function getAiUsageSummary(opts?: { days?: number }) {
  const days = Math.min(90, Math.max(1, opts?.days ?? 30));
  try {
    const rows = await db.execute(sql`
      SELECT
        COUNT(*)::int AS total_requests,
        COUNT(*) FILTER (WHERE COALESCE(success, TRUE) = TRUE)::int AS successful_requests,
        COUNT(*) FILTER (WHERE COALESCE(success, TRUE) = FALSE)::int AS failed_requests,
        COUNT(*) FILTER (WHERE capability IN ('visual_search', 'image_recognition'))::int AS image_recognition_usage,
        COUNT(*) FILTER (WHERE capability IN ('descriptions', 'product_assist'))::int AS description_generation_usage,
        COUNT(*) FILTER (WHERE capability IN ('support', 'chatbot'))::int AS chatbot_usage,
        COALESCE(SUM(COALESCE(input_tokens, 0) + COALESCE(output_tokens, 0)), 0)::bigint AS token_consumption,
        COALESCE(SUM(COALESCE(estimated_cost_usd, 0)), 0)::float AS estimated_cost_usd,
        COUNT(*) FILTER (WHERE day = CURRENT_DATE)::int AS daily_usage,
        COUNT(*) FILTER (WHERE day >= date_trunc('month', CURRENT_DATE)::date)::int AS monthly_usage
      FROM flexa_ai_usage
      WHERE day >= (CURRENT_DATE - ${days}::int)
    `);
    const row = (rows as unknown as { rows?: Array<Record<string, unknown>> }).rows?.[0]
      ?? (rows as unknown as Array<Record<string, unknown>>)[0]
      ?? {};
    return {
      windowDays: days,
      totalRequests: Number(row.total_requests ?? 0),
      successfulRequests: Number(row.successful_requests ?? 0),
      failedRequests: Number(row.failed_requests ?? 0),
      imageRecognitionUsage: Number(row.image_recognition_usage ?? 0),
      descriptionGenerationUsage: Number(row.description_generation_usage ?? 0),
      chatbotUsage: Number(row.chatbot_usage ?? 0),
      tokenConsumption: Number(row.token_consumption ?? 0),
      estimatedCostUsd: Number(row.estimated_cost_usd ?? 0),
      dailyUsage: Number(row.daily_usage ?? 0),
      monthlyUsage: Number(row.monthly_usage ?? 0),
    };
  } catch (err) {
    logger.warn({ err: (err as Error)?.message }, "getAiUsageSummary failed");
    return {
      windowDays: days,
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      imageRecognitionUsage: 0,
      descriptionGenerationUsage: 0,
      chatbotUsage: 0,
      tokenConsumption: 0,
      estimatedCostUsd: 0,
      dailyUsage: 0,
      monthlyUsage: 0,
      note: "Usage table unavailable",
    };
  }
}
