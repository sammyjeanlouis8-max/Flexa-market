/** Centralized seller identity + optional international business documents. */

export type SellerVerificationModule = "wholesale" | "autoparts" | "services" | "beauty";

export type SellerBadges = {
  identityVerified: boolean;
  businessVerified: boolean;
  warehouseVerified: boolean;
  storeVerified: boolean;
};

export type IntlBusinessDoc = {
  countryCode: string;
  countryName: string;
  documentKey: string;
  officialName: string;
  label: string;
  explanation: string;
  optional: boolean;
  legallyRequired: boolean;
  optionalLabel: string;
};

function authHeaders(json = true): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchSellerVerificationStatus(module: SellerVerificationModule = "wholesale") {
  const res = await fetch(`/api/seller-verification/status?module=${encodeURIComponent(module)}`, {
    headers: authHeaders(),
  });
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
      countryCode: string;
      status: string;
      module: string;
      createdAt: string;
    }>;
    badges: SellerBadges;
  };
}

export async function fetchBusinessDocsForCountry(country: string, lang = "en") {
  const qs = new URLSearchParams({ country, lang });
  const res = await fetch(`/api/seller-verification/business-docs?${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load business documents");
  return data as {
    countryCode: string;
    documents: IntlBusinessDoc[];
    entityTypes: Array<{ value: string; label: string }>;
    note: string;
  };
}

export async function submitSellerVerification(form: FormData) {
  const res = await fetch("/api/seller-verification/submit", {
    method: "POST",
    headers: authHeaders(false),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const missing = Array.isArray(data.missing) ? data.missing.join(", ") : "";
    throw new Error(data.error ? `${data.error}${missing ? `: ${missing}` : ""}` : "Submit failed");
  }
  return data;
}

export async function skipBusinessDocs() {
  const res = await fetch("/api/seller-verification/business-docs/skip", {
    method: "POST",
    headers: authHeaders(),
    body: "{}",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not skip");
  return data;
}

export async function fetchIntlBusinessDocSettings(country?: string) {
  const qs = country ? `?country=${encodeURIComponent(country)}` : "";
  const res = await fetch(`/api/admin/international-business-documents${qs}`, { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load settings");
  return data as { documents: Array<Record<string, unknown>> };
}

export async function createIntlBusinessDocSetting(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/international-business-documents", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Create failed");
  return data;
}

export async function patchIntlBusinessDocSetting(id: number, body: Record<string, unknown>) {
  const res = await fetch(`/api/admin/international-business-documents/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Update failed");
  return data;
}

export async function fetchPendingSellerIdentities() {
  const res = await fetch("/api/admin/seller-identity/pending", { headers: authHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to load pending identities");
  return data as { profiles: Array<Record<string, unknown>> };
}

export async function decideSellerIdentity(id: number, decision: "verified" | "rejected", reason?: string) {
  const res = await fetch(`/api/admin/seller-identity/${id}/decide`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ decision, reason }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Decision failed");
  return data;
}

export async function decideSellerBusinessDoc(id: number, decision: "verified" | "rejected", reason?: string) {
  const res = await fetch(`/api/admin/seller-business-documents/${id}/decide`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ decision, reason }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Decision failed");
  return data;
}
