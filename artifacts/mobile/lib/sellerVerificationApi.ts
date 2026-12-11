/** Native seller identity + optional international business documents. */
import { getApiBase } from "./api";

export type SellerVerificationModule = "wholesale" | "autoparts" | "services" | "beauty";

export type SellerBadges = {
  identityVerified: boolean;
  businessVerified: boolean;
  warehouseVerified: boolean;
  storeVerified: boolean;
  providerVerified?: boolean;
};

function authHeaders(token: string | null | undefined, json = true): HeadersInit {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchSellerVerificationStatus(
  token: string,
  module: SellerVerificationModule = "wholesale",
) {
  const res = await fetch(
    `${getApiBase()}/seller-verification/status?module=${encodeURIComponent(module)}`,
    { headers: authHeaders(token) },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load verification status");
  return data as {
    profile: Record<string, unknown> | null;
    marketKyc: { approved: boolean; documentType: string | null; canReuse: boolean };
    priorIdentity?: { ok: boolean; source: string | null; canReuse: boolean };
    account: {
      phone: string | null;
      phoneVerified: boolean;
      email: string | null;
      emailVerified: boolean;
      country: string | null;
      dateOfBirth: string | null;
      eulaAccepted: boolean;
      latitude: number | null;
      longitude: number | null;
    };
    /** False for digital-only Flexa Services — skip shop address / GPS. */
    requirePhysicalPresence?: boolean;
    serviceDomain?: "local" | "digital" | "both" | null;
    businessDocuments: Array<{
      id: number;
      documentKey: string;
      documentLabel: string;
      status: string;
    }>;
    badges: SellerBadges;
  };
}

export async function fetchBusinessDocsForCountry(token: string, country: string, lang = "en") {
  const qs = new URLSearchParams({ country, lang });
  const res = await fetch(`${getApiBase()}/seller-verification/business-docs?${qs}`, {
    headers: authHeaders(token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load business documents");
  return data as {
    countryCode: string;
    documents: Array<{
      documentKey: string;
      officialName: string;
      label: string;
      explanation: string;
      optional: boolean;
      optionalLabel: string;
    }>;
    entityTypes: Array<{ value: string; label: string }>;
    note: string;
  };
}

export async function submitSellerVerification(token: string, form: FormData) {
  const res = await fetch(`${getApiBase()}/seller-verification/submit`, {
    method: "POST",
    headers: authHeaders(token, false),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const missing = Array.isArray(data.missing) ? data.missing.join(", ") : "";
    throw new Error(data.error ? `${data.error}${missing ? `: ${missing}` : ""}` : "Submit failed");
  }
  return data;
}

export async function skipBusinessDocs(token: string) {
  const res = await fetch(`${getApiBase()}/seller-verification/business-docs/skip`, {
    method: "POST",
    headers: authHeaders(token),
    body: "{}",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not skip");
  return data;
}
