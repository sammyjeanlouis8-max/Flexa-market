/**
 * Shared Flexa AI client — Gemini (preferred when configured) + Anthropic / OpenAI / Groq.
 *
 * Credentials are server-side only. Never import this module from the browser.
 * Never fall back to a paid provider automatically when Gemini is unavailable
 * for billing reasons — Anthropic/Groq/OpenAI remain optional existing keys only.
 */
import Anthropic from "@anthropic-ai/sdk";
import { logger } from "./logger";
import {
  completeWithGemini,
  getConfiguredGeminiModel,
  isAiMasterEnabled,
  isGeminiConfigured,
  resolvePreferredProvider,
  shouldPreferGemini,
  geminiPublicStatus,
} from "./geminiProvider";

export const FLEXA_AI_HAIKU = "claude-haiku-4-5";
export const FLEXA_AI_OPUS = "claude-opus-4-5";
export const FLEXA_AI_GROQ_MODEL = "llama-3.1-8b-instant";
export const FLEXA_AI_GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

export type FlexaAiCapability =
  | "support"
  | "descriptions"
  | "translation"
  | "boost"
  | "analytics"
  | "admin"
  | "visual_search"
  | "image_recognition"
  | "chatbot"
  | "product_assist"
  | "autoparts"
  | "services_assist";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type CompleteOptions = {
  system: string;
  messages: ChatTurn[];
  maxTokens?: number;
  temperature?: number;
  /** Prefer Haiku. Opus only when FLEXA_AI_ALLOW_OPUS=1 and allowOpus is true. */
  allowOpus?: boolean;
  timeoutMs?: number;
};

let anthropicSingleton: Anthropic | null | undefined;

function readAnthropicCreds(): { apiKey: string; baseURL?: string } | null {
  const apiKey =
    process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY?.trim() ||
    process.env.ANTHROPIC_API_KEY?.trim() ||
    "";
  if (!apiKey) return null;
  const baseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL?.trim() || undefined;
  return { apiKey, baseURL };
}

/** Lazy shared Anthropic client (same keys as FlexaBot / translation / guardian). */
export function getAnthropicClient(): Anthropic | null {
  if (anthropicSingleton !== undefined) return anthropicSingleton;
  const creds = readAnthropicCreds();
  if (!creds) {
    anthropicSingleton = null;
    return null;
  }
  anthropicSingleton = new Anthropic({
    ...(creds.baseURL ? { baseURL: creds.baseURL } : {}),
    apiKey: creds.apiKey,
    timeout: 25_000,
  });
  return anthropicSingleton;
}

export function isAnthropicConfigured(): boolean {
  return getAnthropicClient() !== null;
}

export function isGroqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function isOpenAiConfigured(): boolean {
  return Boolean(
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY?.trim() &&
      process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?.trim(),
  );
}

/** Master switch — honors AI_ENABLED and legacy FLEXA_AI_ENABLED. */
export function isFlexaAiMasterEnabled(): boolean {
  return isAiMasterEnabled();
}

export function isOpusAllowed(): boolean {
  const raw = (process.env.FLEXA_AI_ALLOW_OPUS ?? "0").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "on";
}

const DEFAULT_CAPABILITIES: FlexaAiCapability[] = [
  "support",
  "descriptions",
  "translation",
  "boost",
  "analytics",
  "admin",
  "visual_search",
  "image_recognition",
  "chatbot",
  "product_assist",
  "autoparts",
  "services_assist",
];

export function getEnabledCapabilities(): FlexaAiCapability[] {
  const raw = process.env.FLEXA_AI_CAPABILITIES?.trim();
  if (!raw) return DEFAULT_CAPABILITIES;
  const allowed = new Set(DEFAULT_CAPABILITIES);
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is FlexaAiCapability => allowed.has(s as FlexaAiCapability));
}

export function isCapabilityEnabled(cap: FlexaAiCapability): boolean {
  return isFlexaAiMasterEnabled() && getEnabledCapabilities().includes(cap);
}

function resolvePrimaryProvider(): "gemini" | "anthropic" | "groq" | "openai" | null {
  const pref = resolvePreferredProvider();
  if (pref === "gemini" && isGeminiConfigured()) return "gemini";
  if (pref === "anthropic" && isAnthropicConfigured()) return "anthropic";
  if (pref === "groq" && isGroqConfigured()) return "groq";
  if (pref === "openai" && isOpenAiConfigured()) return "openai";
  // auto
  if (shouldPreferGemini()) return "gemini";
  if (isAnthropicConfigured()) return "anthropic";
  if (isGroqConfigured()) return "groq";
  if (isOpenAiConfigured()) return "openai";
  return null;
}

export function getProviderStatus() {
  const primary = resolvePrimaryProvider();
  return {
    masterEnabled: isFlexaAiMasterEnabled(),
    gemini: isGeminiConfigured(),
    anthropic: isAnthropicConfigured(),
    groq: isGroqConfigured(),
    openai: isOpenAiConfigured(),
    opusAllowed: isOpusAllowed(),
    preferredProvider: resolvePreferredProvider(),
    defaultModel: primary === "gemini" ? getConfiguredGeminiModel() : FLEXA_AI_HAIKU,
    geminiModel: getConfiguredGeminiModel(),
    capabilities: getEnabledCapabilities(),
    primaryProvider: primary,
    geminiStatus: geminiPublicStatus(),
  };
}

function extractText(response: Anthropic.Message): string {
  return response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

async function completeWithAnthropic(opts: CompleteOptions): Promise<{ text: string; model: string; provider: "anthropic" }> {
  const client = getAnthropicClient();
  if (!client) throw Object.assign(new Error("Anthropic not configured"), { code: "AI_NOT_CONFIGURED" });

  const useOpus = Boolean(opts.allowOpus) && isOpusAllowed();
  const model = useOpus ? FLEXA_AI_OPUS : FLEXA_AI_HAIKU;

  const response = await client.messages.create(
    {
      model,
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0.4,
      system: opts.system,
      messages: opts.messages.map((m) => ({ role: m.role, content: m.content })),
    },
    opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : undefined,
  );

  return { text: extractText(response), model, provider: "anthropic" };
}

async function completeWithGroq(opts: CompleteOptions): Promise<{ text: string; model: string; provider: "groq" }> {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) throw Object.assign(new Error("Groq not configured"), { code: "AI_NOT_CONFIGURED" });

  const res = await fetch(FLEXA_AI_GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: FLEXA_AI_GROQ_MODEL,
      messages: [{ role: "system", content: opts.system }, ...opts.messages],
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0.4,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw Object.assign(new Error(err?.error?.message ?? `Groq ${res.status}`), { status: res.status });
  }

  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return {
    text: (json.choices?.[0]?.message?.content ?? "").trim(),
    model: FLEXA_AI_GROQ_MODEL,
    provider: "groq",
  };
}

async function completeWithOpenAi(opts: CompleteOptions): Promise<{ text: string; model: string; provider: "openai" }> {
  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY?.trim();
  const baseURL = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL?.trim();
  if (!apiKey || !baseURL) {
    throw Object.assign(new Error("OpenAI not configured"), { code: "AI_NOT_CONFIGURED" });
  }
  const model = process.env.FLEXA_AI_OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const res = await fetch(`${baseURL.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: opts.system }, ...opts.messages],
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0.4,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw Object.assign(new Error(err?.error?.message ?? `OpenAI ${res.status}`), { status: res.status });
  }
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return {
    text: (json.choices?.[0]?.message?.content ?? "").trim(),
    model,
    provider: "openai",
  };
}

/**
 * Complete a chat using Gemini (preferred) → Anthropic → Groq → OpenAI.
 * Does not invent credentials; fails with AI_NOT_CONFIGURED when none exist.
 * Does not activate paid billing. Existing Anthropic/Groq/OpenAI keys remain optional backups.
 */
export async function completeChat(opts: CompleteOptions): Promise<{
  text: string;
  model: string;
  provider: "gemini" | "anthropic" | "groq" | "openai";
}> {
  const errors: string[] = [];
  const pref = resolvePreferredProvider();
  const tryGemini = shouldPreferGemini() || pref === "gemini";

  if (tryGemini && isGeminiConfigured()) {
    try {
      const result = await completeWithGemini({
        system: opts.system,
        prompt: opts.messages.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n"),
        maxTokens: opts.maxTokens,
        temperature: opts.temperature,
        timeoutMs: opts.timeoutMs,
        // Prefer structured JSON when the system prompt asks for JSON-only replies.
        json: /json/i.test(opts.system) || opts.messages.some((m) => /\{[\s\S]*translatedText/i.test(m.content)),
      });
      return { text: result.text, model: result.model, provider: "gemini" };
    } catch (err) {
      const msg = (err as Error)?.message ?? "gemini failed";
      errors.push(msg);
      logger.warn({ err: msg }, "Flexa AI Gemini call failed");
      // If AI_PROVIDER is explicitly gemini, do NOT silently fall through to paid providers.
      if (pref === "gemini") {
        throw Object.assign(new Error(`Gemini unavailable: ${msg}`), {
          code: (err as any)?.code ?? "AI_ERROR",
          // Avoid 502/503/504 — App Platform HTML-wraps those statuses.
          status: 500,
        });
      }
    }
  }

  if (pref !== "gemini" && isAnthropicConfigured()) {
    try {
      return await completeWithAnthropic(opts);
    } catch (err) {
      const msg = (err as Error)?.message ?? "anthropic failed";
      errors.push(msg);
      logger.warn({ err: msg }, "Flexa AI Anthropic call failed");
    }
  }
  if (pref !== "gemini" && isGroqConfigured()) {
    try {
      return await completeWithGroq(opts);
    } catch (err) {
      const msg = (err as Error)?.message ?? "groq failed";
      errors.push(msg);
      logger.warn({ err: msg }, "Flexa AI Groq call failed");
    }
  }
  if (pref !== "gemini" && isOpenAiConfigured()) {
    try {
      return await completeWithOpenAi(opts);
    } catch (err) {
      const msg = (err as Error)?.message ?? "openai failed";
      errors.push(msg);
      logger.warn({ err: msg }, "Flexa AI OpenAI call failed");
    }
  }
  throw Object.assign(
    new Error(errors[0] ? `No AI provider succeeded: ${errors[0]}` : "No AI provider configured"),
    { code: "AI_NOT_CONFIGURED" },
  );
}

export async function completeText(system: string, user: string, options?: Omit<CompleteOptions, "system" | "messages">) {
  return completeChat({
    system,
    messages: [{ role: "user", content: user }],
    ...options,
  });
}

/** Safe public status — never includes keys. */
export function publicAiStatus() {
  const status = getProviderStatus();
  return {
    available: Boolean(status.primaryProvider) && status.masterEnabled,
    provider: status.primaryProvider,
    model: status.defaultModel,
    geminiModel: status.geminiModel,
    geminiConfigured: status.gemini,
    preferredProvider: status.preferredProvider,
    capabilities: status.capabilities,
    opusAllowed: status.opusAllowed,
  };
}
