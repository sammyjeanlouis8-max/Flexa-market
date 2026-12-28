/**
 * Web Stripe (`web_v2`) seller catalog helpers.
 * Canonical entitlements are shared with native via `sellerPlans`.
 * Keep web_* plan IDs for Stripe Checkout; Market limits + modules match Free/Basic/Business/Professional.
 */
import {
  marketLimitPayload as sharedMarketLimitPayload,
  resolveSellerEntitlement,
} from "./sellerPlans";

export type WebPlanId = "free" | "web_basic" | "web_business" | "web_professional";

function professionalLimit(): number {
  const raw = Number(
    process.env.WEB_PROFESSIONAL_MARKET_LIMIT ?? process.env.NATIVE_PROFESSIONAL_MARKET_LIMIT ?? 100,
  );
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

/**
 * Web-facing access helper. Delegates rights to the shared entitlement resolver
 * so native + web stay aligned. Preserves web catalog shape for Stripe UI.
 */
export function access(id: unknown, end: Date | null, now = Date.now()) {
  const ent = resolveSellerEntitlement(typeof id === "string" ? id : null, end, now);
  const rights = { modules: ent.professionalModules, limit: ent.marketListingLimit };
  if (ent.planId === "legacy") return { id: "legacy" as const, ...rights };
  const webId = ent.planId.replace(/^native_/, "web_");
  const plan = catalog.find(p => p.id === webId) ?? catalog[0];
  return { ...plan, ...rights };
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
  usage?: number | null,
) {
  // Prefer shared payload (includes eligible plan hints for native + web).
  const shared = sharedMarketLimitPayload(limit, lang, usage);
  return {
    ...shared,
    // Web UI historically used web_* ids; include both families.
    eligible: [
      ...shared.eligible,
      ...shared.eligible.map((id) => id.replace(/^native_/, "web_")),
    ].filter((v, i, a) => a.indexOf(v) === i),
  };
}
