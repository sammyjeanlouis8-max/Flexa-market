/** Flexa Services client API — mirrors restaurantApi auth / parse patterns. */
import { readShoppingLocation } from "@/lib/shoppingLocation";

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

export type ServicesBusinessType =
  | "service_company"
  | "independent_professional"
  | "mobile_service_provider"
  | "repair_maintenance_shop"
  | "digital_agency"
  | "freelancer"
  /** Legacy aliases still present in older rows */
  | "independent"
  | "company"
  | "franchise"
  | "mobile"
  | "all";

export type ServicesHour = {
  weekday: number;
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
  breakStart?: string | null;
  breakEnd?: string | null;
  professionalId?: number | null;
};

export type ServicesCategory = {
  id: number;
  kind: string;
  slug: string;
  nameEn: string;
  nameFr?: string | null;
  nameHt?: string | null;
  nameEs?: string | null;
  descriptionEn?: string;
  imageUrl?: string | null;
  parentId?: number | null;
  sortOrder?: number;
  isActive?: boolean;
};

export type ServicesOffering = {
  id: number;
  businessId: number;
  categoryId?: number | null;
  name: string;
  description: string;
  imageUrl: string | null;
  priceType: string;
  priceMinor: number;
  price: number;
  currency: string;
  /** book = choose service; quote = request a quote */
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
  photoUrl: string | null;
  biography: string;
  yearsExperience?: number | null;
  specializations?: string[];
  certifications?: string[];
  role: string;
  isActive: boolean;
  avgRating: number;
  ratingCount: number;
  userId?: number | null;
  inviteStatus?: string;
};

export type ServicesBusiness = {
  id: number;
  ownerId: number;
  businessType: string;
  name: string;
  slug: string | null;
  description: string;
  logoUrl: string | null;
  coverUrl: string | null;
  phone: string | null;
  email?: string | null;
  whatsapp: string | null;
  country: string;
  region: string | null;
  city: string;
  streetAddress: string | null;
  postalCode?: string | null;
  publicAddress?: string | null;
  showPublicAddress?: boolean;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  serviceLocationMode?: string;
  homeServiceAvailable?: boolean;
  serviceRadiusKm?: number;
  travelFeeMinor?: number;
  travelFee?: number;
  currency: string;
  status: string;
  identityStatus: string;
  identityVerifiedBadge?: boolean;
  featured?: boolean;
  vacationMode?: boolean;
  temporarilyClosed?: boolean;
  bookingLeadMinutes?: number;
  avgRating: number;
  ratingCount: number;
  profileViews?: number;
  subscriptionPlan?: string;
  openNow?: boolean;
  distanceKm?: number | null;
  hours?: ServicesHour[];
  services?: ServicesOffering[];
  professionals?: ServicesProfessional[];
  categories?: Array<{ id: number; slug: string; nameEn: string; kind: string }>;
  reviewsSummary?: { avgRating: number; ratingCount: number };
  onboardingStep?: number;
  privateResidentialAddress?: string | null;
  adminNotes?: string | null;
  termsAcceptedAt?: string | null;
  identityRejectionReason?: string | null;
  suspensionReason?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ServicesPortfolioItem = {
  id: number;
  businessId: number;
  professionalId?: number | null;
  serviceId?: number | null;
  mediaUrl?: string;
  imageUrl?: string;
  thumbnailUrl?: string | null;
  title?: string;
  caption?: string;
  description?: string;
  status: string;
  createdAt: string;
};

export type ServicesReview = {
  id: number;
  overallRating: number;
  serviceQuality?: number | null;
  professionalism?: number | null;
  punctuality?: number | null;
  cleanliness?: number | null;
  comment: string;
  photos?: string[];
  ownerReply?: string | null;
  ownerRepliedAt?: string | null;
  professionalId?: number | null;
  createdAt: string;
};

export type ServicesBooking = {
  id: number;
  businessId: number;
  customerId: number;
  professionalId: number | null;
  serviceId: number;
  status: string;
  paymentStatus: string;
  serviceLocation: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  serviceNameSnapshot: string;
  durationMinutesSnapshot: number;
  priceMinorSnapshot: number;
  travelFeeMinorSnapshot: number;
  depositMinorSnapshot: number;
  currency: string;
  totalMinor: number;
  total: number;
  customerName: string | null;
  customerPhone: string | null;
  customerNotes: string;
  customerAddress?: string | null;
  customerAddressInstructions?: string | null;
  customerLatitude?: number | null;
  customerLongitude?: number | null;
  estimatedTravelMinutes?: number | null;
  reservationExpiresAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ServicesSlot = {
  startsAt: string;
  endsAt?: string;
  professionalId?: number | null;
  available?: boolean;
};

export type ServicesLaunchInfo = {
  native: boolean;
  publicLaunch: boolean;
  access: string;
  privacyNotice: string;
  platformFees: { commission: number; registrationFee?: number; monthlySubscription?: number };
};

export type ServicesCenterOverview = {
  business: ServicesBusiness;
  stats: {
    todayBookings: number;
    pendingConfirmation: number;
    completedAllTime: number;
    revenueMinor: number;
    revenue: number;
    activeServices: number;
    activeProfessionals: number;
    avgRating: number;
    ratingCount: number;
    profileViews: number;
  };
};

export type ServicesAdminOverview = {
  businesses: { total: number; approved: number; submitted: number; suspended: number };
  bookings: { total: number; completed: number; pending: number };
  openReports: number;
  publicLaunch: boolean;
};

import {
  SERVICES_PRIMARY_CATEGORIES as _SERVICES_PRIMARY_CATEGORIES,
  SERVICES_HOME_CATEGORIES as _SERVICES_HOME_CATEGORIES,
  servicesCategoryBySlug as _servicesCategoryBySlug,
} from "./servicesCategoriesCatalog";

export {
  SERVICES_PRIMARY_CATEGORIES,
  SERVICES_HOME_CATEGORIES,
  servicesCategoryBySlug,
} from "./servicesCategoriesCatalog";

/** @deprecated Prefer SERVICES_HOME_CATEGORIES — kept for older imports. */
export const SERVICES_CATEGORY_TILES = _SERVICES_HOME_CATEGORIES.map((c) => ({
  id: c.id,
  labelKey: c.labelKey,
  href: c.href,
  photo: c.photo,
}));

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
    const err = new Error(body.error || body.message || fallbackMsg) as Error & { code?: string; status?: number };
    err.code = body.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function servicesBusinessTypeLabelKey(type: string): string {
  const map: Record<string, string> = {
    service_company: "typeServiceCompany",
    independent_professional: "typeIndependentProfessional",
    mobile_service_provider: "typeMobileServiceProvider",
    repair_maintenance_shop: "typeRepairMaintenanceShop",
    digital_agency: "typeDigitalAgency",
    freelancer: "typeFreelancer",
    // Legacy
    independent: "typeIndependentProfessional",
    company: "typeServiceCompany",
    franchise: "typeServiceCompany",
    mobile: "typeMobileServiceProvider",
  };
  return map[type] || "typeIndependentProfessional";
}

export function formatServicesPrice(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** Display price for dual-model offerings (fixed / starting / hourly / quote). */
export function formatServicesOfferPrice(
  offering: Pick<ServicesOffering, "priceType" | "price" | "currency" | "priceLabel">,
): string {
  if (offering.priceLabel) return offering.priceLabel;
  const t = String(offering.priceType || "fixed").toLowerCase();
  if (t === "quote") return "On quote";
  if (t === "starting") return `From ${formatServicesPrice(offering.price, offering.currency)}`;
  if (t === "hourly") return `${formatServicesPrice(offering.price, offering.currency)}/hr`;
  return formatServicesPrice(offering.price, offering.currency);
}

export function primaryServicesCta(
  offering: Pick<ServicesOffering, "priceType" | "cta">,
): "book" | "quote" {
  if (offering.cta === "book" || offering.cta === "quote") return offering.cta;
  return String(offering.priceType || "fixed").toLowerCase() === "quote" ? "quote" : "book";
}

/* ─── Launch / meta ─────────────────────────────────────────────────────── */

export async function fetchServicesLaunch(): Promise<ServicesLaunchInfo> {
  const res = await fetch("/api/services/launch", { headers: authHeaders() });
  return parseJson(res, "Failed to load beauty launch info");
}

export async function fetchServicesCategories(): Promise<ServicesCategory[]> {
  const res = await fetch("/api/services/categories", { headers: authHeaders() });
  const data = await parseJson<{ categories?: ServicesCategory[] }>(res, "Failed to load categories");
  return data.categories ?? [];
}

export async function fetchServicesCountries(): Promise<
  Array<{ countryCode: string; enabled: boolean; status: string; publiclyActive: boolean; notes?: string }>
> {
  const res = await fetch("/api/services/countries", { headers: authHeaders() });
  const data = await parseJson<{ countries?: Array<{
    countryCode: string;
    enabled: boolean;
    status: string;
    publiclyActive: boolean;
    notes?: string;
  }> }>(res, "Failed to load countries");
  return data.countries ?? [];
}

/* ─── Discover ──────────────────────────────────────────────────────────── */

export async function fetchServicesBusinesses(params?: {
  q?: string;
  country?: string;
  city?: string;
  region?: string;
  commune?: string;
  businessType?: string;
  categorySlug?: string;
  /** local | digital — filters by business service_domain */
  domain?: "local" | "digital";
  openNow?: boolean;
  homeService?: boolean;
  featured?: boolean;
  availableToday?: boolean;
  minRating?: number;
  maxPriceMinor?: number;
  nearby?: boolean;
  radiusKm?: number;
  lat?: number;
  lng?: number;
  sortBy?: "rating" | "distance" | "name" | "price" | "newest";
  limit?: number;
  offset?: number;
}): Promise<{ businesses: ServicesBusiness[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.country) qs.set("country", params.country);
  if (params?.city) qs.set("city", params.city);
  if (params?.region) qs.set("region", params.region);
  if (params?.commune) qs.set("commune", params.commune);
  if (params?.businessType && params.businessType !== "all") qs.set("businessType", params.businessType);
  if (params?.categorySlug) qs.set("categorySlug", params.categorySlug);
  if (params?.domain) qs.set("domain", params.domain);
  if (params?.openNow) qs.set("openNow", "1");
  if (params?.homeService) qs.set("homeService", "1");
  if (params?.featured) qs.set("featured", "1");
  if (params?.availableToday) qs.set("availableToday", "1");
  if (params?.minRating != null) qs.set("minRating", String(params.minRating));
  if (params?.maxPriceMinor != null) qs.set("maxPriceMinor", String(params.maxPriceMinor));
  if (params?.nearby) qs.set("nearby", "1");
  if (params?.radiusKm != null) qs.set("radiusKm", String(params.radiusKm));
  if (params?.lat != null) qs.set("lat", String(params.lat));
  if (params?.lng != null) qs.set("lng", String(params.lng));
  if (params?.sortBy) qs.set("sortBy", params.sortBy);
  if (params?.limit != null) qs.set("limit", String(params.limit));
  if (params?.offset != null) qs.set("offset", String(params.offset));
  const res = await fetch(`/api/services/businesses?${qs.toString()}`, { headers: authHeaders() });
  const data = await parseJson<{ businesses?: ServicesBusiness[]; total?: number }>(
    res,
    "Failed to load service providers",
  );
  const businesses = (data.businesses ?? []).filter((b) => !isServicesDemoSampleBusiness(b));
  return { businesses, total: businesses.length };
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

function servicesDetailCountry(country?: string | null): string {
  const raw = String(country || "").trim();
  if (/^(usa|us|united states|united states of america)$/i.test(raw)) return "United States";
  return raw;
}

export async function fetchServicesBusiness(id: number): Promise<ServicesBusiness> {
  const country = servicesDetailCountry(readShoppingLocation()?.country);
  const suffix = country ? `?country=${encodeURIComponent(country)}` : "";
  const res = await fetch(`/api/services/businesses/${id}${suffix}`, { headers: authHeaders() });
  const data = await parseJson<{ business: ServicesBusiness & {
    offerings?: ServicesOffering[];
    staff?: ServicesProfessional[];
  } }>(res, "Business not found");
  return normalizeServicesBusiness(data.business);
}

export async function fetchServicesPortfolio(businessId: number): Promise<ServicesPortfolioItem[]> {
  const res = await fetch(`/api/services/businesses/${businessId}/portfolio`, { headers: authHeaders() });
  const data = await parseJson<{ items?: ServicesPortfolioItem[] }>(res, "Failed to load portfolio");
  return data.items ?? [];
}

export async function fetchServicesReviews(
  businessId: number,
  params?: { limit?: number; offset?: number },
): Promise<{ reviews: ServicesReview[]; avgRating: number; ratingCount: number }> {
  const qs = new URLSearchParams();
  if (params?.limit != null) qs.set("limit", String(params.limit));
  if (params?.offset != null) qs.set("offset", String(params.offset));
  const res = await fetch(`/api/services/businesses/${businessId}/reviews?${qs}`, { headers: authHeaders() });
  return parseJson(res, "Failed to load reviews");
}

export async function fetchServicesProfessional(id: number): Promise<{
  professional: ServicesProfessional;
  business: ServicesBusiness;
  services: ServicesOffering[];
}> {
  const res = await fetch(`/api/services/professionals/${id}`, { headers: authHeaders() });
  const data = await parseJson<{
    professional?: ServicesProfessional;
    staff?: ServicesProfessional;
    business: ServicesBusiness;
    services?: ServicesOffering[];
    offerings?: ServicesOffering[];
  }>(res, "Professional not found");
  return {
    professional: data.professional ?? data.staff!,
    business: normalizeServicesBusiness(data.business as any),
    services: data.services ?? data.offerings ?? [],
  };
}

export async function fetchServicesOffering(id: number): Promise<{
  service: ServicesOffering;
  business: ServicesBusiness;
  professionals: ServicesProfessional[];
}> {
  const res = await fetch(`/api/services/services/${id}`, { headers: authHeaders() });
  const data = await parseJson<{
    service?: ServicesOffering;
    offering?: ServicesOffering;
    business: ServicesBusiness;
    professionals?: ServicesProfessional[];
    staff?: ServicesProfessional[];
  }>(res, "Service not found");
  return {
    service: data.service ?? data.offering!,
    business: normalizeServicesBusiness(data.business as any),
    professionals: data.professionals ?? data.staff ?? [],
  };
}

export async function fetchServicesAvailability(params: {
  businessId: number;
  serviceId: number;
  date: string;
  professionalId?: number | null;
  serviceLocation?: string;
  travelMinutes?: number;
}): Promise<{
  slots: ServicesSlot[];
  date: string;
  timezone?: string;
  reason?: string;
  byProfessional?: Array<{ professionalId: number | null; slots: string[] }>;
}> {
  const qs = new URLSearchParams();
  qs.set("businessId", String(params.businessId));
  qs.set("serviceId", String(params.serviceId));
  qs.set("date", params.date);
  if (params.professionalId != null) qs.set("professionalId", String(params.professionalId));
  if (params.serviceLocation) qs.set("serviceLocation", params.serviceLocation);
  if (params.travelMinutes != null) qs.set("travelMinutes", String(params.travelMinutes));
  const res = await fetch(`/api/services/availability?${qs}`, { headers: authHeaders() });
  const data = await parseJson<{
    slots?: string[] | ServicesSlot[];
    date: string;
    timezone?: string;
    reason?: string;
    byProfessional?: Array<{ professionalId: number | null; slots: string[] }>;
  }>(res, "Failed to load availability");
  const raw = data.slots ?? [];
  const slots: ServicesSlot[] = raw.map((s) =>
    typeof s === "string" ? { startsAt: s } : s,
  );
  return { ...data, slots };
}

/* ─── Owner / my businesses ─────────────────────────────────────────────── */

export async function createServicesBusiness(body: Record<string, unknown>): Promise<ServicesBusiness> {
  const res = await fetch("/api/services/businesses", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ business: ServicesBusiness }>(res, "Could not create business");
  return data.business;
}

export async function fetchMyServicesBusinesses(): Promise<ServicesBusiness[]> {
  const res = await fetch("/api/services/my-businesses", { headers: authHeaders() });
  const data = await parseJson<{ businesses?: ServicesBusiness[] }>(res, "Failed to load your businesses");
  return data.businesses ?? [];
}

export async function fetchMyServicesBusiness(id: number): Promise<{
  business: ServicesBusiness;
  hours: ServicesHour[];
  services: ServicesOffering[];
  professionals: ServicesProfessional[];
  portfolio: ServicesPortfolioItem[];
}> {
  const res = await fetch(`/api/services/my-businesses/${id}`, { headers: authHeaders() });
  const data = await parseJson<{
    business: ServicesBusiness;
    hours: ServicesHour[];
    services?: ServicesOffering[];
    offerings?: ServicesOffering[];
    professionals?: ServicesProfessional[];
    staff?: ServicesProfessional[];
    portfolio: ServicesPortfolioItem[];
  }>(res, "Business not found");
  return {
    business: normalizeServicesBusiness(data.business as any),
    hours: data.hours,
    services: data.services ?? data.offerings ?? [],
    professionals: data.professionals ?? data.staff ?? [],
    portfolio: data.portfolio ?? [],
  };
}

export async function updateMyServicesBusiness(
  id: number,
  body: Record<string, unknown>,
): Promise<ServicesBusiness> {
  const res = await fetch(`/api/services/my-businesses/${id}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ business: ServicesBusiness }>(res, "Could not save business");
  return data.business;
}

export async function updateServicesHours(
  businessId: number,
  hours: Array<Partial<ServicesHour> & { weekday: number }>,
): Promise<ServicesHour[]> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/hours`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ hours }),
  });
  const data = await parseJson<{ hours?: ServicesHour[] }>(res, "Could not save hours");
  return data.hours ?? [];
}

export async function createServicesOffering(
  businessId: number,
  body: Record<string, unknown>,
): Promise<ServicesOffering> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/${body.categorySlug ? "offerings" : "services"}`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ service: ServicesOffering }>(res, "Could not create service");
  return data.service;
}

export async function updateServicesOffering(
  businessId: number,
  serviceId: number,
  body: Record<string, unknown>,
): Promise<ServicesOffering> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/services/${serviceId}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ service: ServicesOffering; offering?: ServicesOffering }>(
    res,
    "Could not save service",
  );
  return data.service ?? data.offering!;
}

/** Soft-delete via status=deleted (same contract as native). */
export async function deleteServicesOffering(
  businessId: number,
  serviceId: number,
): Promise<ServicesOffering> {
  return updateServicesOffering(businessId, serviceId, { status: "deleted" });
}

export async function createServicesProfessional(
  businessId: number,
  body: Record<string, unknown>,
): Promise<ServicesProfessional> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/professionals`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ professional: ServicesProfessional }>(res, "Could not create professional");
  return data.professional;
}

export async function updateServicesProfessional(
  businessId: number,
  proId: number,
  body: Record<string, unknown>,
): Promise<ServicesProfessional> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/professionals/${proId}`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ professional: ServicesProfessional }>(res, "Could not save professional");
  return data.professional;
}

export async function createServicesPortfolioItem(
  businessId: number,
  body: Record<string, unknown>,
): Promise<ServicesPortfolioItem> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/portfolio`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ item: ServicesPortfolioItem }>(res, "Could not add portfolio item");
  return data.item;
}

export async function deleteServicesPortfolioItem(businessId: number, itemId: number): Promise<void> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/portfolio/${itemId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  await parseJson(res, "Could not delete portfolio item");
}

/* ─── Bookings ──────────────────────────────────────────────────────── */

export async function createServicesBooking(body: Record<string, unknown>): Promise<{
  booking: ServicesBooking;
  payment: unknown;
  deduped?: boolean;
}> {
  const res = await fetch("/api/services/bookings", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not create booking");
}

export async function fetchMyServicesBookings(): Promise<ServicesBooking[]> {
  const res = await fetch("/api/services/my-bookings", { headers: authHeaders() });
  const data = await parseJson<{ bookings?: ServicesBooking[] }>(res, "Failed to load bookings");
  return data.bookings ?? [];
}

export async function fetchServicesBooking(id: number): Promise<ServicesBooking> {
  const res = await fetch(`/api/services/bookings/${id}`, { headers: authHeaders() });
  const data = await parseJson<{ booking: ServicesBooking }>(res, "Booking not found");
  return data.booking;
}

export async function updateServicesBookingStatus(
  id: number,
  body: { status: string; note?: string },
): Promise<ServicesBooking> {
  const res = await fetch(`/api/services/bookings/${id}/status`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ booking: ServicesBooking }>(res, "Could not update status");
  return data.booking;
}

export async function rescheduleServicesBooking(
  id: number,
  body: { startsAt: string; professionalId?: number | null },
): Promise<ServicesBooking> {
  const res = await fetch(`/api/services/bookings/${id}/reschedule`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ booking: ServicesBooking }>(res, "Could not reschedule");
  return data.booking;
}

export async function cancelServicesBooking(
  id: number,
  body?: { reason?: string },
): Promise<ServicesBooking> {
  const res = await fetch(`/api/services/bookings/${id}/cancel`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body ?? {}),
  });
  const data = await parseJson<{ booking: ServicesBooking }>(res, "Could not cancel");
  return data.booking;
}

export async function payServicesBooking(
  id: number,
  body?: { mode?: string; idempotencyKey?: string },
): Promise<{
  payment: {
    clientSecret?: string | null;
    paymentIntentId?: string | null;
    mode?: string;
    amountMinor?: number;
    message?: string;
  };
}> {
  const res = await fetch(`/api/services/bookings/${id}/pay`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body ?? {}),
  });
  return parseJson(res, "Payment failed");
}

/* ─── Quotes ──────────────────────────────────────────────────────────────── */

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
  customerAddress?: string | null;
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

export async function createServicesQuote(body: {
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
}): Promise<ServicesQuote> {
  const res = await fetch("/api/services/quotes", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ quote: ServicesQuote }>(res, "Could not request quote");
  return data.quote;
}

export async function fetchMyServicesQuotes(): Promise<ServicesQuote[]> {
  const res = await fetch("/api/services/my-quotes", { headers: authHeaders() });
  const data = await parseJson<{ quotes?: ServicesQuote[] }>(res, "Failed to load quotes");
  return data.quotes ?? [];
}

export async function fetchServicesCenterQuotes(businessId: number): Promise<ServicesQuote[]> {
  const res = await fetch(`/api/services/center/${businessId}/quotes`, { headers: authHeaders() });
  const data = await parseJson<{ quotes?: ServicesQuote[] }>(res, "Failed to load quotes");
  return data.quotes ?? [];
}

export async function respondServicesQuote(
  id: number,
  body: {
    proposedPriceMinor: number;
    estimatedDurationMinutes?: number;
    depositMinor?: number;
    businessNotes?: string;
    priceType?: string;
  },
): Promise<ServicesQuote> {
  const res = await fetch(`/api/services/quotes/${id}/respond`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ quote: ServicesQuote }>(res, "Could not respond to quote");
  return data.quote;
}

export async function acceptServicesQuote(id: number): Promise<ServicesQuote> {
  const res = await fetch(`/api/services/quotes/${id}/accept`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  const data = await parseJson<{ quote: ServicesQuote }>(res, "Could not accept quote");
  return data.quote;
}

export async function rejectServicesQuote(
  id: number,
  body?: { reason?: string },
): Promise<ServicesQuote> {
  const res = await fetch(`/api/services/quotes/${id}/reject`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body ?? {}),
  });
  const data = await parseJson<{ quote: ServicesQuote }>(res, "Could not reject quote");
  return data.quote;
}

export async function convertServicesQuoteToBooking(
  id: number,
  body?: { startsAt?: string; paymentMode?: string },
): Promise<{ booking: ServicesBooking; quote: ServicesQuote }> {
  const res = await fetch(`/api/services/quotes/${id}/convert-to-booking`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body ?? {}),
  });
  return parseJson(res, "Could not convert quote");
}

export async function fetchServicesLicenses(businessId: number): Promise<Array<Record<string, unknown>>> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/licenses`, {
    headers: authHeaders(),
  });
  const data = await parseJson<{ licenses?: Array<Record<string, unknown>> }>(
    res,
    "Failed to load licenses",
  );
  return data.licenses ?? [];
}

export async function createServicesLicense(
  businessId: number,
  body: {
    licenseNumber: string;
    licenseType?: string;
    issuingAuthority?: string;
    expiresAt?: string;
  },
): Promise<Record<string, unknown>> {
  const res = await fetch(`/api/services/my-businesses/${businessId}/licenses`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ license: Record<string, unknown> }>(res, "Could not submit license");
  return data.license;
}

/* ─── Services Center ─────────────────────────────────────────────────────── */

export async function fetchServicesCenterOverview(businessId: number): Promise<ServicesCenterOverview> {
  const res = await fetch(`/api/services/center/${businessId}/overview`, { headers: authHeaders() });
  return parseJson(res, "Failed to load center overview");
}

export async function fetchServicesCenterBookings(
  businessId: number,
  params?: { status?: string; professionalId?: number; limit?: number },
): Promise<ServicesBooking[]> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.professionalId != null) qs.set("professionalId", String(params.professionalId));
  if (params?.limit != null) qs.set("limit", String(params.limit));
  const res = await fetch(`/api/services/center/${businessId}/bookings?${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ bookings?: ServicesBooking[] }>(res, "Failed to load bookings");
  return data.bookings ?? [];
}

export async function fetchServicesCenterRevenue(
  businessId: number,
  params?: { from?: string; to?: string },
): Promise<{
  currency: string;
  from: string;
  to: string;
  totalMinor: number;
  total: number;
  series: Array<{ day: string; totalMinor: number; total: number; count: number }>;
}> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  const res = await fetch(`/api/services/center/${businessId}/revenue?${qs}`, { headers: authHeaders() });
  return parseJson(res, "Failed to load revenue");
}

export async function fetchServicesCenterCalendar(
  businessId: number,
  params: { from: string; to: string; professionalId?: number },
): Promise<{ bookings: ServicesBooking[]; blocks: unknown[] }> {
  const qs = new URLSearchParams();
  qs.set("from", params.from);
  qs.set("to", params.to);
  if (params.professionalId != null) qs.set("professionalId", String(params.professionalId));
  const res = await fetch(`/api/services/center/${businessId}/calendar?${qs}`, { headers: authHeaders() });
  return parseJson(res, "Failed to load calendar");
}

export async function createManualServicesBooking(
  businessId: number,
  body: Record<string, unknown>,
): Promise<{ booking: ServicesBooking }> {
  const res = await fetch(`/api/services/center/${businessId}/bookings/manual`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not create manual booking");
}

export async function createServicesBlock(
  businessId: number,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await fetch(`/api/services/center/${businessId}/blocks`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not create block");
}

/* ─── Favorites / recently viewed ───────────────────────────────────────── */

export async function addServicesFavorite(businessId: number): Promise<void> {
  const res = await fetch(`/api/services/favorites/businesses/${businessId}`, {
    method: "POST",
    headers: authHeaders(),
  });
  await parseJson(res, "Could not save favorite");
}

export async function removeServicesFavorite(businessId: number): Promise<void> {
  const res = await fetch(`/api/services/favorites/businesses/${businessId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  await parseJson(res, "Could not remove favorite");
}

export async function fetchServicesFavorites(): Promise<ServicesBusiness[]> {
  const res = await fetch("/api/services/favorites", { headers: authHeaders() });
  const data = await parseJson<{ businesses?: ServicesBusiness[] }>(res, "Failed to load favorites");
  return (data.businesses ?? []).filter((b) => !isServicesDemoSampleBusiness(b));
}

export async function trackServicesRecentlyViewed(businessId: number): Promise<void> {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  if (!token) return;
  const res = await fetch(`/api/services/recently-viewed/${businessId}`, {
    method: "POST",
    headers: authHeaders(),
  });
  if (!res.ok) return;
}

export async function fetchServicesRecentlyViewed(): Promise<ServicesBusiness[]> {
  const res = await fetch("/api/services/recently-viewed", { headers: authHeaders() });
  const data = await parseJson<{ recentlyViewed?: ServicesBusiness[]; businesses?: ServicesBusiness[] }>(
    res,
    "Failed to load recently viewed",
  );
  return (data.recentlyViewed ?? data.businesses ?? []).filter((b) => !isServicesDemoSampleBusiness(b));
}

/* ─── Reviews / messaging / reports ─────────────────────────────────────── */

export async function submitServicesReview(
  bookingId: number,
  body: Record<string, unknown>,
): Promise<ServicesReview> {
  const res = await fetch(`/api/services/bookings/${bookingId}/review`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ review: ServicesReview }>(res, "Could not submit review");
  return data.review;
}

export async function replyToServicesReview(
  reviewId: number,
  body: { reply: string },
): Promise<ServicesReview> {
  const res = await fetch(`/api/services/reviews/${reviewId}/reply`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ review: ServicesReview }>(res, "Could not reply");
  return data.review;
}

export async function startServicesConversation(body: {
  businessId: number;
  offeringId?: number | null;
  serviceId?: number | null;
  bookingId?: number | null;
  message?: string;
  serviceLocation?: string | null;
}): Promise<{ id: number; conversationType?: string; servicesBusinessId?: number }> {
  const res = await fetch("/api/services/conversations", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      businessId: body.businessId,
      offeringId: body.offeringId ?? body.serviceId ?? undefined,
      bookingId: body.bookingId ?? undefined,
      message: body.message,
      serviceLocation: body.serviceLocation ?? undefined,
    }),
  });
  return parseJson(res, "Could not start conversation");
}

export async function reportServicesEntity(body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch("/api/services/reports", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not submit report");
}

/* ─── Admin ─────────────────────────────────────────────────────────────── */

export async function fetchServicesAdminOverview(): Promise<ServicesAdminOverview> {
  const res = await fetch("/api/services/admin/overview", { headers: authHeaders() });
  return parseJson(res, "Failed to load admin overview");
}

export async function fetchServicesAdminBusinesses(status?: string): Promise<ServicesBusiness[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`/api/services/admin/businesses${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ businesses?: ServicesBusiness[] }>(res, "Failed to load businesses");
  return data.businesses ?? [];
}

export async function decideServicesBusiness(
  id: number,
  body: { decision: string; notes?: string },
): Promise<ServicesBusiness> {
  const res = await fetch(`/api/services/admin/businesses/${id}/decide`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  const data = await parseJson<{ business: ServicesBusiness }>(res, "Decision failed");
  return data.business;
}

export async function fetchServicesAdminCategories(): Promise<ServicesCategory[]> {
  const res = await fetch("/api/services/admin/categories", { headers: authHeaders() });
  const data = await parseJson<{ categories?: ServicesCategory[] }>(res, "Failed to load categories");
  return data.categories ?? [];
}

export async function saveServicesAdminCategories(
  categories: Array<Partial<ServicesCategory>>,
): Promise<ServicesCategory[]> {
  const res = await fetch("/api/services/admin/categories", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ categories }),
  });
  const data = await parseJson<{ categories?: ServicesCategory[] }>(res, "Could not save categories");
  return data.categories ?? [];
}

export async function fetchServicesAdminCountries(): Promise<
  Array<{ id?: number; countryCode: string; enabled: boolean; status: string; notes?: string }>
> {
  const res = await fetch("/api/services/admin/countries", { headers: authHeaders() });
  const data = await parseJson<{ countries?: Array<{
    id?: number;
    countryCode: string;
    enabled: boolean;
    status: string;
    notes?: string;
  }> }>(res, "Failed to load countries");
  return data.countries ?? [];
}

export async function saveServicesAdminCountries(
  countries: Array<{ countryCode: string; enabled?: boolean; status?: string; notes?: string }>,
): Promise<unknown[]> {
  const res = await fetch("/api/services/admin/countries", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ countries }),
  });
  const data = await parseJson<{ countries?: unknown[] }>(res, "Could not save countries");
  return data.countries ?? [];
}

export async function fetchServicesAdminReports(status?: string): Promise<unknown[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await fetch(`/api/services/admin/reports${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ reports?: unknown[] }>(res, "Failed to load reports");
  return data.reports ?? [];
}

export async function decideServicesReport(
  id: number,
  body: { decision: "resolved" | "dismissed" | "reviewing" | "open" | string },
): Promise<unknown> {
  const res = await fetch(`/api/services/admin/reports/${id}/decide`, {
    method: "PATCH",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  return parseJson(res, "Could not update report status");
}

export async function fetchServicesAdminAudit(businessId?: number): Promise<unknown[]> {
  const qs = businessId != null ? `?businessId=${businessId}` : "";
  const res = await fetch(`/api/services/admin/audit${qs}`, { headers: authHeaders() });
  const data = await parseJson<{ logs?: unknown[] }>(res, "Failed to load audit");
  return data.logs ?? [];
}
