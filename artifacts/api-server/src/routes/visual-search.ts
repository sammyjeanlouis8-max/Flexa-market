import { Router, type Request, type Response } from "express";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireAuth } from "../middlewares/auth";
import { getAnthropicClient, FLEXA_AI_HAIKU } from "../lib/flexaAi";
import { validateImageBuffer, AI_SCAN_MAX_BYTES } from "../lib/imageValidation";
import {
  buildAiScanCacheKey,
  getAiScanCache,
  setAiScanCache,
  hashImageBuffer,
  incrementAiScanCost,
  type AiScanMode,
} from "../lib/aiScanCache";
import { createHash } from "node:crypto";
import { logger } from "../lib/logger";

const router = Router();

const AI_CALL_TIMEOUT_MS = 20_000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AI_SCAN_MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Only JPEG, PNG, GIF and WebP images are allowed"));
    }
    cb(null, true);
  },
});

/** 20 visual scans per hour per authenticated user. */
const visualSearchLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `ai-scan:${req.userId ?? req.ip ?? "anon"}`,
  message: { error: "Too many AI image scans. Please try again later." },
});

const LANGUAGES: Record<string, string> = {
  en: "English",
  fr: "French",
  ht: "Haitian Creole",
  es: "Spanish",
};

const BARCODE_QR_RE = /^[A-Za-z0-9][A-Za-z0-9\-_.\/:+ ]{0,127}$/;

const FORBIDDEN_INVENTION =
  "NEVER invent condition, authenticity, year, vehicle compatibility, technical specs, certifications, or prices. Only use facts visible in the image (or the provided code). If unsure, omit the field or lower confidence.";

function resolveLanguage(raw: unknown): { locale: string; language: string } {
  const locale = typeof raw === "string" ? raw.trim().toLowerCase() : "en";
  if (Object.prototype.hasOwnProperty.call(LANGUAGES, locale)) {
    return { locale, language: LANGUAGES[locale]! };
  }
  return { locale: "en", language: "English" };
}

function resolveMode(raw: unknown): AiScanMode {
  return raw === "product_suggest" ? "product_suggest" : "search";
}

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function parseAiJson(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Could not parse AI response");
    return JSON.parse(match[0]) as Record<string, unknown>;
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          const err = Object.assign(new Error("AI request timed out"), { code: "AI_TIMEOUT" });
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function logAiScanEvent(params: {
  userId?: number;
  contentHash: string;
  mode: string;
  language: string;
  confidence?: string;
  success: boolean;
  latencyMs: number;
  approxTokens: number;
}): Promise<void> {
  try {
    await db.execute(sql`
      INSERT INTO ai_scan_events
        (user_id, content_hash, mode, language, confidence, success, latency_ms, approx_tokens)
      VALUES
        (${params.userId ?? null}, ${params.contentHash}, ${params.mode}, ${params.language},
         ${params.confidence ?? null}, ${params.success}, ${params.latencyMs}, ${params.approxTokens})
    `);
  } catch (err) {
    // Table may not exist yet in some envs — never fail the request for telemetry.
    logger.warn({ err: (err as Error)?.message }, "ai_scan_events insert skipped");
  }
}

function searchPrompt(language: string): string {
  return `You are a product identification assistant for a buy & sell marketplace (like eBay/Facebook Marketplace).

Look at this image and identify what product or item it shows.

${FORBIDDEN_INVENTION}

Respond ONLY with a valid JSON object in this exact format (no markdown, no explanation):
{
  "keywords": "short search phrase (2-5 words, in the same language as the item label if visible, otherwise English)",
  "description": "one factual sentence in ${language}, based only on visible evidence",
  "confidence": "high" | "medium" | "low",
  "category": "one of: electronics, clothing, furniture, vehicles, sports, books, toys, jewelry, tools, food, other"
}

Focus on the main product. If it's a person holding something, describe the thing. If you cannot identify any product, return confidence: "low" and keywords: "".`;
}

function productSuggestPrompt(language: string): string {
  return `You are a listing assistant for a buy & sell marketplace. Suggest listing fields from the image only.

${FORBIDDEN_INVENTION}
Do NOT return condition, authenticity, year, vehicleFitment, specs, or price fields.

Respond ONLY with a valid JSON object (no markdown):
{
  "keywords": "short search / title phrase (2-8 words)",
  "title": "optional short listing title in ${language}, or empty string",
  "description": "1-3 factual sentences in ${language} from visible evidence only",
  "category": "one of: electronics, clothing, furniture, vehicles, sports, books, toys, jewelry, tools, food, other",
  "brand": "visible brand name or empty string",
  "model": "visible model name/number or empty string",
  "confidence": "high" | "medium" | "low"
}

If uncertain, leave brand/model empty and use confidence "low" or "medium".`;
}

function sanitizeSearchResult(parsed: Record<string, unknown>) {
  const confidence = ["high", "medium", "low"].includes(String(parsed.confidence))
    ? String(parsed.confidence)
    : "low";
  const low = confidence === "low";
  return {
    keywords: low ? "" : clean(parsed.keywords, 160),
    description: low ? "" : clean(parsed.description, 1000),
    confidence,
    category: clean(parsed.category, 40) || "other",
  };
}

function sanitizeProductSuggest(parsed: Record<string, unknown>) {
  const confidence = ["high", "medium", "low"].includes(String(parsed.confidence))
    ? String(parsed.confidence)
    : "low";
  const low = confidence === "low";
  const out: Record<string, unknown> = {
    keywords: low ? "" : clean(parsed.keywords, 160),
    description: low ? "" : clean(parsed.description, 2000),
    category: clean(parsed.category, 40) || "other",
    confidence,
  };
  const title = clean(parsed.title, 120);
  if (title && !low) out.title = title;
  const brand = clean(parsed.brand, 80);
  if (brand && !low) out.brand = brand;
  const model = clean(parsed.model, 80);
  if (model && !low) out.model = model;
  return out;
}

function validateCodeString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!BARCODE_QR_RE.test(trimmed)) return null;
  return trimmed;
}

/**
 * POST /listings/visual-search
 *
 * Accepts multipart image (or barcode/qr text) and returns search / product_suggest fields.
 * Anthropic credentials stay server-side only.
 */
router.post(
  "/listings/visual-search",
  requireAuth,
  visualSearchLimiter,
  upload.single("image"),
  async (req: Request, res: Response) => {
    const started = Date.now();
    const { locale, language } = resolveLanguage(req.body?.language ?? req.query?.language);
    const mode = resolveMode(req.body?.mode ?? req.query?.mode);
    const userId = req.userId;

    // Optional barcode / QR passthrough — skip vision entirely
    const barcode = validateCodeString(req.body?.barcode);
    const qr = validateCodeString(req.body?.qr);
    const codeValue = barcode ?? qr;
    if (codeValue) {
      const codeMode = barcode ? "barcode" : "qr";
      const contentHash = createHash("sha256").update(`${codeMode}:${codeValue}`).digest("hex");
      const keywords = codeValue.slice(0, 160);
      const payload = {
        keywords,
        description: "",
        confidence: "high" as const,
        category: "other",
        source: codeMode,
      };
      const latencyMs = Date.now() - started;
      void logAiScanEvent({
        userId,
        contentHash,
        mode: codeMode,
        language: locale,
        confidence: "high",
        success: true,
        latencyMs,
        approxTokens: 0,
      });
      res.json(payload);
      return;
    }

    if (!req.file) {
      res.status(400).json({
        error: "No image provided. Send the image in a multipart field named 'image', or pass barcode/qr text.",
      });
      return;
    }

    const validation = validateImageBuffer(req.file.buffer);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const contentHash = hashImageBuffer(req.file.buffer);
    const cacheKey = buildAiScanCacheKey(req.file.buffer, locale, mode);
    const cached = getAiScanCache(cacheKey);
    if (cached) {
      const latencyMs = Date.now() - started;
      void logAiScanEvent({
        userId,
        contentHash,
        mode,
        language: locale,
        confidence: typeof cached.confidence === "string" ? cached.confidence : undefined,
        success: true,
        latencyMs,
        approxTokens: 0,
      });
      res.json({ ...cached, cached: true });
      return;
    }

    const client = getAnthropicClient();
    if (!client) {
      res.status(503).json({ error: "Visual search is not configured" });
      return;
    }

    const base64Image = req.file.buffer.toString("base64");
    const prompt = mode === "product_suggest" ? productSuggestPrompt(language) : searchPrompt(language);

    try {
      const response = await withTimeout(
        client.messages.create({
          model: FLEXA_AI_HAIKU,
          max_tokens: mode === "product_suggest" ? 400 : 256,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: validation.mime,
                    data: base64Image,
                  },
                },
                { type: "text", text: prompt },
              ],
            },
          ],
        }),
        AI_CALL_TIMEOUT_MS,
      );

      const text = response.content[0]?.type === "text" ? response.content[0].text.trim() : "";
      const parsed = parseAiJson(text);
      const payload =
        mode === "product_suggest" ? sanitizeProductSuggest(parsed) : sanitizeSearchResult(parsed);

      const usage = (response as { usage?: { input_tokens?: number; output_tokens?: number } }).usage;
      const approxTokens = (usage?.input_tokens ?? 0) + (usage?.output_tokens ?? 0) || Math.ceil(text.length / 4) + 800;
      incrementAiScanCost(approxTokens);

      setAiScanCache(cacheKey, payload);

      const latencyMs = Date.now() - started;
      void logAiScanEvent({
        userId,
        contentHash,
        mode,
        language: locale,
        confidence: typeof payload.confidence === "string" ? payload.confidence : undefined,
        success: true,
        latencyMs,
        approxTokens,
      });

      res.json(payload);
    } catch (err) {
      const latencyMs = Date.now() - started;
      const code = (err as { code?: string })?.code;
      const message = (err as Error)?.message ?? "";
      void logAiScanEvent({
        userId,
        contentHash,
        mode,
        language: locale,
        success: false,
        latencyMs,
        approxTokens: 0,
      });

      if (code === "AI_TIMEOUT" || /timed out|timeout/i.test(message)) {
        req.log?.error({ err }, "Visual search AI timeout");
        res.status(504).json({ error: "Image analysis timed out. Please try again." });
        return;
      }

      // Upstream overload / unavailable
      const status = (err as { status?: number })?.status;
      if (status === 503 || status === 529 || /overloaded|unavailable/i.test(message)) {
        req.log?.error({ err }, "Visual search AI unavailable");
        res.status(503).json({ error: "Visual search temporarily unavailable. Please try again." });
        return;
      }

      req.log?.error({ err }, "Visual search AI error");
      res.status(500).json({ error: "Failed to analyze image. Please try again." });
    }
  },
);

export default router;
