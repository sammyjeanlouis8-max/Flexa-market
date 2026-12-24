/**
 * Canonical Flexa seller entitlements for native (and shared client) use.
 *
 * Listing limits and professional-module permissions are modeled separately.
 * Never infer access from price or tier order.
 *
 * Legacy plan id `basic` means FREE (not paid Basic).
 * Legacy paid ids `standard` | `premium` | `vip` keep unlimited Market + modules.
 * Web plan ids `web_*` are recognized when present on the account (web branch).
 */

export type SellerPlanId =
  | "free"
  | "native_basic"
  | "native_business"
  | "native_professional"
  | "web_basic"
  | "web_business"
  | "web_professional"
  | "legacy";

export type SellerEntitlement = {
  /** Canonical effective plan for UI / gates. */
  planId: SellerPlanId;
  /** Raw stored plan string (legacy id, native id, web id, …). */
  rawPlan: string;
  displayName: string;
  /** Target USD cents (catalog). Store localized prices come from the store. */
  targetCents: number;
  /** Active Market listing cap. null = unlimited. */
  marketListingLimit: number | null;
  /** Seller write access to Restaurant / Beauty / Wholesale / Services / Auto Parts. */
  professionalModules: boolean;
  videoEnabled: boolean;
  /** Sort hint only — never use alone to decide permissions. */
  rank: number;
};

function professionalMarketLimit(): number {
  const raw = Number(process.env.NATIVE_PROFESSIONAL_MARKET_LIMIT ?? process.env.WEB_PROFESSIONAL_MARKET_LIMIT ?? 100);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 100;
}

const FREE: SellerEntitlement = {
  planId: "free",
  rawPlan: "basic",
  displayName: "Free",
  targetCents: 0,
  marketListingLimit: 3,
  professionalModules: false,
  videoEnabled: false,
  rank: 0,
};

const NATIVE_BASIC: SellerEntitlement = {
  planId: "native_basic",
  rawPlan: "native_basic",
  displayName: "Basic",
  targetCents: 500,
  marketListingLimit: 15,
  professionalModules: false,
  videoEnabled: false,
  rank: 10,
};

const NATIVE_BUSINESS: SellerEntitlement = {
  planId: "native_business",
  rawPlan: "native_business",
  displayName: "Business",
  targetCents: 799,
  marketListingLimit: 3,
  professionalModules: true,
  videoEnabled: true,
  rank: 20,
};

const NATIVE_PROFESSIONAL: SellerEntitlement = {
  planId: "native_professional",
  rawPlan: "native_professional",
  displayName: "Professional",
  targetCents: 1499,
  get marketListingLimit() {
    return professionalMarketLimit();
  },
  professionalModules: true,
  videoEnabled: true,
  rank: 30,
};

const WEB_BASIC: SellerEntitlement = {
  planId: "web_basic",
  rawPlan: "web_basic",
  displayName: "Basic",
  targetCents: 500,
  marketListingLimit: 15,
  professionalModules: false,
  videoEnabled: false,
  rank: 10,
};

const WEB_BUSINESS: SellerEntitlement = {
  planId: "web_business",
  rawPlan: "web_business",
  displayName: "Business",
  targetCents: 799,
  marketListingLimit: 3,
  professionalModules: true,
  videoEnabled: true,
  rank: 20,
};

const WEB_PROFESSIONAL: SellerEntitlement = {
  planId: "web_professional",
  rawPlan: "web_professional",
  displayName: "Professional",
  targetCents: 1499,
  get marketListingLimit() {
    return professionalMarketLimit();
  },
  professionalModules: true,
  videoEnabled: true,
  rank: 30,
};

/** Native store catalog (Free has no product). */
export const NATIVE_SELLER_CATALOG = [
  { ...FREE, rawPlan: "free" },
  NATIVE_BASIC,
  NATIVE_BUSINESS,
  NATIVE_PROFESSIONAL,
] as const;

const BY_RAW: Record<string, SellerEntitlement> = {
  free: { ...FREE, rawPlan: "free" },
  // Legacy free id — NEVER map to paid Basic.
  basic: FREE,
  native_basic: NATIVE_BASIC,
  native_business: NATIVE_BUSINESS,
  native_professional: NATIVE_PROFESSIONAL,
  web_basic: WEB_BASIC,
  web_business: WEB_BUSINESS,
  web_professional: WEB_PROFESSIONAL,
  // Legacy paid — unlimited Market + modules. Preserve ownership.
  standard: {
    planId: "legacy",
    rawPlan: "standard",
    displayName: "Standard",
    targetCents: 1500,
    marketListingLimit: null,
    professionalModules: true,
    videoEnabled: true,
    rank: 100,
  },
  premium: {
    planId: "legacy",
    rawPlan: "premium",
    displayName: "Premium",
    targetCents: 3000,
    marketListingLimit: null,
    professionalModules: true,
    videoEnabled: true,
    rank: 110,
  },
  vip: {
    planId: "legacy",
    rawPlan: "vip",
    displayName: "VIP",
    targetCents: 5000,
    marketListingLimit: null,
    professionalModules: true,
    videoEnabled: true,
    rank: 120,
  },
};

export function planTargetCents(rawPlan: string): number {
  return BY_RAW[rawPlan]?.targetCents ?? 0;
}

export function planRank(rawPlan: string): number {
  return BY_RAW[rawPlan]?.rank ?? 0;
}

/** Opt in only after launch. Never infer billing from date or client input. */
export function sellerSubscriptionsEnabled(): boolean {
  return process.env.FLEXA_SELLER_SUBSCRIPTIONS === "1";
}

export const freeSellerLaunch = {
  sellerSubscriptionsEnabled: false,
  remindersEnabled: false,
  listingRestrictedAfterGraceIfUnpaid: false,
  authorizedLaunchPromotionActive: true,
} as const;

/** Keep billing identity and expiry intact even when access is free. */
export function resolveSellerEntitlement(
  rawPlan: string | null | undefined,
  expiresAt: Date | string | null | undefined,
  now = Date.now(),
): SellerEntitlement {
  const plan = resolveBillingPlan(rawPlan, expiresAt, now);
  if (sellerSubscriptionsEnabled()) return plan;
  return { ...plan, marketListingLimit: null, professionalModules: true, videoEnabled: true };
}

/**
 * Resolve effective seller entitlements from verified server state.
 * Expired / missing end dates fall back to Free.
 */
function resolveBillingPlan(
  rawPlan: string | null | undefined,
  expiresAt: Date | string | null | undefined,
  now = Date.now(),
): SellerEntitlement {
  const end = expiresAt ? new Date(expiresAt) : null;
  const paidLike =
    rawPlan &&
    rawPlan !== "basic" &&
    rawPlan !== "free" &&
    BY_RAW[rawPlan] &&
    BY_RAW[rawPlan].targetCents > 0;
  if (paidLike && end && !(end.getTime() > now)) {
    return { ...FREE };
  }
  // Free / basic never require an expiry.
  if (!rawPlan || rawPlan === "basic" || rawPlan === "free") {
    return { ...FREE, rawPlan: rawPlan || "basic" };
  }
  const mapped = BY_RAW[rawPlan];
  if (!mapped) return { ...FREE, rawPlan: rawPlan };
  // Legacy paid without expiry still treated as active (historical rows).
  if (mapped.planId === "legacy" && !end) return { ...mapped };
  if (mapped.targetCents > 0 && !end) {
    // Paid native/web without verified expiry → Free (do not trust client).
    return { ...FREE };
  }
  return { ...mapped };
}

export function marketLimitPayload(
  limit: number | null | undefined,
  lang?: string | null,
  usage?: number | null,
) {
  const cap = typeof limit === "number" ? limit : 3;
  const code = (lang || "en").toLowerCase().slice(0, 2);
  const messages: Record<string, string> = {
    en: `You reached the limit of ${cap} active Market listings. Upgrade or hide some listings to continue.`,
    fr: `Vous avez atteint la limite de ${cap} annonces Market actives. Améliorez votre forfait ou masquez des annonces.`,
    ht: `Ou rive nan limit ${cap} pwodwi aktif sou Flexa Market. Amelyore plan ou oswa kache kèk annons.`,
    es: `Alcanzaste el límite de ${cap} anuncios activos en Market. Mejora el plan u oculta anuncios.`,
  };
  /** Suggested upgrades by limit context — never recommend Business for a 3-cap Market quota. */
  const eligible =
    cap <= 3
      ? ["native_basic", "native_professional"]
      : cap <= 15
        ? ["native_professional"]
        : ["native_professional"];
  return {
    error: "MARKET_LIMIT",
    message: messages[code] || messages.en,
    upgradeRequired: true,
    listingLimit: cap,
    activeMarketListings: typeof usage === "number" ? usage : cap,
    code: "MARKET_LIMIT",
    eligible,
  };
}

export function moduleRequiredPayload(lang?: string | null) {
  const code = (lang || "en").toLowerCase().slice(0, 2);
  const messages: Record<string, string> = {
    en: "Business or Professional plan required for this seller module.",
    fr: "Forfait Business ou Professional requis pour ce module vendeur.",
    ht: "Ou bezwen plan Business oswa Professional pou modil vandè sa a.",
    es: "Se requiere el plan Business o Professional para este módulo de vendedor.",
  };
  return {
    error: "SELLER_MODULE_REQUIRED",
    message: messages[code] || messages.en,
    upgradeRequired: true,
    eligible: [
      "native_business",
      "native_professional",
      "web_business",
      "web_professional",
    ],
    code: "SELLER_MODULE_REQUIRED",
  };
}

/** Public native plans payload (no secrets). */
export function nativePlansPublic() {
  const plans = sellerSubscriptionsEnabled()
    ? NATIVE_SELLER_CATALOG
    : [resolveSellerEntitlement("free", null)];
  return plans.map((p) => ({
    id: p.planId === "free" ? "free" : p.planId,
    name: p.displayName,
    targetPriceUsd: p.targetCents / 100,
    marketListingLimit: p.marketListingLimit,
    professionalModules: p.professionalModules,
    videoEnabled: p.videoEnabled,
    storeProductRequired: p.targetCents > 0,
  }));
}
