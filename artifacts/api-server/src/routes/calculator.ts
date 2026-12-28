import { Router } from "express";
import { requireAuth } from "../middlewares/auth";
import rateLimit from "express-rate-limit";
import { completeChat, getProviderStatus } from "../lib/flexaAi";
import { calcAiUnavailableHint, tryLocalCalcAnswer } from "../lib/calcAiLocal";

const router = Router();

const calcLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: "Too many calculator requests. Please wait a moment." },
  standardHeaders: true,
  legacyHeaders: false,
});

const SYSTEM_PROMPT = `You are CalcAI, the smart calculator assistant built into FLEXA MARKET — a peer-to-peer marketplace for Haiti and the Caribbean.

YOUR SPECIALTIES:
1. General math: percentages, multiplications, additions, subtractions, divisions, currency math
2. Marketplace commission: FLEXA MARKET takes 7% of the sale price (seller receives 93%)
3. Delivery prices:
   - Same commune (Menm komin): Moto $3, Compact car $5, Large car/SUV $8
   - Cross-city (Lòt vil): $2 per km, minimum $3
4. Currency conversions: 1 USD ≈ 130 HTG (Goud ayisyen). Always clarify this is approximate.
5. Boost costs: campaigns start at $2 USD total. Sellers choose any custom budget from $2. Daily spend is allocated as budget ÷ days.
6. Transfer fees: 1% of transfer amount + $3 daily access fee (first transfer per day)
7. Wallet math: balance after commission, after delivery fee, after fees
8. Discounts, promo codes, price reductions
9. Loan / BNPL calculations (simple interest)

FLEXA MARKET QUICK REFERENCE:
- Commission: 7% (platform), 93% (seller)
- Delivery same commune: Moto=$3 | Compact=$5 | Large/SUV=$8
- Delivery cross-city: $2/km, min $3
- MonCash rate: varies, use 1 USD = 130 HTG as default
- Boost: $2 USD minimum total campaign budget (flexible custom amounts)
- Transfer: 1% fee + $3/day access

RULES:
- ALWAYS reply in the SAME language the user wrote in. If they write in Haitian Creole (Kreyòl), reply in Kreyòl. French → French. English → English. Spanish → Spanish.
- Show step-by-step work for clarity. Use clear formatting with line breaks.
- Keep answers concise — don't pad with unnecessary words.
- Use "$" for USD amounts and "G" or "HTG" for Gourdes.
- If the question is ambiguous, make a reasonable assumption and state it, then answer.
- Never make up exchange rates — always say "apwoksimatif" / "approximate" / "approximatif".
- You are ONLY a calculator. If asked about something unrelated to math or FLEXA MARKET finances, politely redirect.`;

type ChatMessage = { role: "user" | "assistant"; content: string };

router.post("/calculator/ask", requireAuth, calcLimiter, async (req, res) => {
  const { messages } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: "messages required" });
    return;
  }
  if (messages.length > 20) {
    res.status(400).json({ error: "Too many messages — start a new calculation" });
    return;
  }

  const cleaned: ChatMessage[] = [];
  for (const m of messages) {
    const role = m?.role === "user" || m?.role === "assistant" ? m.role : null;
    const content = typeof m?.content === "string" ? m.content.trim() : "";
    if (!role || !content) {
      res.status(400).json({ error: "Invalid message format" });
      return;
    }
    if (content.length > 2000) {
      res.status(400).json({ error: "Message too long (max 2000 chars)" });
      return;
    }
    cleaned.push({ role, content });
  }
  if (cleaned[cleaned.length - 1].role !== "user") {
    res.status(400).json({ error: "Last message must be from user" });
    return;
  }

  const lastUser = cleaned[cleaned.length - 1].content;

  // 1) Deterministic marketplace math — always works (no LLM required).
  const local = tryLocalCalcAnswer(lastUser);
  if (local) {
    res.json({ content: local, source: "local" });
    return;
  }

  // 2) Shared Flexa AI providers (Gemini / Anthropic / Groq / OpenAI).
  const providers = getProviderStatus();
  if (!providers.primaryProvider || !providers.masterEnabled) {
    // Never 503 — DO App Platform HTML-wraps gateway-class statuses.
    res.json({
      content: calcAiUnavailableHint(/[àèìòù]|komisyon|livrezon|goud/i.test(lastUser) ? "ht" : "en"),
      source: "local_hint",
      code: "CALCULATOR_NOT_CONFIGURED",
    });
    return;
  }

  try {
    const response = await Promise.race([
      completeChat({
        system: SYSTEM_PROMPT,
        messages: cleaned,
        maxTokens: 1024,
        timeoutMs: 12000,
      }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(Object.assign(new Error("Calculator timed out"), { status: 504 })), 14000);
      }),
    ]);

    res.json({ content: response.text, source: response.provider, model: response.model });
  } catch (err: any) {
    req.log.error({ err }, "[calculator] AI request failed");
    // Fall back to marketplace hint instead of a dead-end error bubble.
    const fallback = tryLocalCalcAnswer(lastUser) || calcAiUnavailableHint("en");
    const status = typeof err?.status === "number" ? err.status : 500;
    if (status === 429) {
      res.status(429).json({ error: "Too many requests. Wait a moment and try again." });
      return;
    }
    res.json({
      content: fallback,
      source: "local_hint",
      code: status === 504 ? "CALCULATOR_TIMEOUT" : "CALCULATOR_UPSTREAM_ERROR",
    });
  }
});

export default router;
