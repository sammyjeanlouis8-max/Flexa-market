/**
 * Web mirror of server evaluateCustomerAccess for UX gating.
 * Server remains authoritative.
 */

export type ServiceLocation =
  | "provider_location"
  | "customer_location"
  | "digital";

export type CustomerAccessResult = {
  allowed: boolean;
  requiresVerification: boolean;
  identityApproved: boolean;
  code: "ACCESS_GRANTED" | "CUSTOMER_IDENTITY_REQUIRED";
  location: ServiceLocation;
};

export function evaluateCustomerAccess(
  location: ServiceLocation,
  identityApproved: boolean,
): CustomerAccessResult {
  const requiresVerification = location === "customer_location";
  const allowed = !requiresVerification || identityApproved;
  return {
    allowed,
    requiresVerification,
    identityApproved,
    code: allowed ? "ACCESS_GRANTED" : "CUSTOMER_IDENTITY_REQUIRED",
    location,
  };
}

export function normalizeServiceLocation(
  raw: string | null | undefined,
  selected?: string | null,
): ServiceLocation {
  const pick = String(selected || raw || "").trim().toLowerCase();
  if (pick === "remote" || pick === "digital" || pick === "online") return "digital";
  if (
    pick === "at_customer"
    || pick === "customer_location"
    || pick === "on_site"
    || pick === "home"
    || pick === "customer"
  ) {
    return "customer_location";
  }
  if (
    pick === "at_business"
    || pick === "provider_location"
    || pick === "shop"
    || pick === "salon"
    || pick === "studio"
  ) {
    return "provider_location";
  }
  if (pick === "both") {
    const explicit = String(selected || "").trim().toLowerCase();
    if (
      explicit === "at_customer"
      || explicit === "customer_location"
      || explicit === "on_site"
      || explicit === "home"
    ) {
      return "customer_location";
    }
    return "provider_location";
  }
  return "provider_location";
}

export const CUSTOMER_IDENTITY_REQUIRED = "CUSTOMER_IDENTITY_REQUIRED";
const RESUME_KEY = "flexa_home_service_idv_resume_v1";

export type HomeServiceResumeContext = {
  module: "services" | "beauty";
  businessId: number;
  serviceId?: number | null;
  offeringId?: number | null;
  serviceLocation?: string | null;
  returnPath?: string | null;
  createdAt: string;
};

export function saveHomeServiceResume(ctx: Omit<HomeServiceResumeContext, "createdAt">): void {
  try {
    sessionStorage.setItem(
      RESUME_KEY,
      JSON.stringify({ ...ctx, createdAt: new Date().toISOString() }),
    );
  } catch {
    /* ignore */
  }
}

export function loadHomeServiceResume(): HomeServiceResumeContext | null {
  try {
    const raw = sessionStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as HomeServiceResumeContext;
  } catch {
    return null;
  }
}

export function clearHomeServiceResume(): void {
  try {
    sessionStorage.removeItem(RESUME_KEY);
  } catch {
    /* ignore */
  }
}

export function isCustomerIdentityRequiredError(err: unknown): boolean {
  const anyErr = err as { code?: string; body?: { code?: string }; message?: string };
  return (
    anyErr?.code === CUSTOMER_IDENTITY_REQUIRED
    || anyErr?.body?.code === CUSTOMER_IDENTITY_REQUIRED
    || String(anyErr?.message || "").includes(CUSTOMER_IDENTITY_REQUIRED)
  );
}

/** Marketplace SPA auth token (web). */
export function hasMarketplaceAuthToken(): boolean {
  try {
    return !!(localStorage.getItem("flexamarket_token") || localStorage.getItem("token"));
  } catch {
    return false;
  }
}

export function isUnauthorizedError(err: unknown): boolean {
  const anyErr = err as { status?: number; message?: string; code?: string };
  if (anyErr?.status === 401) return true;
  const raw = String(anyErr?.message || anyErr?.code || "");
  return /401|unauthorized|unauthenticated|sign\s*in|log\s*in required/i.test(raw);
}

/** Send guests to login, preserving return path for Message / Book resume. */
export function redirectToMarketplaceLogin(returnPath: string): void {
  const next = returnPath.startsWith("/") ? returnPath : `/${returnPath}`;
  window.location.assign(`/auth/login?next=${encodeURIComponent(next)}`);
}
