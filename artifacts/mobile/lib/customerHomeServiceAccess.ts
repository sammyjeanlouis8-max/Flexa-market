/**
 * Client-side mirror of server evaluateCustomerAccess for UX gating.
 * Server remains authoritative — never trust this alone for security.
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

export function isHomeServiceLocation(raw: string | null | undefined): boolean {
  return normalizeServiceLocation(raw) === "customer_location";
}

export const CUSTOMER_IDENTITY_REQUIRED = "CUSTOMER_IDENTITY_REQUIRED";

export type HomeServiceResumeContext = {
  module: "services" | "beauty";
  businessId: number;
  serviceId?: number | null;
  offeringId?: number | null;
  serviceLocation?: string | null;
  conversationId?: number | null;
  bookingDraft?: Record<string, unknown> | null;
  returnPath?: string | null;
  createdAt: string;
};

const RESUME_KEY = "flexa_home_service_idv_resume_v1";

export function saveHomeServiceResume(ctx: Omit<HomeServiceResumeContext, "createdAt">): void {
  try {
    const payload: HomeServiceResumeContext = {
      ...ctx,
      createdAt: new Date().toISOString(),
    };
    // AsyncStorage may not be available in all test envs — best-effort.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const AsyncStorage = require("@react-native-async-storage/async-storage").default;
    void AsyncStorage.setItem(RESUME_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export async function loadHomeServiceResume(): Promise<HomeServiceResumeContext | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const AsyncStorage = require("@react-native-async-storage/async-storage").default;
    const raw = await AsyncStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as HomeServiceResumeContext;
  } catch {
    return null;
  }
}

export async function clearHomeServiceResume(): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const AsyncStorage = require("@react-native-async-storage/async-storage").default;
    await AsyncStorage.removeItem(RESUME_KEY);
  } catch {
    /* ignore */
  }
}

export function isCustomerIdentityRequiredError(err: unknown): boolean {
  const anyErr = err as { code?: string; status?: number; body?: { code?: string } };
  return (
    anyErr?.code === CUSTOMER_IDENTITY_REQUIRED
    || anyErr?.body?.code === CUSTOMER_IDENTITY_REQUIRED
    || String((err as Error)?.message || "").includes(CUSTOMER_IDENTITY_REQUIRED)
  );
}
