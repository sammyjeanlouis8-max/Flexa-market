/**
 * Mobile REST client for Séduire Beauty — DigitalOcean API (same as website).
 */
import { getApiBase } from "./api";

/**
 * Hide QA / E2E seed salons from public Accueil / Discover / Favorites.
 * Owner "my-businesses" and admin screens keep full lists.
 */
export function isBeautyQaFixture(input: {
  name?: string | null;
  slug?: string | null;
  description?: string | null;
}): boolean {
  const name = String(input.name ?? "").trim();
  const slug = String(input.slug ?? "").trim();
  const desc = String(input.description ?? "").trim();
  const blob = `${name}\n${slug}\n${desc}`;
  if (/^QA-ISO-[0-9]+(?:\s|$)/i.test(name)) return true;
  if (/^QA[-_\s]/i.test(name)) return true;
  if (/^E2E\b/i.test(name)) return true;
  if (/^e2e[-_]/i.test(slug)) return true;
  if (/\bQA[-_]?ISO\b/i.test(blob)) return true;
  if (/\bE2E\s+(test|beauty|salon|barber)/i.test(blob)) return true;
  if (/\b(delete after QA|isolated QA)\b/i.test(desc)) return true;
  return false;
}

export function bookableServices(business: BeautyBusiness | null): BeautyService[] {
  return (business?.services ?? []).filter((s) =>
    s.status === "active" && (!s.reviewStatus || s.reviewStatus === "approved")
  );
}

export type BeautyService = {
  reviewStatus?: string;
  id: number;
  businessId: number;
  categoryId?: number | null;
  categorySlug?: string | null;
  subcategorySlug?: string | null;
  name: string;
  description: string;
  imageUrl?: string | null;
  imageUrls?: string[];
  variations?: Array<{
    id: string;
    name: string;
    priceMinor: number;
    durationMinutes: number;
  }>;
  acceptedPaymentModes?: string[];
  sourceLanguage?: string;
  priceType: string;
  priceMinor: number;
  price: number;
  currency: string;
  durationMinutes: number;
  prepMinutes?: number;
  cleanupMinutes?: number;
  serviceLocation: string;
  travelFeeMinor?: number;
  travelFee?: number;
  depositRequired?: boolean;
  depositMinor?: number;
  depositType?: string;
  preparationInstructions?: string;
  cancellationPolicy?: string;
  status: string;
  sortOrder?: number;
};

export type BeautyProfessional = {
  id: number;
  businessId: number;
  fullName: string;
  photoUrl?: string | null;
  biography?: string;
  yearsExperience?: number;
  specializations?: string[];
  certifications?: string[];
  role?: string;
  isActive?: boolean;
  avgRating?: number;
  ratingCount?: number;
  userId?: number | null;
};

export type BeautyBusiness = {
  id: number;
  ownerId?: number;
  businessType: string;
  name: string;
  slug?: string;
  description: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  country: string;
  region?: string | null;
  city: string;
  streetAddress?: string | null;
  publicAddress?: string | null;
  showPublicAddress?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string;
  serviceLocationMode?: string;
  homeServiceAvailable?: boolean;
  serviceRadiusKm?: number;
  travelFee?: number;
  currency: string;
  status: string;
  reviewStatus?: string;
  underReview?: boolean;
  reviewSubmittedAt?: string | null;
  autoApproveAt?: string | null;
  rejectionReason?: string | null;
  identityStatus?: string;
  identityVerifiedBadge?: boolean;
  featured?: boolean;
  vacationMode?: boolean;
  temporarilyClosed?: boolean;
  bookingLeadMinutes?: number;
  avgRating?: number;
  ratingCount?: number;
  profileViews?: number;
  openNow?: boolean;
  distanceKm?: number | null;
  hours?: Array<{
    weekday: number;
    isClosed: boolean;
    openTime: string;
    closeTime: string;
    breakStart?: string | null;
    breakEnd?: string | null;
  }>;
  services?: BeautyService[];
  professionals?: BeautyProfessional[];
  categories?: Array<{ id: number; slug: string; nameEn: string; kind: string }>;
  onboardingStep?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type BeautyAppointment = {
  id: number;
  businessId: number;
  customerId: number;
  professionalId?: number | null;
  serviceId: number;
  status: string;
  paymentStatus?: string;
  serviceLocation?: string;
  startsAt: string;
  endsAt: string;
  timezone?: string;
  serviceNameSnapshot?: string;
  durationMinutesSnapshot?: number;
  priceMinorSnapshot?: number;
  currency: string;
  totalMinor?: number;
  total: number;
  customerName?: string | null;
  customerPhone?: string | null;
  customerNotes?: string;
  customerAddress?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type BeautyCenterStats = {
  todayAppointments?: number;
  pendingConfirmation?: number;
  completedAllTime?: number;
  revenueMinor?: number;
  revenue?: number;
  activeServices?: number;
  activeProfessionals?: number;
  avgRating?: number;
  ratingCount?: number;
  profileViews?: number;
};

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
    const err = new Error((data as { error?: string }).error || fallback) as Error & {
      code?: string;
      status?: number;
      body?: unknown;
    };
    err.code = (data as { code?: string }).code;
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data as T;
}

export function formatBeautyMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `$${Number(amount).toFixed(2)}`;
  }
}

/** Format appointment times in the salon business timezone (not device-local alone). */
export function formatBeautyTime(
  isoDate: string,
  timezone: string | null | undefined,
  locale?: string,
  opts?: { dateStyle?: "short" | "medium"; timeStyle?: "short" | "medium" },
): string {
  const tz = timezone && String(timezone).trim() ? String(timezone) : undefined;
  try {
    return new Intl.DateTimeFormat(locale || undefined, {
      timeZone: tz,
      dateStyle: opts?.dateStyle,
      timeStyle: opts?.timeStyle ?? "short",
      hour: opts?.timeStyle ? undefined : "2-digit",
      minute: opts?.timeStyle ? undefined : "2-digit",
    }).format(new Date(isoDate));
  } catch {
    try {
      return new Date(isoDate).toLocaleString(locale || undefined, {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return isoDate;
    }
  }
}

export function formatBeautyDateTime(
  isoDate: string,
  timezone: string | null | undefined,
  locale?: string,
): string {
  return formatBeautyTime(isoDate, timezone, locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function beautyStatusLabel(status: string): string {
  return String(status || "").replace(/_/g, " ");
}

export async function fetchBeautyLaunch(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/beauty/launch`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    native: boolean;
    publicLaunch: boolean;
    access: string;
    privacyNotice?: string;
    platformFees?: { commission: number; registrationFee?: number; monthlySubscription?: number };
  }>(res, "Launch config failed");
}

export async function fetchBeautyCategories(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/beauty/categories`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ categories?: Array<Record<string, unknown>> }>(res, "Failed to load categories");
  return data.categories ?? [];
}

export async function fetchBeautyBusinesses(
  params: {
    q?: string;
    country?: string;
    /** Super Admin / staff: browse every market (API requires auth staff). */
    allCountries?: boolean;
    city?: string;
    businessType?: string;
    categorySlug?: string;
    openNow?: boolean;
    homeService?: boolean;
    featured?: boolean;
    minRating?: number;
    maxPriceMinor?: number;
    nearby?: boolean;
    radiusKm?: number;
    lat?: number;
    lng?: number;
    sortBy?: "rating" | "distance" | "name" | "newest" | "price";
    limit?: number;
    offset?: number;
  },
  opts: AuthOpts,
): Promise<BeautyBusiness[]> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.allCountries) qs.set("allCountries", "1");
  else if (params.country) qs.set("country", params.country);
  if (params.city) qs.set("city", params.city);
  if (params.businessType) qs.set("businessType", params.businessType);
  if (params.categorySlug) qs.set("categorySlug", params.categorySlug);
  if (params.openNow) qs.set("openNow", "1");
  if (params.homeService) qs.set("homeService", "1");
  if (params.featured) qs.set("featured", "1");
  if (params.minRating != null) qs.set("minRating", String(params.minRating));
  if (params.maxPriceMinor != null) qs.set("maxPriceMinor", String(params.maxPriceMinor));
  if (params.nearby) qs.set("nearby", "1");
  if (params.radiusKm != null) qs.set("radiusKm", String(params.radiusKm));
  if (params.lat != null) qs.set("lat", String(params.lat));
  if (params.lng != null) qs.set("lng", String(params.lng));
  if (params.sortBy) qs.set("sortBy", params.sortBy);
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.offset != null) qs.set("offset", String(params.offset));
  const res = await fetch(`${getApiBase()}/beauty/businesses?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: BeautyBusiness[] }>(res, "Failed to load beauty businesses");
  return (data.businesses ?? []).filter((b) => !isBeautyQaFixture(b));
}

export async function fetchBeautyService(
  id: number,
  opts: AuthOpts,
): Promise<{
  service: BeautyService;
  business: BeautyBusiness;
  professionals: BeautyProfessional[];
}> {
  const res = await fetch(`${getApiBase()}/beauty/services/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson(res, "Service not found");
}

export async function fetchBeautyBusiness(id: number, opts: AuthOpts & { country?: string | null }): Promise<BeautyBusiness> {
  const qs = new URLSearchParams();
  if (opts.country) qs.set("country", opts.country);
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`${getApiBase()}/beauty/businesses/${id}${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ business: BeautyBusiness }>(res, "Business not found");
  return data.business;
}

export async function fetchBeautyAvailability(
  params: {
    businessId: number;
    serviceId: number;
    date: string;
    professionalId?: number | null;
    serviceLocation?: string;
    travelMinutes?: number;
  },
  opts: AuthOpts,
) {
  const qs = new URLSearchParams();
  qs.set("businessId", String(params.businessId));
  qs.set("serviceId", String(params.serviceId));
  qs.set("date", params.date);
  if (params.professionalId != null) qs.set("professionalId", String(params.professionalId));
  if (params.serviceLocation) qs.set("serviceLocation", params.serviceLocation);
  if (params.travelMinutes != null) qs.set("travelMinutes", String(params.travelMinutes));
  const res = await fetch(`${getApiBase()}/beauty/availability?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    date: string;
    timezone: string;
    slots: string[];
    byProfessional?: Array<{ professionalId: number | null; slots: string[] }>;
    service?: BeautyService;
    reason?: string;
  }>(res, "Failed to load availability");
}

export async function createBeautyBusiness(body: Record<string, unknown>, opts: AuthOpts): Promise<BeautyBusiness> {
  const res = await fetch(`${getApiBase()}/beauty/businesses`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ business: BeautyBusiness }>(res, "Could not create business");
  return data.business;
}

export async function fetchMyBeautyBusinesses(opts: AuthOpts): Promise<BeautyBusiness[]> {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: BeautyBusiness[] }>(res, "Failed to load your businesses");
  return data.businesses ?? [];
}

export async function fetchMyBeautyBusiness(id: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    business: BeautyBusiness;
    hours?: Array<Record<string, unknown>>;
    services?: BeautyService[];
    professionals?: BeautyProfessional[];
    portfolio?: Array<Record<string, unknown>>;
  }>(res, "Business not found");
}

export async function updateMyBeautyBusiness(
  id: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<BeautyBusiness> {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ business: BeautyBusiness }>(res, "Could not update business");
  return data.business;
}

export async function createBeautyService(
  businessId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<BeautyService> {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/services`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ service: BeautyService }>(res, "Could not create service");
  return data.service;
}

export async function updateBeautyService(
  businessId: number,
  serviceId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<BeautyService> {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/services/${serviceId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ service: BeautyService }>(res, "Could not update service");
  return data.service;
}

export async function createBeautyProfessional(
  businessId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<BeautyProfessional> {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/professionals`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ professional: BeautyProfessional }>(res, "Could not add professional");
  return data.professional;
}

export async function updateBeautyProfessional(
  businessId: number,
  proId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<BeautyProfessional> {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/professionals/${proId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ professional: BeautyProfessional }>(res, "Could not update professional");
  return data.professional;
}

export async function createBeautyPortfolioItem(
  businessId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/portfolio`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ item: Record<string, unknown> }>(res, "Could not publish portfolio item");
}

export async function deleteBeautyPortfolioItem(
  businessId: number,
  itemId: number,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/portfolio/${itemId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean }>(res, "Could not delete portfolio item");
}

export async function createBeautyAppointment(
  body: {
    businessId: number;
    serviceId: number;
    startsAt: string;
    professionalId?: number | null;
    serviceLocation?: string;
    customerName?: string;
    customerPhone?: string;
    customerNotes?: string;
    customerAddress?: string;
    customerAddressInstructions?: string;
    paymentMode?: "full" | "deposit" | "pay_at_location";
    idempotencyKey?: string;
  },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/beauty/appointments`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{
    appointment: BeautyAppointment;
    payment?: { clientSecret?: string | null; paymentIntentId?: string | null; message?: string; mode?: string };
    deduped?: boolean;
  }>(res, "Could not book appointment");
}

export async function payBeautyAppointment(
  id: number,
  opts: AuthOpts,
  body?: { mode?: string; idempotencyKey?: string },
) {
  const res = await fetch(`${getApiBase()}/beauty/appointments/${id}/pay`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body ?? {}),
    signal: opts.signal,
  });
  return parseJson<{
    payment: {
      clientSecret?: string | null;
      paymentIntentId?: string | null;
      mode?: string;
      amountMinor?: number;
    };
  }>(res, "Payment failed");
}

export async function verifyBeautyAppointmentPayment(
  id: number,
  opts: AuthOpts,
): Promise<{
  appointment: BeautyAppointment | null;
  paymentStatus?: string;
  status?: string;
  reconciled?: boolean;
}> {
  const res = await fetch(`${getApiBase()}/beauty/appointments/${id}/verify-payment`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({}),
    signal: opts.signal,
  });
  return parseJson(res, "Could not verify payment");
}

export async function fetchBeautyAppointment(id: number, opts: AuthOpts): Promise<BeautyAppointment> {
  const res = await fetch(`${getApiBase()}/beauty/appointments/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ appointment: BeautyAppointment }>(res, "Appointment not found");
  return data.appointment;
}

export async function fetchBeautyPortfolio(
  businessId: number,
  opts: AuthOpts = {},
): Promise<Array<{ id: number; mediaUrl?: string | null; title?: string | null; caption?: string | null }>> {
  const res = await fetch(`${getApiBase()}/beauty/businesses/${businessId}/portfolio`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ items?: Array<Record<string, unknown>> }>(res, "Failed to load portfolio");
  return (data.items ?? []).map((item) => ({
    id: Number(item.id),
    mediaUrl: (item.mediaUrl as string | null | undefined) ?? null,
    title: (item.title as string | null | undefined) ?? null,
    caption: (item.caption as string | null | undefined) ?? null,
  }));
}

export async function fetchBeautyReviews(
  businessId: number,
  opts: AuthOpts = {},
): Promise<
  Array<{
    id: number;
    overallRating: number;
    comment?: string;
    ownerReply?: string | null;
    userId?: number | null;
  }>
> {
  const res = await fetch(`${getApiBase()}/beauty/businesses/${businessId}/reviews?limit=20`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ reviews?: Array<Record<string, unknown>> }>(res, "Failed to load reviews");
  return (data.reviews ?? []).map((r) => ({
    id: Number(r.id),
    overallRating: Number(r.overallRating) || 0,
    comment: typeof r.comment === "string" ? r.comment : "",
    ownerReply: (r.ownerReply as string | null | undefined) ?? null,
    userId:
      r.userId != null
        ? Number(r.userId)
        : r.user_id != null
          ? Number(r.user_id)
          : null,
  }));
}

export async function replyToBeautyReview(
  reviewId: number,
  opts: AuthOpts,
  body: { reply: string },
) {
  const res = await fetch(`${getApiBase()}/beauty/reviews/${reviewId}/reply`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ review: { id: number } }>(res, "Could not reply");
}

export async function startBeautyConversation(
  body: {
    businessId: number;
    serviceId?: number;
    professionalId?: number;
    appointmentId?: number;
    message?: string;
    serviceLocation?: string | null;
  },
  opts: AuthOpts,
): Promise<{ id: number; cardInserted?: boolean }> {
  const res = await fetch(`${getApiBase()}/beauty/conversations`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson(res, "Could not start conversation");
}

export async function fetchMyBeautyAppointments(opts: AuthOpts): Promise<BeautyAppointment[]> {
  const res = await fetch(`${getApiBase()}/beauty/my-appointments`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ appointments?: BeautyAppointment[] }>(res, "Failed to load appointments");
  return data.appointments ?? [];
}

export async function cancelBeautyAppointment(
  id: number,
  opts: AuthOpts,
  reason?: string,
): Promise<BeautyAppointment> {
  const res = await fetch(`${getApiBase()}/beauty/appointments/${id}/cancel`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ reason }),
    signal: opts.signal,
  });
  const data = await parseJson<{ appointment: BeautyAppointment }>(res, "Could not cancel appointment");
  return data.appointment;
}

export async function fetchBeautyCenterOverview(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/center/${businessId}/overview`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ business: BeautyBusiness; stats: BeautyCenterStats }>(res, "Center not found");
}

export async function fetchBeautyCenterAppointments(
  businessId: number,
  opts: AuthOpts,
  params?: { status?: string; professionalId?: number; limit?: number },
): Promise<BeautyAppointment[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.professionalId != null) qs.set("professionalId", String(params.professionalId));
  if (params?.limit != null) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${getApiBase()}/beauty/center/${businessId}/appointments${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ appointments?: BeautyAppointment[] }>(res, "Failed to load appointments");
  return data.appointments ?? [];
}

export async function fetchBeautyCenterCalendar(
  businessId: number,
  from: string,
  to: string,
  opts: AuthOpts,
  professionalId?: number,
) {
  const qs = new URLSearchParams({ from, to });
  if (professionalId != null) qs.set("professionalId", String(professionalId));
  const res = await fetch(`${getApiBase()}/beauty/center/${businessId}/calendar?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    appointments: BeautyAppointment[];
    blocks: Array<Record<string, unknown>>;
  }>(res, "Failed to load calendar");
}

export async function patchBeautyAppointmentStatus(
  id: number,
  status: string,
  opts: AuthOpts,
  extra?: { reason?: string; note?: string },
): Promise<BeautyAppointment> {
  const res = await fetch(`${getApiBase()}/beauty/appointments/${id}/status`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({ status, ...extra }),
    signal: opts.signal,
  });
  const data = await parseJson<{ appointment: BeautyAppointment }>(res, "Could not update appointment");
  return data.appointment;
}

/* ─── Owner soft-delete / lifecycle ─────────────────────────────────────── */

export async function deleteBeautyService(
  businessId: number,
  serviceId: number,
  opts: AuthOpts,
): Promise<BeautyService> {
  return updateBeautyService(businessId, serviceId, { status: "deleted" }, opts);
}

export async function publishBeautyService(
  businessId: number,
  serviceId: number,
  opts: AuthOpts,
): Promise<BeautyService> {
  return updateBeautyService(businessId, serviceId, { status: "active" }, opts);
}

export async function unpublishBeautyService(
  businessId: number,
  serviceId: number,
  opts: AuthOpts,
): Promise<BeautyService> {
  return updateBeautyService(businessId, serviceId, { status: "inactive" }, opts);
}

export async function deleteBeautyProfessional(
  businessId: number,
  proId: number,
  opts: AuthOpts,
): Promise<BeautyProfessional> {
  return updateBeautyProfessional(businessId, proId, { isActive: false, status: "deleted" }, opts);
}

/* ─── Admin ─────────────────────────────────────────────────────────────── */

export async function fetchBeautyAdminOverview(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/admin/overview`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson(res, "Failed to load beauty admin overview");
}

export async function fetchBeautyAdminBusinesses(opts: AuthOpts, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${getApiBase()}/beauty/admin/businesses${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: BeautyBusiness[] }>(res, "Failed to load businesses");
  return data.businesses ?? [];
}

export async function decideBeautyBusiness(
  id: number,
  body: { decision: string; notes?: string },
  opts: AuthOpts,
): Promise<BeautyBusiness> {
  const res = await fetch(`${getApiBase()}/beauty/admin/businesses/${id}/decide`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ business: BeautyBusiness }>(res, "Decision failed");
  return data.business;
}

export async function fetchBeautyAdminReports(opts: AuthOpts, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${getApiBase()}/beauty/admin/reports${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ reports?: unknown[] }>(res, "Failed to load reports");
  return data.reports ?? [];
}

export async function fetchBeautyAdminAudit(opts: AuthOpts, businessId?: number) {
  const qs = businessId != null ? `?businessId=${businessId}` : "";
  const res = await fetch(`${getApiBase()}/beauty/admin/audit${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ logs?: unknown[] }>(res, "Failed to load audit");
  return data.logs ?? [];
}

export async function rescheduleBeautyAppointment(
  id: number,
  opts: AuthOpts,
  body: { startsAt: string; professionalId?: number | null },
): Promise<BeautyAppointment> {
  const res = await fetch(`${getApiBase()}/beauty/appointments/${id}/reschedule`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ appointment: BeautyAppointment }>(res, "Could not reschedule");
  return data.appointment;
}

export async function submitBeautyReview(
  appointmentId: number,
  opts: AuthOpts,
  body: { overallRating: number; comment?: string },
) {
  const res = await fetch(`${getApiBase()}/beauty/appointments/${appointmentId}/review`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ review: { id: number } }>(res, "Could not submit review");
  return data.review;
}

export async function fetchBeautyFavorites(opts: AuthOpts = {}): Promise<BeautyBusiness[]> {
  const res = await fetch(`${getApiBase()}/beauty/favorites`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: BeautyBusiness[] }>(res, "Failed to load favorites");
  return (data.businesses ?? []).filter((b) => !isBeautyQaFixture(b));
}

export async function addBeautyFavorite(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/favorites/businesses/${businessId}`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  await parseJson(res, "Could not save favorite");
}

export async function removeBeautyFavorite(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/favorites/businesses/${businessId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  await parseJson(res, "Could not remove favorite");
}

export async function fetchBeautyCenterRevenue(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/center/${businessId}/revenue`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    currency: string;
    total: number;
    series?: Array<{ day: string; total: number; count: number }>;
  }>(res, "Failed to load revenue");
}

export async function fetchBeautyBusinessIdentity(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/identity`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    identityStatus: string;
    identityRejectionReason?: string | null;
    notice?: string;
    canReusePriorIdentity?: boolean;
    priorIdentity?: { ok: boolean; source: string | null };
  }>(res, "Failed to load identity");
}

export async function reuseBeautyPriorIdentity(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/my-businesses/${businessId}/identity`, {
    method: "POST",
    headers: {
      ...headers(opts.token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reuseMarketKyc: true,
      privacyAccepted: true,
      privacyNoticeAccepted: true,
    }),
    signal: opts.signal,
  });
  return parseJson<{
    identity?: { status?: string };
    priorIdentity?: { ok: boolean; source: string | null };
  }>(res, "Failed to reuse verified identity");
}

export async function fetchBeautyAdminIdentityPending(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/admin/identity/pending`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ submissions?: Array<Record<string, unknown>> }>(
    res,
    "Failed to load identity queue",
  );
  return data.submissions ?? [];
}

export async function fetchBeautyAdminCategories(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/admin/categories`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ categories?: unknown[] }>(res, "Failed to load categories");
  return data.categories ?? [];
}

export async function fetchBeautyAdminCountries(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/beauty/admin/countries`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ countries?: unknown[] }>(res, "Failed to load countries");
  return data.countries ?? [];
}
