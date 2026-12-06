/**
 * Flexa Services Safety API client.
 * Paths and response normalizers match the landed servicesSafety routes.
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
  /** Raw API payload for advanced screens */
  raw?: unknown;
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
  body?: string;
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
  serviceName?: string | null;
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

function normalizeEligibility(raw: any): ServicesSafetyEligibility {
  if (raw && typeof raw.eligible === "boolean") {
    return raw as ServicesSafetyEligibility;
  }
  const customer = raw?.customer ?? {};
  const canConfirm = customer.canConfirmInPerson === true;
  const phoneOk = customer.isPhoneVerified === true;
  const kycOk = String(customer.kycStatus || "").toLowerCase() === "approved"
    || String(customer.kycStatus || "").toLowerCase() === "verified";
  const reasons: string[] = Array.isArray(customer.reasons) ? customer.reasons : [];
  return {
    eligible: canConfirm,
    phoneVerified: phoneOk,
    kycVerified: kycOk,
    identityVerified: kycOk,
    requiresPhone: !phoneOk,
    requiresKyc: !kycOk,
    reasons,
    message: canConfirm
      ? undefined
      : reasons[0] || "Complete identity and phone verification to book services.",
    raw,
  };
}

function mapLiveBooking(row: any): ServicesLiveBooking {
  const startsAt = row.startsAt || row.scheduledAt || null;
  const expectedEnd = row.expectedEndAt || row.endsAt || null;
  const overdue = expectedEnd
    ? new Date(expectedEnd).getTime() < Date.now()
      && !["completed", "cancelled"].includes(String(row.status || ""))
    : !!row.overdue;
  const elapsedMinutes = row.elapsedMinutes != null
    ? Number(row.elapsedMinutes)
    : startsAt
      ? Math.max(0, Math.round((Date.now() - new Date(startsAt).getTime()) / 60000))
      : null;

  return {
    id: row.id,
    ref: row.ref || row.bookingRef,
    bookingRef: row.bookingRef,
    category: row.category || row.serviceName || row.serviceNameSnapshot,
    categorySlug: row.categorySlug,
    status: row.status,
    customerName: row.customerName ?? null,
    customerId: row.customerId ?? null,
    professionalName: row.professionalName ?? null,
    professionalId: row.professionalId ?? null,
    businessName: row.businessName ?? row.business?.name ?? null,
    businessId: row.businessId ?? row.business?.id ?? null,
    serviceName: row.serviceName || row.serviceNameSnapshot,
    startsAt,
    endsAt: row.endsAt ?? null,
    scheduledAt: row.scheduledAt ?? startsAt,
    locationAuthorized: row.locationAuthorized ?? row.serviceLocation === "at_customer",
    locationLabel: row.locationLabel || row.serviceLocation || null,
    city: row.city ?? null,
    country: row.country ?? null,
    customerVerified: !!(row.customerVerified || row.customerVerifiedAtBooking),
    professionalVerified: !!(row.professionalVerified || row.professionalVerifiedAtBooking),
    phoneVerified: !!row.phoneVerified,
    kycVerified: !!(row.kycVerified || row.customerKycRequired === false || row.customerVerifiedAtBooking),
    startPinVerified: !!(row.startPinVerified || row.pins?.some?.((p: any) => p.pinType === "start" && p.usedAt)),
    endPinVerified: !!(row.endPinVerified || row.pins?.some?.((p: any) => p.pinType === "end" && p.usedAt)),
    elapsedMinutes,
    overdue,
    incidents: row.incidents,
    alerts: (row.alerts || []).map((a: any) => ({
      ...a,
      message: a.message || a.body,
    })),
    history: Array.isArray(row.history)
      ? row.history.map((h: any) => ({
          at: h.at || h.createdAt,
          status: h.status || h.toStatus || h.fromStatus || "",
          note: h.note,
        }))
      : undefined,
  };
}

/* ─── Eligibility ───────────────────────────────────────────────────────── */

export async function fetchServicesSafetyEligibility(): Promise<ServicesSafetyEligibility> {
  const res = await fetch("/api/services/safety/eligibility", { headers: authHeaders() });
  const raw = await parseJson<any>(res, "Failed to load safety eligibility");
  return normalizeEligibility(raw);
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
  const res = await fetch("/api/services/safety/trusted-contacts", { headers: authHeaders() });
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
  const res = await fetch("/api/services/safety/trusted-contacts", {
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
  if (params?.status && params.status !== "overdue") qs.set("status", params.status);
  if (params?.q) qs.set("q", params.q);
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`/api/services/admin/live-monitoring${suffix}`, {
    headers: authHeaders(),
  });
  const raw = await parseJson<any>(res, "Failed to load live monitoring");
  const counts = raw.counts || raw.summary || {};
  const bookings = (raw.bookings || []).map(mapLiveBooking);
  const active = (counts.confirmed || 0)
    + (counts.onTheWay || 0)
    + (counts.arrived || 0)
    + (counts.inProgress || 0);
  return {
    summary: {
      active: counts.active ?? active,
      pending: counts.pending ?? counts.requested ?? 0,
      requested: counts.requested ?? 0,
      confirmed: counts.confirmed ?? 0,
      onTheWay: counts.onTheWay ?? 0,
      arrived: counts.arrived ?? 0,
      inProgress: counts.inProgress ?? 0,
      overdue: counts.overdue ?? bookings.filter((b: ServicesLiveBooking) => b.overdue).length,
      completed: counts.completed ?? 0,
      cancelled: counts.cancelled ?? 0,
      disputed: counts.disputed ?? 0,
      safetyAlerts: counts.safetyAlerts ?? counts.openAlerts ?? (raw.alerts || []).length,
    },
    bookings,
    alerts: raw.alerts || [],
    updatedAt: raw.updatedAt,
  };
}

export async function fetchServicesLiveBookingDetail(
  bookingId: number,
): Promise<{ booking: ServicesLiveBooking }> {
  const res = await fetch(`/api/services/admin/live-monitoring/${bookingId}`, {
    headers: authHeaders(),
  });
  const raw = await parseJson<any>(res, "Failed to load booking detail");
  const booking = mapLiveBooking({
    ...(raw.booking || raw),
    business: raw.business,
    history: raw.history,
    alerts: raw.alerts,
    incidents: raw.incidents,
    pins: raw.pins,
  });
  return { booking };
}

export async function patchServicesSafetyAlert(
  alertId: number,
  body: { action: "acknowledge" | "escalate"; note?: string },
): Promise<{ alert: ServicesSafetyAlert }> {
  const status = body.action === "acknowledge" ? "acknowledged" : "escalated";
  const res = await fetch(`/api/services/admin/safety-alerts/${alertId}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify({ status, note: body.note }),
  });
  return parseJson(res, "Could not update safety alert");
}

/* ─── Live GPS session (customer / pro during active job) ───────────────── */

export async function upsertServicesLiveLocation(
  bookingId: number,
  body: { lat: number; lng: number },
): Promise<{
  session: {
    id: number;
    bookingId: number;
    startedAt: string;
    lastLat: number | null;
    lastLng: number | null;
  };
}> {
  const res = await fetch(`/api/services/bookings/${bookingId}/live-location`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not share live location");
}

export async function endServicesLiveLocation(bookingId: number): Promise<{ ok: boolean; ended: number }> {
  const res = await fetch(`/api/services/bookings/${bookingId}/live-location`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(res, "Could not end live location");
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
