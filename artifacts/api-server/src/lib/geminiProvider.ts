/**
 * Centralized Gemini provider using the official Google Gen AI SDK (@google/genai).
 *
 * Credentials are server-side only (GEMINI_API_KEY). Never import from the browser,
 * never log the key, and never return credentials in API responses.
 *
 * Env:
 *   GEMINI_API_KEY  — required for Gemini
 *   GEMINI_MODEL    — default gemini-3.5-flash-lite (gemini-2.5-flash retired for new keys)
 *   AI_PROVIDER     — gemini | anthropic | auto (default auto)
 *   AI_ENABLED      — master switch (also accepts FLEXA_AI_ENABLED)
 */
import { GoogleGenAI } from "@google/genai";
import { createHash } from "crypto";
import { logger } from "./logger";

export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

/** Models Google returns 404 for on new API keys — remap to the current default. */
const DEPRECATED_GEMINI_MODELS = new Set([
  "gemini-2.5-flash",
  "models/gemini-2.5-flash",
  "gemini-2.0-flash-exp",
  "models/gemini-2.0-flash-exp",
]);

export type AiProviderName = "gemini" | "anthropic" | "groq" | "openai";

export type GeminiImagePart = {
  mimeType: string;
  /** Raw bytes or already-base64 string */
  data: Buffer | string;
};

export type GeminiCompleteOptions = {
  system?: string;
  prompt: string;
  images?: GeminiImagePart[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** When true, ask model for JSON and parse it. */
  json?: boolean;
};

export type GeminiCompleteResult = {
  text: string;
  model: string;
  provider: "gemini";
  inputTokens: number | null;
  outputTokens: number | null;
  cached: boolean;
};

const responseCache = new Map<string, { expires: number; value: GeminiCompleteResult }>();
const CACHE_TTL_MS = Number(process.env.GEMINI_CACHE_TTL_MS ?? 10 * 60 * 1000) || 600_000;
const CACHE_MAX = Number(process.env.GEMINI_CACHE_MAX ?? 200) || 200;

let clientSingleton: GoogleGenAI | null | undefined;

/** In-memory Super Admin override (null = follow env). Never stores secrets. */
let aiEnabledOverride: boolean | null = null;

export function setAiEnabledOverride(value: boolean | null): void {
  aiEnabledOverride = value;
}

export function getAiEnabledOverride(): boolean | null {
  return aiEnabledOverride;
}

export function isAiMasterEnabled(): boolean {
  if (aiEnabledOverride === false) return false;
  if (aiEnabledOverride === true) return true;
  const raw = (process.env.AI_ENABLED ?? process.env.FLEXA_AI_ENABLED ?? "1").trim().toLowerCase();
  return raw !== "0" && raw !== "false" && raw !== "off";
}

export function getGeminiApiKeyPresent(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getConfiguredGeminiModel(): string {
  const raw = process.env.GEMINI_MODEL?.trim() || GEMINI_DEFAULT_MODEL;
  const normalized = raw.replace(/^models\//, "");
  if (DEPRECATED_GEMINI_MODELS.has(raw) || DEPRECATED_GEMINI_MODELS.has(normalized)) {
    logger.warn(
      { configured: raw, using: GEMINI_DEFAULT_MODEL },
      "GEMINI_MODEL is deprecated for new Google AI keys; remapping",
    );
    return GEMINI_DEFAULT_MODEL;
  }
  return normalized || GEMINI_DEFAULT_MODEL;
}

/** Preferred provider from env. "auto" picks Gemini when key exists. */
export function resolvePreferredProvider(): AiProviderName | "auto" {
  const raw = (process.env.AI_PROVIDER ?? "auto").trim().toLowerCase();
  if (raw === "gemini" || raw === "anthropic" || raw === "groq" || raw === "openai" || raw === "auto") {
    return raw;
  }
  return "auto";
}

export function shouldPreferGemini(): boolean {
  if (!isAiMasterEnabled()) return false;
  if (!getGeminiApiKeyPresent()) return false;
  const pref = resolvePreferredProvider();
  return pref === "gemini" || pref === "auto";
}

export function getGeminiClient(): GoogleGenAI | null {
  if (clientSingleton !== undefined) return clientSingleton;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    clientSingleton = null;
    return null;
  }
  clientSingleton = new GoogleGenAI({ apiKey });
  return clientSingleton;
}

export function isGeminiConfigured(): boolean {
  return getGeminiClient() !== null;
}

/** Public status — never includes secrets. */
export function geminiPublicStatus() {
  return {
    enabled: isAiMasterEnabled(),
    configured: isGeminiConfigured(),
    keyPresent: getGeminiApiKeyPresent(),
    model: getConfiguredGeminiModel(),
    preferredProvider: resolvePreferredProvider(),
    activeProvider: shouldPreferGemini()
      ? "gemini"
      : null,
  };
}

function toBase64(data: Buffer | string): string {
  if (typeof data === "string") {
    // If it already looks like base64 (no binary), keep it; otherwise treat as utf8.
    if (/^[A-Za-z0-9+/=\s]+$/.test(data) && data.replace(/\s/g, "").length % 4 === 0) {
      return data.replace(/\s/g, "");
    }
    return Buffer.from(data).toString("base64");
  }
  return data.toString("base64");
}

function cacheKey(opts: GeminiCompleteOptions): string {
  const imgFingerprints = (opts.images ?? []).map((img) => {
    const b64 = toBase64(img.data);
    return createHash("sha256").update(`${img.mimeType}:${b64.slice(0, 64)}:${b64.length}`).digest("hex");
  });
  return createHash("sha256")
    .update(
      JSON.stringify({
        model: opts.model || getConfiguredGeminiModel(),
        system: opts.system || "",
        prompt: opts.prompt,
        json: Boolean(opts.json),
        maxTokens: opts.maxTokens ?? 1024,
        temperature: opts.temperature ?? 0.3,
        images: imgFingerprints,
      }),
    )
    .digest("hex");
}

function rememberCache(key: string, value: GeminiCompleteResult): void {
  if (responseCache.size >= CACHE_MAX) {
    const first = responseCache.keys().next().value;
    if (first) responseCache.delete(first);
  }
  responseCache.set(key, { expires: Date.now() + CACHE_TTL_MS, value: { ...value, cached: true } });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function extractUsage(response: any): { inputTokens: number | null; outputTokens: number | null } {
  const usage = response?.usageMetadata ?? response?.usage ?? null;
  if (!usage) return { inputTokens: null, outputTokens: null };
  return {
    inputTokens: Number(usage.promptTokenCount ?? usage.inputTokens ?? usage.prompt_tokens ?? NaN) || null,
    outputTokens: Number(usage.candidatesTokenCount ?? usage.outputTokens ?? usage.completion_tokens ?? NaN) || null,
  };
}

function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    const aStart = trimmed.indexOf("[");
    const aEnd = trimmed.lastIndexOf("]");
    if (aStart >= 0 && aEnd > aStart) {
      return JSON.parse(trimmed.slice(aStart, aEnd + 1));
    }
    throw new Error("Could not parse AI JSON response");
  }
}

/**
 * Complete a Gemini request with timeout, limited retries on 429/5xx,
 * duplicate-request caching, and structured JSON support.
 */
export async function completeWithGemini(opts: GeminiCompleteOptions): Promise<GeminiCompleteResult> {
  if (!isAiMasterEnabled()) {
    throw Object.assign(new Error("AI is disabled"), { code: "AI_DISABLED", status: 500 });
  }
  const client = getGeminiClient();
  if (!client) {
    throw Object.assign(new Error("Gemini not configured"), { code: "AI_NOT_CONFIGURED", status: 500 });
  }

  const model = opts.model || getConfiguredGeminiModel();
  const key = cacheKey(opts);
  const hit = responseCache.get(key);
  if (hit && hit.expires > Date.now()) {
    return { ...hit.value, cached: true };
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  for (const img of opts.images ?? []) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: toBase64(img.data),
      },
    });
  }
  const promptText = opts.json
    ? `${opts.prompt}\n\nRespond with valid JSON only. No markdown fences.`
    : opts.prompt;
  parts.push({ text: promptText });

  const timeoutMs = opts.timeoutMs ?? (Number(process.env.GEMINI_TIMEOUT_MS ?? 25_000) || 25_000);
  const maxAttempts = Math.min(3, Math.max(1, Number(process.env.GEMINI_MAX_RETRIES ?? 2) || 2));

  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const generate = client.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: opts.system || undefined,
          maxOutputTokens: opts.maxTokens ?? 1024,
          temperature: opts.temperature ?? 0.3,
          responseMimeType: opts.json ? "application/json" : undefined,
        },
      });

      const response = await Promise.race([
        generate,
        new Promise<never>((_, reject) => {
          // Avoid 504 — App Platform HTML-wraps gateway-class statuses.
          setTimeout(() => reject(Object.assign(new Error("Gemini request timed out"), { code: "AI_TIMEOUT", status: 500 })), timeoutMs);
        }),
      ]);

      const raw = response as any;
      let text = String(raw?.text ?? "").trim();
      if (!text) {
        const parts = raw?.candidates?.[0]?.content?.parts;
        if (Array.isArray(parts)) {
          text = parts.map((p: any) => String(p?.text ?? "")).join("").trim();
        }
      }
      if (!text) {
        const block = raw?.promptFeedback?.blockReason || raw?.candidates?.[0]?.finishReason;
        throw Object.assign(
          new Error(block ? `Empty Gemini response (${block})` : "Empty Gemini response"),
          { code: "AI_EMPTY", status: 500 },
        );
      }

      const usage = extractUsage(response);
      const result: GeminiCompleteResult = {
        text,
        model,
        provider: "gemini",
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cached: false,
      };
      rememberCache(key, result);
      return result;
    } catch (err: any) {
      lastErr = err;
      const status = Number(err?.status ?? err?.statusCode ?? (err?.code === 429 ? 429 : 0)) || 0;
      const message = String(err?.message ?? err ?? "Gemini error");
      const retryable = status === 429 || status >= 500 || /429|rate|quota|unavailable|timeout/i.test(message);
      logger.warn(
        { attempt, status: status || undefined, err: message.slice(0, 200), model },
        "Gemini request failed",
      );
      if (!retryable || attempt >= maxAttempts) break;
      const backoff = Math.min(8000, 400 * 2 ** (attempt - 1));
      await sleep(backoff);
    }
  }

  const err = lastErr as any;
  const status = Number(err?.status ?? err?.statusCode ?? (/429/.test(String(err?.message)) ? 429 : 503)) || 503;
  throw Object.assign(new Error(String(err?.message ?? "Gemini unavailable").slice(0, 300)), {
    code: status === 429 ? "AI_RATE_LIMITED" : err?.code || "AI_ERROR",
    status,
  });
}

export async function completeGeminiJson<T = unknown>(
  opts: Omit<GeminiCompleteOptions, "json">,
): Promise<{ data: T; raw: GeminiCompleteResult }> {
  const raw = await completeWithGemini({ ...opts, json: true });
  const data = parseJsonLoose(raw.text) as T;
  return { data, raw };
}

/** Lightweight connectivity check — does not expose the key. */
export async function pingGemini(): Promise<{
  ok: boolean;
  model: string;
  latencyMs: number;
  error?: string;
}> {
  const model = getConfiguredGeminiModel();
  if (!isGeminiConfigured()) {
    return { ok: false, model, latencyMs: 0, error: "GEMINI_API_KEY not configured" };
  }
  const started = Date.now();
  try {
    await completeWithGemini({
      prompt: 'Reply with exactly: {"ok":true}',
      json: true,
      maxTokens: 16,
      temperature: 0,
      timeoutMs: 12_000,
    });
    return { ok: true, model, latencyMs: Date.now() - started };
  } catch (err: any) {
    return {
      ok: false,
      model,
      latencyMs: Date.now() - started,
      error: String(err?.message ?? "ping failed").slice(0, 200),
    };
  }
}
