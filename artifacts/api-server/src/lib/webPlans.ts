export type WebPlanId = "free" | "web_basic" | "web_business" | "web_professional";

function professionalLimit(): number {
  const raw = Number(process.env.WEB_PROFESSIONAL_MARKET_LIMIT ?? 100);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 100;
}

export const catalog = [
  { id: "free" as const, name: "Free", cents: 0, limit: 3, modules: false },
  { id: "web_basic" as const, name: "Basic", cents: 500, limit: 15, modules: false },
  { id: "web_business" as const, name: "Business", cents: 799, limit: 3, modules: true },
  {
    id: "web_professional" as const,
    name: "Professional",
    cents: 1499,
    get limit() {
      return professionalLimit();
    },
    modules: true,
  },
] as const;

export function paid(id: unknown) {
  return catalog.find((p) => p.id === id && p.cents > 0);
}

export function access(id: unknown, end: Date | null, now = Date.now()) {
  if (end && !(end.getTime() > now)) return catalog[0];
  if (id === "vip" || id === "premium" || id === "standard") {
    return { id: "legacy" as const, modules: true, limit: null as number | null };
  }
  return (end && paid(id)) || catalog[0];
}

export function validPrice(
  p: (typeof catalog)[number],
  item: any,
  expected: string | undefined,
) {
  return (
    !!expected &&
    item?.quantity === 1 &&
    item.price?.id === expected &&
    item.price.currency === "usd" &&
    item.price.unit_amount === p.cents &&
    item.price.recurring?.interval === "month" &&
    item.price.recurring.interval_count === 1
  );
}

/** Localized, actionable Market quota response body (no secrets). */
export function marketLimitPayload(
  limit: number | null | undefined,
  lang?: string | null,
) {
  const cap = typeof limit === "number" ? limit : 3;
  const code = (lang || "en").toLowerCase().slice(0, 2);
  const messages: Record<string, string> = {
    en: `You reached the limit of ${cap} active Market listings. Upgrade or hide some listings to continue.`,
    fr: `Vous avez atteint la limite de ${cap} annonces Market actives. Améliorez votre forfait ou masquez des annonces.`,
    ht: `Ou rive nan limit ${cap} pwodwi aktif sou Flexa Market. Amelyore plan ou oswa kache kèk annons.`,
    es: `Alcanzaste el límite de ${cap} anuncios activos en Market. Mejora el plan u oculta anuncios.`,
  };
  return {
    error: "MARKET_LIMIT",
    message: messages[code] || messages.en,
    upgradeRequired: true,
    listingLimit: cap,
    code: "MARKET_LIMIT",
  };
}
