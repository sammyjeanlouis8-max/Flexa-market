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
  if (ent.planId === "legacy") {
    return { id: "legacy" as const, modules: true, limit: null as number | null };
  }
  if (ent.planId === "web_basic" || ent.rawPlan === "web_basic") {
    return { id: "web_basic" as const, modules: false, limit: 15 as number | null, cents: 500 };
  }
  if (ent.planId === "web_business" || ent.rawPlan === "web_business") {
    return { id: "web_business" as const, modules: true, limit: 3 as number | null, cents: 799 };
  }
  if (ent.planId === "web_professional" || ent.rawPlan === "web_professional") {
    return {
      id: "web_professional" as const,
      modules: true,
      get limit() {
        return professionalLimit() as number | null;
      },
      cents: 1499,
    };
  }
  // Map native paid plans into equivalent rights for shared enforcement.
  if (ent.planId === "native_basic") {
    return { id: "web_basic" as const, modules: false, limit: 15 as number | null, cents: 500 };
  }
  if (ent.planId === "native_business") {
    return { id: "web_business" as const, modules: true, limit: 3 as number | null, cents: 799 };
  }
  if (ent.planId === "native_professional") {
    return {
      id: "web_professional" as const,
      modules: true,
      get limit() {
        return professionalLimit() as number | null;
      },
      cents: 1499,
    };
  }
  return catalog[0];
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
