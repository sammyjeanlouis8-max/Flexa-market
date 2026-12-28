/**
 * Deterministic CalcAI answers for Flexa marketplace math.
 * Used when LLM providers are unavailable so the orange FAB never
 * hard-fails with "Calculator AI is not configured".
 */

const HTG_PER_USD = 130;
const COMMISSION_RATE = 0.07;
const SELLER_RATE = 1 - COMMISSION_RATE;

type Lang = "en" | "ht" | "fr" | "es";

function detectLang(text: string): Lang {
  const t = text.toLowerCase();
  if (/\b(komisyon|livrezon|goud|konvèti|konveti|menm komin|lòt vil|soude|souye)\b/.test(t)
    || /\b(mwen|kijan|konbyen|poukisa)\b/.test(t)) {
    return "ht";
  }
  if (/\b(livraison|gourdes|combien|même\s*commune|vendeur\s*reçoit)\b/.test(t)
    || /\b(s'il\s*vous|merci beaucoup|calculez)\b/.test(t)) {
    return "fr";
  }
  if (/\b(comisión|entrega|cuánto|dólar|gourde)\b/.test(t)) return "es";
  return "en";
}

function money(n: number, currency: "USD" | "HTG" = "USD"): string {
  const rounded = Math.round(n * 100) / 100;
  if (currency === "HTG") return `${rounded.toLocaleString("en-US", { maximumFractionDigits: 2 })} HTG`;
  return `$${rounded.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").replace(/\s/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Pull first $ / USD / HTG / G amount from text. */
function firstMoney(text: string): { amount: number; currency: "USD" | "HTG" } | null {
  const usd = text.match(/(?:\$|usd\s*)(\d+(?:[.,]\d+)?)/i)
    || text.match(/(\d+(?:[.,]\d+)?)\s*(?:usd|dollars?|dola)\b/i);
  if (usd) {
    const amount = parseAmount(usd[1]);
    if (amount != null) return { amount, currency: "USD" };
  }
  const htg = text.match(/(\d+(?:[.,]\d+)?)\s*(?:htg|goud|gourdes?|g)\b/i);
  if (htg) {
    const amount = parseAmount(htg[1]);
    if (amount != null) return { amount, currency: "HTG" };
  }
  // bare number near commission / sale / boost keywords
  const bare = text.match(/\b(\d+(?:[.,]\d+)?)\b/);
  if (bare) {
    const amount = parseAmount(bare[1]);
    if (amount != null) return { amount, currency: "USD" };
  }
  return null;
}

function firstInt(text: string, fallback?: number): number | null {
  const m = text.match(/\b(\d+)\b/);
  if (!m) return fallback ?? null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : fallback ?? null;
}

export function tryLocalCalcAnswer(userText: string): string | null {
  const text = userText.trim();
  if (!text) return null;
  const lang = detectLang(text);
  const lower = text.toLowerCase();

  // Commission / seller take-home
  if (/\b(commission|komisyon|comisión|7\s*%|fee\s*on\s*(a\s*)?sale|seller\s*receives?)\b/i.test(lower)
    || (/\b(sale|vann|vente)\b/i.test(lower) && /\d/.test(lower))) {
    const moneyInfo = firstMoney(text);
    if (moneyInfo) {
      let saleUsd = moneyInfo.amount;
      if (moneyInfo.currency === "HTG") saleUsd = moneyInfo.amount / HTG_PER_USD;
      const fee = saleUsd * COMMISSION_RATE;
      const seller = saleUsd * SELLER_RATE;
      if (lang === "ht") {
        return [
          `Komisyon Flexa = 7% sou ${money(saleUsd)}.`,
          `Komisyon platfòm: ${money(fee)}`,
          `Vandè resevwa (93%): ${money(seller)}`,
          moneyInfo.currency === "HTG"
            ? `(Kantite ou te bay an HTG; konvèti ≈ ${money(saleUsd)} ak 1 USD ≈ ${HTG_PER_USD} HTG — apwoksimatif.)`
            : null,
        ].filter(Boolean).join("\n");
      }
      if (lang === "fr") {
        return [
          `Commission Flexa = 7% sur ${money(saleUsd)}.`,
          `Commission plateforme : ${money(fee)}`,
          `Vendeur reçoit (93%) : ${money(seller)}`,
        ].join("\n");
      }
      return [
        `Flexa commission = 7% of ${money(saleUsd)}.`,
        `Platform fee: ${money(fee)}`,
        `Seller receives (93%): ${money(seller)}`,
        moneyInfo.currency === "HTG"
          ? `(Converted from HTG at ≈1 USD = ${HTG_PER_USD} HTG — approximate.)`
          : null,
      ].filter(Boolean).join("\n");
    }
  }

  // Delivery same commune
  if (/\b(delivery|livrezon|livraison|entrega)\b/i.test(lower)
    && /\b(moto|compact|suv|large|menm\s*komin|same\s*commune|même\s*commune)\b/i.test(lower)) {
    let price = 3;
    let vehicle = "Moto";
    if (/\b(compact)\b/i.test(lower)) {
      price = 5;
      vehicle = "Compact car";
    } else if (/\b(large|suv)\b/i.test(lower)) {
      price = 8;
      vehicle = "Large car / SUV";
    }
    if (lang === "ht") {
      return `Livrezon menm komin (${vehicle}): ${money(price)}\n(Lòt vil: $2/km, minimòm $3.)`;
    }
    if (lang === "fr") {
      return `Livraison même commune (${vehicle}) : ${money(price)}\n(Autre ville : $2/km, minimum $3.)`;
    }
    return `Same-commune delivery (${vehicle}): ${money(price)}\n(Cross-city: $2/km, minimum $3.)`;
  }

  // Cross-city delivery with km
  if (/\b(cross[- ]?city|lòt\s*vil|autre\s*ville|km)\b/i.test(lower)
    && /\b(delivery|livrezon|livraison|entrega|km)\b/i.test(lower)) {
    const km = firstInt(text);
    if (km != null && km > 0) {
      const price = Math.max(3, km * 2);
      if (lang === "ht") {
        return `Livrezon lòt vil pou ${km} km: ${money(price)}\n($2/km, minimòm $3.)`;
      }
      return `Cross-city delivery for ${km} km: ${money(price)}\n($2/km, minimum $3.)`;
    }
  }

  // Currency convert
  if (/\b(convert|konvèti|konveti|conversion|cambiar|échanger|change)\b/i.test(lower)
    || (/\b(htg|goud|gourde|usd|\$)\b/i.test(lower) && /\b(to|an|en|à|a)\b/i.test(lower))) {
    const moneyInfo = firstMoney(text);
    if (moneyInfo) {
      const toHtg = moneyInfo.currency === "USD"
        || /\b(to\s*htg|an\s*htg|an\s*goud|en\s*htg|en\s*gourdes?)\b/i.test(lower)
        || !/\b(to\s*usd|an\s*dola|en\s*usd|en\s*dollars?)\b/i.test(lower);
      if (moneyInfo.currency === "USD" && toHtg) {
        const htg = moneyInfo.amount * HTG_PER_USD;
        if (lang === "ht") {
          return `${money(moneyInfo.amount)} ≈ ${money(htg, "HTG")}\n(To: 1 USD ≈ ${HTG_PER_USD} HTG — apwoksimatif.)`;
        }
        return `${money(moneyInfo.amount)} ≈ ${money(htg, "HTG")}\n(Rate: 1 USD ≈ ${HTG_PER_USD} HTG — approximate.)`;
      }
      if (moneyInfo.currency === "HTG" || /\b(to\s*usd|an\s*dola|en\s*usd)\b/i.test(lower)) {
        const usd = moneyInfo.amount / HTG_PER_USD;
        if (lang === "ht") {
          return `${money(moneyInfo.amount, "HTG")} ≈ ${money(usd)}\n(To: 1 USD ≈ ${HTG_PER_USD} HTG — apwoksimatif.)`;
        }
        return `${money(moneyInfo.amount, "HTG")} ≈ ${money(usd)}\n(Rate: 1 USD ≈ ${HTG_PER_USD} HTG — approximate.)`;
      }
    }
  }

  // Boost budget / days
  if (/\b(boost|booster|kampany|campaign|budget)\b/i.test(lower)) {
    const budgetMatch = text.match(/(?:\$|usd\s*)(\d+(?:[.,]\d+)?)/i)
      || text.match(/budget\s*(?:of\s*|de\s*)?\$?\s*(\d+(?:[.,]\d+)?)/i);
    const daysMatch = text.match(/(\d+)\s*days?/i)
      || text.match(/(\d+)\s*(?:jou|jours?|días?)/i);
    const budget = budgetMatch ? parseAmount(budgetMatch[1]) : null;
    const days = daysMatch ? Number(daysMatch[1]) : null;
    if (budget != null && budget > 0) {
      if (budget < 2) {
        return lang === "ht"
          ? "Boost minimòm se $2 USD pou yon kanpay."
          : "Boost campaigns start at $2 USD minimum total budget.";
      }
      if (days != null && days > 0) {
        const daily = budget / days;
        if (lang === "ht") {
          return [
            `Boost: ${money(budget)} sou ${days} jou.`,
            `Depans chak jou: ${money(daily)}`,
            `(Minimòm kanpay: $2.)`,
          ].join("\n");
        }
        return [
          `Boost: ${money(budget)} over ${days} days.`,
          `Daily spend: ${money(daily)}`,
          `(Minimum campaign budget: $2.)`,
        ].join("\n");
      }
      return lang === "ht"
        ? `Boost budget: ${money(budget)} (minimòm $2). Chwazi kantite jou pou jwenn depans chak jou.`
        : `Boost budget: ${money(budget)} (minimum $2). Add a day count to get daily spend.`;
    }
  }

  // Transfer fee
  if (/\b(transfer|transfert|transfè)\b/i.test(lower) && /\b(fee|frais|frè)\b/i.test(lower)) {
    const moneyInfo = firstMoney(text);
    if (moneyInfo) {
      const amt = moneyInfo.currency === "HTG" ? moneyInfo.amount / HTG_PER_USD : moneyInfo.amount;
      const fee = amt * 0.01 + 3;
      return lang === "ht"
        ? `Frè transfè: 1% + $3/jou aksè.\nPou ${money(amt)}: ${money(fee)} (premye transfè jounen an).`
        : `Transfer fee: 1% + $3/day access.\nOn ${money(amt)}: ${money(fee)} (first transfer of the day).`;
    }
  }

  // Simple percent: "X% of Y"
  const pctOf = lower.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:of|de|sou)\s*\$?\s*(\d+(?:[.,]\d+)?)/i)
    || text.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:of|de|sou)\s*\$?\s*(\d+(?:[.,]\d+)?)/i);
  if (pctOf) {
    const pct = parseAmount(pctOf[1]);
    const base = parseAmount(pctOf[2]);
    if (pct != null && base != null) {
      const result = (pct / 100) * base;
      return `${pct}% of ${money(base)} = ${money(result)}`;
    }
  }

  // Plain arithmetic: a + b, a - b, a * b, a / b (safe small expressions)
  const arith = text.replace(/,/g, "").match(
    /^\s*(-?\d+(?:\.\d+)?)\s*([+\-*/×÷])\s*(-?\d+(?:\.\d+)?)\s*[?=]?\s*$/,
  );
  if (arith) {
    const a = Number(arith[1]);
    const b = Number(arith[3]);
    const op = arith[2];
    let result: number | null = null;
    if (op === "+") result = a + b;
    else if (op === "-") result = a - b;
    else if (op === "*" || op === "×") result = a * b;
    else if ((op === "/" || op === "÷") && b !== 0) result = a / b;
    if (result != null && Number.isFinite(result)) {
      return `${a} ${op} ${b} = ${Math.round(result * 10000) / 10000}`;
    }
  }

  return null;
}

/** Helpful nudge when neither local rules nor AI can answer. */
export function calcAiUnavailableHint(lang: Lang = "en"): string {
  if (lang === "ht") {
    return [
      "M ka kalkile san AI: komisyon 7%, livrezon, HTG≈130/USD, ak boost.",
      "Egzanp: «7% commission on a $50 sale?» · «Convert $20 to HTG» · «Boost budget $10 for 5 days»",
    ].join("\n");
  }
  return [
    "I can still calculate Flexa commissions (7%), delivery fees, HTG≈130/USD, and boost budgets without the AI model.",
    "Try: “7% commission on a $50 sale?” · “Convert $20 to HTG” · “Boost budget $10 for 5 days”",
  ].join("\n");
}
