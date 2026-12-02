/**
 * Flexa Services Safety API client.
 * Stable paths — UI can ship ahead of the sibling API implementation.
 */

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function parseJson<T>(res: Response, fallbackMsg: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const body = data as { error?: string; code?: string; message?: string };
    const err = new Error(body.error || body.message || fallbackMsg) as Error & {
      code?: string;
      status?: number;
    };
    err.code = body.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export type ServicesBookingStatus =
  | "requested"
  | "confirmed"
  | "on_the_way"
  | "arrived"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "disputed"
  | string;

export type ServicesSafetyEligibility = {
  eligible: boolean;
  kycVerified?: boolean;
  phoneVerified?: boolean;
  identityVerified?: boolean;
  reasons?: string[];
  message?: string;
  requiresKyc?: boolean;
  requiresPhone?: boolean;
};

export type ServicesTrustedContact = {
  id: number;
  name: string;
  phone: string;
  relationship?: string | null;
  createdAt?: string;
};

export type ServicesIncident = {
  id: number;
  bookingId?: number | null;
  type?: string;
  severity?: string;
  status?: string;
  description?: string;
  createdAt?: string;
};

export type ServicesSafetyAlert = {
  id: number;
  bookingId?: number | null;
  severity?: string;
  status?: string;
  title?: string;
  message?: string;
  acknowledgedAt?: string | null;
  escalatedAt?: string | null;
  createdAt?: string;
};

export type ServicesLiveBooking = {
  id: number;
  ref?: string;
  bookingRef?: string;
  category?: string;
  categorySlug?: string;
  status: ServicesBookingStatus;
  customerName?: string | null;
  customerId?: number | null;
  professionalName?: string | null;
  professionalId?: number | null;
  businessName?: string | null;
  businessId?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  scheduledAt?: string | null;
  locationAuthorized?: boolean;
  locationLabel?: string | null;
  city?: string | null;
  country?: string | null;
  customerVerified?: boolean;
  professionalVerified?: boolean;
  phoneVerified?: boolean;
  kycVerified?: boolean;
  startPinVerified?: boolean;
  endPinVerified?: boolean;
  elapsedMinutes?: number | null;
  overdue?: boolean;
  incidents?: ServicesIncident[];
  alerts?: ServicesSafetyAlert[];
  history?: Array<{ at: string; status: string; note?: string }>;
};

export type ServicesLiveMonitoringSummary = {
  active?: number;
  pending?: number;
  requested?: number;
  confirmed?: number;
  onTheWay?: number;
  arrived?: number;
  inProgress?: number;
  overdue?: number;
  completed?: number;
  cancelled?: number;
  disputed?: number;
  safetyAlerts?: number;
};

export type ServicesLiveMonitoringResponse = {
  summary?: ServicesLiveMonitoringSummary;
  bookings?: ServicesLiveBooking[];
  alerts?: ServicesSafetyAlert[];
  updatedAt?: string;
};

/* ─── Eligibility ───────────────────────────────────────────────────────── */

export async function fetchServicesSafetyEligibility(): Promise<ServicesSafetyEligibility> {
  const res = await fetch("/api/services/safety/eligibility", { headers: authHeaders() });
  return parseJson(res, "Failed to load safety eligibility");
}

/* ─── PIN verification ──────────────────────────────────────────────────── */

export async function verifyServicesStartPin(
  bookingId: number,
  pin: string,
): Promise<{ ok: boolean; booking?: ServicesLiveBooking }> {
  const res = await fetch(`/api/services/bookings/${bookingId}/verify-start-pin`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ pin }),
  });
  return parseJson(res, "Start PIN verification failed");
}

export async function verifyServicesEndPin(
  bookingId: number,
  pin: string,
): Promise<{ ok: boolean; booking?: ServicesLiveBooking }> {
  const res = await fetch(`/api/services/bookings/${bookingId}/verify-end-pin`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ pin }),
  });
  return parseJson(res, "End PIN verification failed");
}

export async function recoverServicesBookingPin(
  bookingId: number,
  body: { reason?: string } = {},
): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(`/api/services/bookings/${bookingId}/pin-recovery`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "PIN recovery failed");
}

/* ─── Incidents & emergency ─────────────────────────────────────────────── */

export async function reportServicesIncident(body: {
  bookingId?: number;
  type?: string;
  severity?: string;
  description: string;
  shareLocation?: boolean;
}): Promise<{ incident: ServicesIncident }> {
  const res = await fetch("/api/services/incidents", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not submit incident");
}

export async function requestServicesEmergency(body: {
  bookingId?: number;
  message?: string;
  shareLocation?: boolean;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<{ ok: boolean; requestId?: number }> {
  const res = await fetch("/api/services/safety/emergency", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not submit emergency request");
}

/* ─── Trusted contacts ──────────────────────────────────────────────────── */

export async function fetchServicesTrustedContacts(): Promise<ServicesTrustedContact[]> {
  const res = await fetch("/api/services/trusted-contacts", { headers: authHeaders() });
  const data = await parseJson<{ contacts?: ServicesTrustedContact[] } | ServicesTrustedContact[]>(
    res,
    "Failed to load trusted contacts",
  );
  return Array.isArray(data) ? data : data.contacts ?? [];
}

export async function addServicesTrustedContact(body: {
  name: string;
  phone: string;
  relationship?: string;
}): Promise<{ contact: ServicesTrustedContact }> {
  const res = await fetch("/api/services/trusted-contacts", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not add trusted contact");
}

/* ─── Admin live monitoring ─────────────────────────────────────────────── */

export async function fetchServicesLiveMonitoring(params?: {
  status?: string;
  q?: string;
}): Promise<ServicesLiveMonitoringResponse> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.q) qs.set("q", params.q);
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`/api/services/admin/live-monitoring${suffix}`, {
    headers: authHeaders(),
  });
  return parseJson(res, "Failed to load live monitoring");
}

export async function fetchServicesLiveBookingDetail(
  bookingId: number,
): Promise<{ booking: ServicesLiveBooking }> {
  const res = await fetch(`/api/services/admin/live-monitoring/${bookingId}`, {
    headers: authHeaders(),
  });
  return parseJson(res, "Failed to load booking detail");
}

export async function patchServicesSafetyAlert(
  alertId: number,
  body: { action: "acknowledge" | "escalate"; note?: string },
): Promise<{ alert: ServicesSafetyAlert }> {
  const res = await fetch(`/api/services/admin/safety-alerts/${alertId}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not update safety alert");
}

export function servicesLiveStatusLabel(status: string): string {
  return String(status || "").replace(/_/g, " ");
}

export function formatElapsed(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes)) return "—";
  if (minutes < 60) return `${Math.max(0, Math.round(minutes))}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
