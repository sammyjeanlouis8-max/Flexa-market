/**
 * Structured product / auto-part / service suggestion schemas validated from Gemini output.
 * Never invent authenticity, condition year, or vehicle compatibility.
 */
import { z } from "zod";
import { completeGeminiJson, shouldPreferGemini, isGeminiConfigured } from "./geminiProvider";
import { completeChat } from "./flexaAi";
import { sanitizeSellerTextForAi } from "./aiImageSecurity";

export const ProductSuggestionSchema = z.object({
  title: z.string().max(200).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  category: z.string().max(120).optional().nullable(),
  subcategory: z.string().max(120).optional().nullable(),
  brand: z.string().max(120).optional().nullable(),
  model: z.string().max(120).optional().nullable(),
  color: z.string().max(80).optional().nullable(),
  characteristics: z.array(z.string().max(120)).max(12).optional().nullable(),
  keywords: z.array(z.string().max(80)).max(16).optional().nullable(),
  partNumbers: z.array(z.string().max(80)).max(8).optional().nullable(),
  barcodeOrQr: z.string().max(200).optional().nullable(),
  confidence: z.enum(["high", "medium", "low"]).optional().nullable(),
  searchQuery: z.string().max(200).optional().nullable(),
  notes: z.array(z.string().max(200)).max(6).optional().nullable(),
});

export type ProductSuggestion = z.infer<typeof ProductSuggestionSchema>;

export const AutoPartSuggestionSchema = ProductSuggestionSchema.extend({
  partName: z.string().max(200).optional().nullable(),
  partCategory: z.string().max(120).optional().nullable(),
  manufacturer: z.string().max(120).optional().nullable(),
  oemNumber: z.string().max(80).optional().nullable(),
  aftermarketNumber: z.string().max(80).optional().nullable(),
  /** Always false unless a verified catalog confirms — model must not invent fitment. */
  compatibilityInferredFromImageOnly: z.literal(false).optional().nullable(),
});

export type AutoPartSuggestion = z.infer<typeof AutoPartSuggestionSchema>;

export const VisualSearchSchema = z.object({
  keywords: z.string().max(200).optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  confidence: z.enum(["high", "medium", "low"]).optional().nullable(),
  category: z.string().max(80).optional().nullable(),
  brand: z.string().max(120).optional().nullable(),
  color: z.string().max(80).optional().nullable(),
  searchQueries: z.array(z.string().max(120)).max(8).optional().nullable(),
  barcodeOrQr: z.string().max(200).optional().nullable(),
  partNumbers: z.array(z.string().max(80)).max(8).optional().nullable(),
  matchHints: z.array(z.string().max(120)).max(10).optional().nullable(),
});

export type VisualSearchSuggestion = z.infer<typeof VisualSearchSchema>;

function langLabel(lang: string): string {
  const l = (lang || "en").toLowerCase().slice(0, 5);
  if (l.startsWith("fr")) return "French";
  if (l.startsWith("ht") || l.startsWith("cr")) return "Haitian Creole";
  if (l.startsWith("es")) return "Spanish";
  return "English";
}

const PRODUCT_SYSTEM = `You are a marketplace product identification assistant for FLEXA MARKET.
Analyze the image and optional seller notes. Suggest listing fields only from what is VISIBLE or explicitly provided.
Rules:
- Never invent authenticity, condition grade, manufacturing year, certifications, or vehicle compatibility.
- Never invent prices or stock.
- If unsure, use null / empty arrays and lower confidence.
- Do not overwrite facts the seller already provided — treat seller notes as authoritative when present.
- Return JSON matching the schema keys only.
- Write title/description/keywords in the requested language.`;

const VISUAL_SYSTEM = `You identify products for FLEXA MARKET visual search.
Return JSON with searchable keywords derived only from visible characteristics.
If a barcode or QR code is readable, include its decoded text in barcodeOrQr.
Never invent marketplace products — only describe what you see.
Do not claim visual similarity matching; provide searchQueries for text/DB search.`;

const AUTOPART_SYSTEM = `You assist Flexa Auto Parts sellers/buyers with optional image/barcode/part-number ID.
Suggest partName, category, manufacturer, OEM/aftermarket numbers ONLY when clearly visible or provided.
NEVER infer vehicle compatibility solely from an image. Set compatibilityInferredFromImageOnly to false always.
If recognition fails, return low confidence and empty fields so the user can enter manually.`;

export async function suggestProductFromImage(input: {
  image: { mimeType: string; data: Buffer };
  language?: string;
  module?: "market" | "auto-parts" | "wholesale" | "services" | "digital-services";
  sellerNotes?: string;
  existingTitle?: string;
  existingDescription?: string;
}): Promise<{ suggestion: ProductSuggestion | AutoPartSuggestion; model: string; provider: string; cached: boolean }> {
  const language = langLabel(input.language || "en");
  const module = input.module || "market";
  const notes = sanitizeSellerTextForAi(input.sellerNotes, 800);
  const existingTitle = sanitizeSellerTextForAi(input.existingTitle, 200);
  const existingDescription = sanitizeSellerTextForAi(input.existingDescription, 1200);

  const schemaHint = module === "auto-parts"
    ? `{
  "title": string|null,
  "description": string|null,
  "partName": string|null,
  "partCategory": string|null,
  "category": string|null,
  "subcategory": string|null,
  "brand": string|null,
  "manufacturer": string|null,
  "model": string|null,
  "color": string|null,
  "oemNumber": string|null,
  "aftermarketNumber": string|null,
  "partNumbers": string[],
  "characteristics": string[],
  "keywords": string[],
  "barcodeOrQr": string|null,
  "confidence": "high"|"medium"|"low",
  "searchQuery": string|null,
  "notes": string[],
  "compatibilityInferredFromImageOnly": false
}`
    : `{
  "title": string|null,
  "description": string|null,
  "category": string|null,
  "subcategory": string|null,
  "brand": string|null,
  "model": string|null,
  "color": string|null,
  "characteristics": string[],
  "keywords": string[],
  "partNumbers": string[],
  "barcodeOrQr": string|null,
  "confidence": "high"|"medium"|"low",
  "searchQuery": string|null,
  "notes": string[]
}`;

  const prompt = [
    `Language for text fields: ${language}`,
    `Module: ${module}`,
    existingTitle ? `Existing seller title (do not overwrite unless empty; you may refine as suggestion only): ${existingTitle}` : "",
    existingDescription ? `Existing seller description (suggestion only): ${existingDescription}` : "",
    notes ? `Seller notes: ${notes}` : "",
    `Return JSON: ${schemaHint}`,
  ].filter(Boolean).join("\n");

  const system = module === "auto-parts" ? AUTOPART_SYSTEM : PRODUCT_SYSTEM;

  if (shouldPreferGemini() && isGeminiConfigured()) {
    const { data, raw } = await completeGeminiJson<unknown>({
      system,
      prompt,
      images: [{ mimeType: input.image.mimeType, data: input.image.data }],
      maxTokens: 900,
      temperature: 0.2,
    });
    const schema = module === "auto-parts" ? AutoPartSuggestionSchema : ProductSuggestionSchema;
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      throw Object.assign(new Error("AI suggestion failed validation"), { code: "AI_INVALID_OUTPUT", status: 502 });
    }
    return { suggestion: parsed.data, model: raw.model, provider: raw.provider, cached: raw.cached };
  }

  // Text-only fallback when Gemini unavailable — never invent image facts.
  const textResult = await completeChat({
    system,
    messages: [{
      role: "user",
      content: `${prompt}\n\nNo image available to this provider. Based only on seller notes/title, suggest fields or return low confidence empty values. JSON only: ${schemaHint}`,
    }],
    maxTokens: 700,
    temperature: 0.2,
  });
  let rawJson: unknown = {};
  try {
    const start = textResult.text.indexOf("{");
    const end = textResult.text.lastIndexOf("}");
    rawJson = JSON.parse(start >= 0 && end > start ? textResult.text.slice(start, end + 1) : textResult.text);
  } catch {
    rawJson = { confidence: "low", notes: ["Image analysis unavailable; enter details manually."] };
  }
  const schema = module === "auto-parts" ? AutoPartSuggestionSchema : ProductSuggestionSchema;
  const parsed = schema.safeParse(rawJson);
  return {
    suggestion: parsed.success ? parsed.data : { confidence: "low", notes: ["Could not parse suggestions"] },
    model: textResult.model,
    provider: textResult.provider,
    cached: false,
  };
}

export async function analyzeVisualSearchImage(input: {
  image: { mimeType: string; data: Buffer };
  language?: string;
}): Promise<{ suggestion: VisualSearchSuggestion; model: string; provider: string; cached: boolean }> {
  const language = langLabel(input.language || "en");
  const prompt = `Language: ${language}
Identify the main product. Return JSON:
{
  "keywords": "2-8 word search phrase",
  "description": "one sentence",
  "confidence": "high"|"medium"|"low",
  "category": "electronics|clothing|furniture|vehicles|auto-parts|sports|books|toys|jewelry|tools|food|beauty|other",
  "brand": string|null,
  "color": string|null,
  "searchQueries": string[],
  "barcodeOrQr": string|null,
  "partNumbers": string[],
  "matchHints": string[]
}`;

  if (shouldPreferGemini() && isGeminiConfigured()) {
    const { data, raw } = await completeGeminiJson<unknown>({
      system: VISUAL_SYSTEM,
      prompt,
      images: [{ mimeType: input.image.mimeType, data: input.image.data }],
      maxTokens: 500,
      temperature: 0.2,
    });
    const parsed = VisualSearchSchema.safeParse(data);
    if (!parsed.success) {
      throw Object.assign(new Error("Visual search AI output invalid"), { code: "AI_INVALID_OUTPUT", status: 502 });
    }
    return { suggestion: parsed.data, model: raw.model, provider: raw.provider, cached: raw.cached };
  }

  throw Object.assign(new Error("Visual search requires Gemini"), { code: "AI_NOT_CONFIGURED", status: 503 });
}
