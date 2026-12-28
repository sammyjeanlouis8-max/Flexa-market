/**
 * Mobile REST client for Flexa Services — DigitalOcean API (same as website).
 */
import { getApiBase } from "./api";

/** Known demo samples that must never appear on Accueil / Top rated. */
const SERVICES_DEMO_SAMPLE_NAMES = ["Delmas Plumbing Pro"] as const;

export function isServicesDemoSampleBusiness(input: {
  name?: string | null;
  slug?: string | null;
}): boolean {
  const name = String(input.name ?? "").trim().toLowerCase();
  if (SERVICES_DEMO_SAMPLE_NAMES.some((sample) => sample.toLowerCase() === name)) return true;
  if (/^QA-ISO-[0-9]+(?:\s|$)/i.test(String(input.name ?? "").trim())) return true;
  const slug = String(input.slug ?? "").trim().toLowerCase();
  if (slug === "delmas-plumbing-pro") return true;
  return false;
}

export type ServicesOffering = {
  id: number;
  businessId: number;
  categoryId?: number | null;
  name: string;
  description: string;
  imageUrl?: string | null;
  priceType: string;
  priceMinor: number;
  price: number;
  currency: string;
  /** book = choose fixed/hourly/starting; quote = request a quote */
  cta?: "book" | "quote";
  priceLabel?: string;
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

export type ServicesProfessional = {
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

export type ServicesBusiness = {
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
  autoApproveInMs?: number | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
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
  services?: ServicesOffering[];
  professionals?: ServicesProfessional[];
  categories?: Array<{ id: number; slug: string; nameEn: string; kind: string }>;
  onboardingStep?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type ServicesBooking = {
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

export type ServicesCenterStats = {
  todayBookings?: number;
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

export function formatServicesMoney(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `$${Number(amount).toFixed(2)}`;
  }
}

export function servicesStatusLabel(status: string): string {
  const s = String(status || "").toLowerCase();
  if (s === "under_review" || s === "submitted") return "under review";
  return s.replace(/_/g, " ");
}

export async function fetchServicesLaunch(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/services/launch`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    native: boolean;
    publicLaunch: boolean;
    access: string;
    privacyNotice?: string;
    platformFees?: { commission: number; registrationFee?: number; monthlySubscription?: number };
    businessTypes?: string[];
    deliveryMethods?: string[];
    subscription?: {
      freeTrialDays?: number;
      paymentGraceDays?: number;
      authorizedLaunchPromotionActive?: boolean;
      authorizedLaunchPromotionNote?: string;
    };
  }>(res, "Launch config failed");
}

export async function fetchServicesCategories(opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/services/categories`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ categories?: Array<Record<string, unknown>> }>(res, "Failed to load categories");
  return data.categories ?? [];
}

export async function fetchServicesBusinesses(
  params: {
    q?: string;
    country?: string;
    allCountries?: boolean;
    city?: string;
    businessType?: string;
    categorySlug?: string;
    domain?: "local" | "digital";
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
): Promise<ServicesBusiness[]> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.allCountries) qs.set("allCountries", "1");
  else if (params.country) qs.set("country", params.country);
  if (params.city) qs.set("city", params.city);
  if (params.businessType) qs.set("businessType", params.businessType);
  if (params.categorySlug) qs.set("categorySlug", params.categorySlug);
  if (params.domain) qs.set("domain", params.domain);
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
  const res = await fetch(`${getApiBase()}/services/businesses?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: ServicesBusiness[] }>(res, "Failed to load service providers");
  return (data.businesses ?? []).filter((b) => !isServicesDemoSampleBusiness(b));
}

function normalizeServicesBusiness(raw: ServicesBusiness & {
  offerings?: ServicesOffering[];
  staff?: ServicesProfessional[];
}): ServicesBusiness {
  return {
    ...raw,
    services: raw.services ?? raw.offerings ?? [],
    professionals: raw.professionals ?? raw.staff ?? [],
  };
}

export async function fetchServicesBusiness(
  id: number,
  opts: AuthOpts & { country?: string | null },
): Promise<ServicesBusiness> {
  const qs = new URLSearchParams();
  const country = String(opts.country || "").trim();
  if (country) {
    qs.set(
      "country",
      /^(usa|us|united states|united states of america)$/i.test(country) ? "United States" : country,
    );
  }
  const suffix = qs.toString() ? `?${qs}` : "";
  const res = await fetch(`${getApiBase()}/services/businesses/${id}${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ business: ServicesBusiness & {
    offerings?: ServicesOffering[];
    staff?: ServicesProfessional[];
  } }>(res, "Business not found");
  return normalizeServicesBusiness(data.business);
}

export async function startServicesConversation(
  body: {
    businessId: number;
    offeringId?: number | null;
    serviceId?: number | null;
    serviceLocation?: string | null;
  },
  opts: AuthOpts,
): Promise<{ id: number }> {
  const res = await fetch(`${getApiBase()}/services/conversations`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({
      businessId: body.businessId,
      offeringId: body.offeringId ?? body.serviceId ?? undefined,
      serviceLocation: body.serviceLocation ?? undefined,
    }),
  });
  return parseJson(res, "Could not start conversation");
}

export async function fetchServicesAvailability(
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
  const res = await fetch(`${getApiBase()}/services/availability?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    date: string;
    timezone: string;
    slots: string[];
    byProfessional?: Array<{ professionalId: number | null; slots: string[] }>;
    service?: ServicesOffering;
    reason?: string;
  }>(res, "Failed to load availability");
}

export async function createServicesBusiness(
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<ServicesBusiness & { priorIdentityReused?: boolean; priorIdentitySource?: string | null }> {
  const res = await fetch(`${getApiBase()}/services/businesses`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{
    business: ServicesBusiness;
    priorIdentityReused?: boolean;
    priorIdentitySource?: string | null;
  }>(res, "Could not create business");
  return {
    ...data.business,
    priorIdentityReused: !!data.priorIdentityReused,
    priorIdentitySource: data.priorIdentitySource ?? null,
  };
}

/** Street-address typeahead (shared Photon / Haiti provider used by wholesale + autoparts). */
export async function searchServicesBusinessAddresses(
  query: string,
  country: string,
  opts: AuthOpts & { signal?: AbortSignal } = {},
): Promise<Array<{ id: string; label: string; country: string }>> {
  const qs = new URLSearchParams({ q: query, country });
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/address-search?${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return [];
  return Array.isArray(data.results) ? data.results.slice(0, 5) : [];
}

export async function resolveServicesBusinessAddress(
  id: string,
  country: string,
  opts: AuthOpts = {},
): Promise<{
  address?: string;
  postalCode?: string;
  city?: string;
  region?: string;
  latitude?: number | null;
  longitude?: number | null;
  country?: string;
} | null> {
  const qs = new URLSearchParams({ id, country });
  const res = await fetch(`${getApiBase()}/wholesale/warehouses/address-resolve?${qs}`, {
    headers: headers(opts.token),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return data.details ?? null;
}

export async function fetchMyServicesBusinesses(opts: AuthOpts): Promise<ServicesBusiness[]> {
  const res = await fetch(`${getApiBase()}/services/my-businesses`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: ServicesBusiness[] }>(res, "Failed to load your businesses");
  return data.businesses ?? [];
}

export async function fetchMyServicesBusiness(id: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    business: ServicesBusiness;
    hours?: Array<Record<string, unknown>>;
    services?: ServicesOffering[];
    professionals?: ServicesProfessional[];
    portfolio?: Array<Record<string, unknown>>;
  }>(res, "Business not found");
}

export async function updateMyServicesBusiness(
  id: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<ServicesBusiness> {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${id}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ business: ServicesBusiness }>(res, "Could not update business");
  return data.business;
}

export async function createServicesOffering(
  businessId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<ServicesOffering> {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/${body.categorySlug ? "offerings" : "services"}`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ service: ServicesOffering }>(res, "Could not create service");
  return data.service;
}

export async function updateServicesOffering(
  businessId: number,
  serviceId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<ServicesOffering> {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/services/${serviceId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ service: ServicesOffering }>(res, "Could not update service");
  return data.service;
}

export async function createServicesProfessional(
  businessId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<ServicesProfessional> {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/professionals`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ professional: ServicesProfessional }>(res, "Could not add professional");
  return data.professional;
}

export async function updateServicesProfessional(
  businessId: number,
  proId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
): Promise<ServicesProfessional> {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/professionals/${proId}`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ professional: ServicesProfessional }>(res, "Could not update professional");
  return data.professional;
}

export async function createServicesPortfolioItem(
  businessId: number,
  body: Record<string, unknown>,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/portfolio`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ item: Record<string, unknown> }>(res, "Could not publish portfolio item");
}

export async function deleteServicesPortfolioItem(
  businessId: number,
  itemId: number,
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/portfolio/${itemId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ ok: boolean }>(res, "Could not delete portfolio item");
}

export async function createServicesBooking(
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
  const res = await fetch(`${getApiBase()}/services/bookings`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{
    booking: ServicesBooking;
    payment?: { clientSecret?: string | null; paymentIntentId?: string | null; message?: string };
    deduped?: boolean;
  }>(res, "Could not book booking");
}

export async function fetchServicesBooking(id: number, opts: AuthOpts): Promise<ServicesBooking> {
  const res = await fetch(`${getApiBase()}/services/bookings/${id}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ booking: ServicesBooking }>(res, "Booking not found");
  return data.booking;
}

export async function payServicesBooking(
  id: number,
  opts: AuthOpts,
  body?: { mode?: string; idempotencyKey?: string },
) {
  const res = await fetch(`${getApiBase()}/services/bookings/${id}/pay`, {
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
      message?: string;
    };
  }>(res, "Payment failed");
}

export async function submitServicesReview(
  bookingId: number,
  opts: AuthOpts,
  body: { overallRating: number; comment?: string },
): Promise<{ id: number }> {
  const res = await fetch(`${getApiBase()}/services/bookings/${bookingId}/review`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ review: { id: number } }>(res, "Could not submit review");
  return data.review;
}

export type ServicesQuote = {
  id: number;
  businessId: number;
  customerId: number;
  offeringId?: number | null;
  staffId?: number | null;
  bookingId?: number | null;
  status: string;
  title?: string | null;
  description?: string | null;
  customerNotes?: string | null;
  businessNotes?: string | null;
  serviceLocation?: string | null;
  proposedPriceMinor?: number | null;
  proposedPrice?: number | null;
  currency: string;
  estimatedDurationMinutes?: number | null;
  priceType?: string | null;
  depositMinor?: number | null;
  expiresAt?: string | null;
  respondedAt?: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
};

export async function createServicesQuote(
  body: {
    businessId: number;
    serviceId?: number | null;
    offeringId?: number | null;
    title?: string;
    description: string;
    customerNotes?: string;
    serviceLocation?: string;
    customerAddress?: string;
    idempotencyKey?: string;
    categorySlug?: string;
    requestAttributes?: Record<string, unknown>;
    categoryAttributes?: Record<string, unknown>;
    requireCategoryForm?: boolean;
  },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/services/quotes`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ quote: ServicesQuote; deduped?: boolean }>(res, "Could not request quote");
}

export async function fetchMyServicesQuotes(opts: AuthOpts): Promise<ServicesQuote[]> {
  const res = await fetch(`${getApiBase()}/services/my-quotes`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ quotes?: ServicesQuote[] }>(res, "Failed to load quotes");
  return data.quotes ?? [];
}

export async function fetchServicesCenterQuotes(
  businessId: number,
  opts: AuthOpts,
): Promise<ServicesQuote[]> {
  const res = await fetch(`${getApiBase()}/services/center/${businessId}/quotes`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ quotes?: ServicesQuote[] }>(res, "Failed to load quotes");
  return data.quotes ?? [];
}

export async function respondServicesQuote(
  id: number,
  opts: AuthOpts,
  body: {
    proposedPriceMinor: number;
    estimatedDurationMinutes?: number;
    depositMinor?: number;
    businessNotes?: string;
    priceType?: string;
  },
) {
  const res = await fetch(`${getApiBase()}/services/quotes/${id}/respond`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ quote: ServicesQuote }>(res, "Could not respond to quote");
}

export async function acceptServicesQuote(id: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/quotes/${id}/accept`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({}),
    signal: opts.signal,
  });
  return parseJson<{ quote: ServicesQuote }>(res, "Could not accept quote");
}

export async function rejectServicesQuote(
  id: number,
  opts: AuthOpts,
  body?: { reason?: string },
) {
  const res = await fetch(`${getApiBase()}/services/quotes/${id}/reject`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body ?? {}),
    signal: opts.signal,
  });
  return parseJson<{ quote: ServicesQuote }>(res, "Could not reject quote");
}

export async function convertServicesQuoteToBooking(
  id: number,
  opts: AuthOpts,
  body?: { startsAt?: string; paymentMode?: string },
) {
  const res = await fetch(`${getApiBase()}/services/quotes/${id}/convert-to-booking`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body ?? {}),
    signal: opts.signal,
  });
  return parseJson<{ booking: ServicesBooking; quote: ServicesQuote }>(
    res,
    "Could not convert quote",
  );
}

export async function fetchServicesLicenses(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/licenses`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ licenses?: Array<Record<string, unknown>> }>(
    res,
    "Failed to load licenses",
  );
  return data.licenses ?? [];
}

export async function createServicesLicense(
  businessId: number,
  opts: AuthOpts,
  body: {
    licenseNumber: string;
    licenseType?: string;
    issuingAuthority?: string;
    expiresAt?: string;
  },
) {
  const res = await fetch(`${getApiBase()}/services/my-businesses/${businessId}/licenses`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  return parseJson<{ license: Record<string, unknown> }>(res, "Could not submit license");
}

export async function fetchMyServicesBookings(opts: AuthOpts): Promise<ServicesBooking[]> {
  const res = await fetch(`${getApiBase()}/services/my-bookings`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ bookings?: ServicesBooking[] }>(res, "Failed to load bookings");
  return data.bookings ?? [];
}

export async function cancelServicesBooking(
  id: number,
  opts: AuthOpts,
  reason?: string,
): Promise<ServicesBooking> {
  const res = await fetch(`${getApiBase()}/services/bookings/${id}/cancel`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify({ reason }),
    signal: opts.signal,
  });
  const data = await parseJson<{ booking: ServicesBooking }>(res, "Could not cancel booking");
  return data.booking;
}

export async function fetchServicesCenterOverview(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/center/${businessId}/overview`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ business: ServicesBusiness; stats: ServicesCenterStats }>(res, "Center not found");
}

export async function fetchServicesCenterBookings(
  businessId: number,
  opts: AuthOpts,
  params?: { status?: string; professionalId?: number; limit?: number },
): Promise<ServicesBooking[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.professionalId != null) qs.set("professionalId", String(params.professionalId));
  if (params?.limit != null) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${getApiBase()}/services/center/${businessId}/bookings${suffix}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ bookings?: ServicesBooking[] }>(res, "Failed to load bookings");
  return data.bookings ?? [];
}

export async function fetchServicesCenterCalendar(
  businessId: number,
  from: string,
  to: string,
  opts: AuthOpts,
  professionalId?: number,
) {
  const qs = new URLSearchParams({ from, to });
  if (professionalId != null) qs.set("professionalId", String(professionalId));
  const res = await fetch(`${getApiBase()}/services/center/${businessId}/calendar?${qs.toString()}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    bookings: ServicesBooking[];
    blocks: Array<Record<string, unknown>>;
  }>(res, "Failed to load calendar");
}

export async function patchServicesBookingStatus(
  id: number,
  status: string,
  opts: AuthOpts,
  extra?: { reason?: string; note?: string },
): Promise<ServicesBooking> {
  const res = await fetch(`${getApiBase()}/services/bookings/${id}/status`, {
    method: "PATCH",
    headers: headers(opts.token),
    body: JSON.stringify({ status, ...extra }),
    signal: opts.signal,
  });
  const data = await parseJson<{ booking: ServicesBooking }>(res, "Could not update booking");
  return data.booking;
}

export async function fetchServicesFavorites(opts: AuthOpts): Promise<ServicesBusiness[]> {
  const res = await fetch(`${getApiBase()}/services/favorites`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: ServicesBusiness[] }>(res, "Failed to load favorites");
  return (data.businesses ?? []).filter((b) => !isServicesDemoSampleBusiness(b));
}

export async function addServicesFavorite(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/favorites/businesses/${businessId}`, {
    method: "POST",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ ok?: boolean }>(res, "Could not save favorite");
}

export async function removeServicesFavorite(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/favorites/businesses/${businessId}`, {
    method: "DELETE",
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{ ok?: boolean }>(res, "Could not remove favorite");
}


export async function fetchServicesCenterRevenue(businessId: number, opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/center/${businessId}/revenue`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson<{
    currency: string;
    from: string;
    to: string;
    totalMinor: number;
    total: number;
    series: Array<{ day: string; totalMinor: number; total: number; count: number }>;
  }>(res, "Failed to load revenue");
}

export async function fetchServicesPortfolio(
  businessId: number,
  opts: AuthOpts = {},
): Promise<Array<{ id: number; mediaUrl?: string | null; imageUrl?: string | null; thumbnailUrl?: string | null; afterUrl?: string | null }>> {
  const res = await fetch(`${getApiBase()}/services/businesses/${businessId}/portfolio`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ items?: Array<Record<string, unknown>> }>(res, "Failed to load portfolio");
  return (data.items ?? []).map((item) => ({
    id: Number(item.id),
    mediaUrl: (item.mediaUrl ?? item.media_url ?? null) as string | null,
    imageUrl: (item.imageUrl ?? item.image_url ?? null) as string | null,
    thumbnailUrl: (item.thumbnailUrl ?? item.thumbnail_url ?? null) as string | null,
    afterUrl: (item.afterUrl ?? item.after_url ?? null) as string | null,
  }));
}

export async function fetchServicesBusinessReviews(businessId: number, opts: AuthOpts = {}) {
  const res = await fetch(`${getApiBase()}/services/businesses/${businessId}/reviews?limit=40`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ reviews?: Array<Record<string, unknown>> }>(res, "Failed to load reviews");
  return (data.reviews ?? []).map((r) => ({
    id: Number(r.id),
    overallRating: Number(r.overallRating ?? r.rating) || 0,
    comment: typeof r.comment === "string" ? r.comment : "",
    ownerReply: (r.ownerReply as string | null | undefined) ?? null,
  }));
}

/* ─── Owner soft-delete / lifecycle ─────────────────────────────────────── */


export async function deleteServicesProfessional(
  businessId: number,
  staffId: number,
  opts: AuthOpts,
) {
  return updateServicesProfessional(businessId, staffId, { isActive: false, status: "deleted" }, opts);
}

export async function deleteServicesOffering(
  businessId: number,
  offeringId: number,
  opts: AuthOpts,
) {
  return updateServicesOffering(businessId, offeringId, { status: "deleted" }, opts);
}

export async function publishServicesOffering(
  businessId: number,
  offeringId: number,
  opts: AuthOpts,
) {
  return updateServicesOffering(businessId, offeringId, { status: "active" }, opts);
}

export async function unpublishServicesOffering(
  businessId: number,
  offeringId: number,
  opts: AuthOpts,
) {
  return updateServicesOffering(businessId, offeringId, { status: "inactive" }, opts);
}

/* ─── Admin ─────────────────────────────────────────────────────────────── */

export async function fetchServicesAdminOverview(opts: AuthOpts) {
  const res = await fetch(`${getApiBase()}/services/admin/overview`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  return parseJson(res, "Failed to load services admin overview");
}

export async function fetchServicesAdminBusinesses(opts: AuthOpts, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${getApiBase()}/services/admin/businesses${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ businesses?: any[] }>(res, "Failed to load businesses");
  return data.businesses ?? [];
}

export async function decideServicesBusiness(
  id: number,
  body: { decision: string; notes?: string },
  opts: AuthOpts,
) {
  const res = await fetch(`${getApiBase()}/services/admin/businesses/${id}/decide`, {
    method: "POST",
    headers: headers(opts.token),
    body: JSON.stringify(body),
    signal: opts.signal,
  });
  const data = await parseJson<{ business: any }>(res, "Decision failed");
  return data.business;
}

export async function fetchServicesAdminReports(opts: AuthOpts, status?: string) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`${getApiBase()}/services/admin/reports${qs}`, {
    headers: headers(opts.token),
    signal: opts.signal,
  });
  const data = await parseJson<{ reports?: unknown[] }>(res, "Failed to load reports");
  return data.reports ?? [];
}
