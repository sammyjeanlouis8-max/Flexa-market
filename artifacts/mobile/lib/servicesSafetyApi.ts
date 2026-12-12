/**
 * Mobile Flexa Services Safety API helpers (DigitalOcean API base).
 * Paths match landed servicesSafety routes.
 */
import { getApiBase } from "./api";

type AuthOpts = { token?: string | null; signal?: AbortSignal };

function headers(token?: string | null): Record<string, string> {
  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const body = data as { error?: string; message?: string; code?: string };
    const err = new Error(body.error || body.message || fallback) as Error & { code?: string; status?: number };
    err.code = body.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export type ServicesSafetyEligibility = {
  eligible: boolean;
  kycVerified?: boolean;
  phoneVerified?: boolean;
  identityVerified?: boolean;
  reasons?: string[];
  message?: string;
  requiresKyc?: boolean;
  requiresPhone?: boolean;
  /** Home-visit access from evaluateCustomerAccess (identity only). */
  homeServiceAllowed?: boolean;
  homeServiceRequiresVerification?: boolean;
  homeServiceCode?: string;
};

export type ServicesTrustedContact = {
  id: number;
  name: string;
  phone: string;
  relationship?: string | null;
};

function normalizeEligibility(raw: any): ServicesSafetyEligibility {
  if (raw && typeof raw.eligible === "boolean") return raw as ServicesSafetyEligibility;
  const customer = raw?.customer ?? {};
  const home = customer.homeService ?? {};
  const canConfirm = customer.canConfirmInPerson === true;
  const phoneOk = customer.isPhoneVerified === true;
  const kycOk =
    home.identityApproved === true
    || ["approved", "verified"].includes(String(customer.kycStatus || "").toLowerCase());
  const reasons: string[] = Array.isArray(customer.reasons) ? customer.reasons : [];
  // Prefer explicit homeService payload when present.
  const homeServiceAllowed =
    typeof home.allowed === "boolean" ? home.allowed : kycOk;
  return {
    eligible: canConfirm,
    phoneVerified: phoneOk,
    kycVerified: kycOk,
    identityVerified: kycOk,
    requiresPhone: !phoneOk,
    requiresKyc: !kycOk,
    reasons,
    homeServiceAllowed,
    homeServiceRequiresVerification: home.requiresVerification === true,
    homeServiceCode: home.code,
    message: canConfirm
      ? undefined
      : reasons[0] || "Complete identity and phone verification to book services.",
  };
}

export async function fetchServicesSafetyEligibility(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/services/safety/eligibility`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const raw = await parseJson<any>(res, "Failed to load safety eligibility");
  return normalizeEligibility(raw);
}

export async function verifyServicesStartPin(
  bookingId: number,
  pin: string,
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/services/bookings/${bookingId}/verify-start-pin`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ pin }),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean }>(res, "Start PIN verification failed");
}

export async function verifyServicesEndPin(
  bookingId: number,
  pin: string,
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/services/bookings/${bookingId}/verify-end-pin`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ pin }),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean }>(res, "End PIN verification failed");
}

export async function recoverServicesBookingPin(
  bookingId: number,
  body: { reason?: string } = {},
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/services/bookings/${bookingId}/pin-recovery`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean; message?: string }>(res, "PIN recovery failed");
}

export async function reportServicesIncident(
  body: {
    bookingId?: number;
    type?: string;
    severity?: string;
    description: string;
  },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/services/incidents`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ incident: { id: number } }>(res, "Could not submit incident");
}

export async function requestServicesEmergency(
  body: {
    bookingId?: number;
    message?: string;
    shareLocation?: boolean;
    latitude?: number | null;
    longitude?: number | null;
  },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/services/safety/emergency`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean; requestId?: number }>(res, "Could not submit emergency request");
}

export async function fetchServicesTrustedContacts(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/services/safety/trusted-contacts`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ contacts?: ServicesTrustedContact[] } | ServicesTrustedContact[]>(
    res,
    "Failed to load trusted contacts",
  );
  return Array.isArray(data) ? data : data.contacts ?? [];
}

export async function addServicesTrustedContact(
  body: { name: string; phone: string; relationship?: string },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/services/safety/trusted-contacts`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ contact: ServicesTrustedContact }>(res, "Could not add trusted contact");
}

export async function upsertServicesLiveLocation(
  bookingId: number,
  body: { lat: number; lng: number },
  opts: AuthOpts = {},
) {
  const res = await fetch(`${getApiBase()}/services/bookings/${bookingId}/live-location`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{
    session: {
      id: number;
      bookingId: number;
      startedAt: string;
      lastLat: number | null;
      lastLng: number | null;
    };
  }>(res, "Could not share live location");
}

export async function endServicesLiveLocation(bookingId: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/services/bookings/${bookingId}/live-location`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean; ended: number }>(res, "Could not end live location");
}
