/**
 * Orders — same DigitalOcean APIs as marketplace Orders / OrderDetail.
 */
import { getApiBase } from "./api";
import { apiRequest } from "./request";

export type PurchaseOrder = {
  id: number;
  amount: number;
  currency: string | null;
  paymentMethod: string | null;
  paymentStatus: string | null;
  orderStatus: string;
  trackingNumber: string | null;
  carrier: string | null;
  trackingStatus: string | null;
  shipmentId: number | null;
  estimatedDelivery: string | null;
  escrowReleased: boolean;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  listingCountry: string | null;
  listingId: number;
  listingTitle: string;
  listingImages: string[] | null;
  sellerId: number;
  sellerName: string | null;
  deliveryStatus: string | null;
  cardRefundStatus?: string | null;
};

export type OrderPayout = {
  status: string;
  amountUsd: number | null;
  /** An estimate, never a promise. Only set once the order is delivered. */
  estimatedReleaseAt: string | null;
};

export type OrderDetail = {
  /** Sent to the seller only. Older servers do not send it. */
  payout?: OrderPayout | null;
  hasHandoff?:boolean;
  orderId: number;
  orderRef: string;
  createdAt: string;
  amount: number;
  currency: string | null;
  paymentMethod: string | null;
  paymentStatus: string | null;
  orderStatus: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  buyerConfirmedAt?: string | null;
  trackingNumber: string | null;
  carrier: string | null;
  trackingStatus: string | null;
  trackingLastUpdated?: string | null;
  deliveryDescription?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  deliveryNote?: string | null;
  fmDelivery: {
    id: number;
    status: string | null;
    trackingNumber?: string | null;
    deliveryMethod?: string | null;
    pickupCity?: string | null;
    deliveryCity?: string | null;
    driverUserId?: number | null;
    acceptedAt?: string | null;
    /** Present only when the authenticated user is the buyer. */
    verificationCode?: string | null;
    pickupPhotoUrl?: string | null;
    dropoffPhotoUrl?: string | null;
    driverInfo?: {
      name?: string | null;
      phone?: string | null;
      avatar?: string | null;
      rating?: number | null;
      vehicleType?: string | null;
      vehicleBrand?: string | null;
      vehicleModel?: string | null;
      vehicleColor?: string | null;
      licensePlateNumber?: string | null;
    } | null;
  } | null;
  escrowReleased: boolean;
  escrowReleasedAt?: string | null;
  autoReleaseAt?: string | null;
  fulfillmentChoice?: "company" | "self" | null;
  deliveryType?: string | null;
  listingCountry: string | null;
  deliveryMethod?: string | null;
  isHaiti: boolean;
  destinationCountry?: string | null;
  confirmationMode?: string | null;
  carrierPodEligible?: boolean;
  haitiPinConfirmation?: boolean;
  isSeller: boolean;
  isBuyer: boolean;
  isAdminView?: boolean;
  returnWindowOpen?: boolean;
  listingCity?: string | null;
  sellerDistanceKm?: number | null;
  listing: {
    id: number;
    title: string;
    images: string[] | null;
    country?: string | null;
  };
  merchant: {
    id: number;
    name: string;
    phone?: string | null;
    avatar?: string | null;
  };
  buyer: { id: number; name: string | null };
  shipTo: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    street?: string | null;
    city?: string | null;
    region?: string | null;
    zip?: string | null;
    country?: string | null;
  };
};

type AuthOpts = { token: string; signal?: AbortSignal };

export async function chooseOrderFulfillment(
  orderId: number,
  mode: "self" | "company",
  opts: AuthOpts,
): Promise<void> {
  const res = await authed(`/orders/${orderId}/choose-fulfillment`, { ...opts, method: "POST", body: { mode } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Could not choose delivery (${res.status})`);
}

export async function updatePickupStatus(
  orderId: number,
  status: "en_route" | "arrived" | "collected",
  opts: AuthOpts,
): Promise<void> {
  const res = await authed(`/orders/${orderId}/pickup-update`, { ...opts, method: "POST", body: { status } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Could not update pickup (${res.status})`);
}

async function authed(
  path: string,
  opts: AuthOpts & { method?: string; body?: unknown },
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${opts.token}`,
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${getApiBase()}${path}`, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  });
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function fetchPurchases(opts: AuthOpts): Promise<PurchaseOrder[]> {
  const res = await authed("/orders/purchases", opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Orders failed (${res.status})`);
  return Array.isArray(data) ? data : [];
}

export async function fetchOrderDetail(
  orderId: number | string,
  opts: AuthOpts,
): Promise<OrderDetail> {
  const res = await authed(`/orders/${orderId}`, opts);
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Order ${orderId} failed (${res.status})`);
  return data as OrderDetail;
}

export type CarrierTracking = {
  trackingNumber?: string | null;
  carrier?: string | null;
  status?: string | null;
  checkpoints?: Array<{
    message?: string;
    status?: string;
    location?: string;
    time?: string;
  }>;
  estimatedDelivery?: string | null;
  error?: string;
};

export async function fetchOrderTracking(
  orderId: number | string,
  opts: AuthOpts,
): Promise<CarrierTracking | null> {
  const res = await authed(`/orders/${orderId}/tracking`, opts);
  if (res.status === 404) return null;
  const data = await readJson(res);
  if (!res.ok) return { error: data.error || `Tracking failed (${res.status})` };
  return data as CarrierTracking;
}

export async function confirmDelivery(
  orderId: number | string,
  opts: AuthOpts,
): Promise<{ ok: boolean; error?: string }> {
  const res = await authed(`/orders/${orderId}/confirm-delivery`, {
    ...opts,
    method: "POST",
    body: {},
  });
  const data = await readJson(res);
  if (!res.ok) return { ok: false, error: data.error || `Confirm failed (${res.status})` };
  return { ok: true };
}

export type ShipOrderBody = {
  useFmDriver?: boolean;
  /** Client field; also sent as `fmVehicleType` for the API. */
  vehicleType?: "motorcycle" | "car";
  deliveryDescription?: string;
  driverPhone?: string;
  driverName?: string;
  deliveryNote?: string;
  /** Non-Haiti / Dominican company carrier shipment. */
  carrier?: string;
  trackingNumber?: string;
};

export async function shipOrder(
  orderId: number | string,
  body: ShipOrderBody,
  opts: AuthOpts,
): Promise<{ ok: boolean; orderStatus?: string; error?: string }> {
  const payload: Record<string, unknown> = {
    deliveryDescription: body.deliveryDescription,
    useFmDriver: body.useFmDriver,
    vehicleType: body.vehicleType,
    // Server currently reads fmVehicleType for the FM driver pool path.
    fmVehicleType: body.vehicleType,
    driverPhone: body.driverPhone,
    driverName: body.driverName,
    deliveryNote: body.deliveryNote,
    carrier: body.carrier,
    trackingNumber: body.trackingNumber,
  };
  const res = await authed(`/orders/${orderId}/ship`, {
    ...opts,
    method: "POST",
    body: payload,
  });
  const data = await readJson(res);
  if (!res.ok) {
    return { ok: false, error: data.error || `Ship failed (${res.status})` };
  }
  return { ok: true, orderStatus: data.orderStatus };
}

/** Supported carrier names for international / non-Haiti ship UI. */
export async function fetchCarriers(
  opts: { signal?: AbortSignal } = {},
): Promise<string[]> {
  const res = await fetch(`${getApiBase()}/orders/carriers`, {
    headers: { Accept: "application/json" },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) return [];
  return Array.isArray(data.carriers) ? data.carriers.map(String) : [];
}

/**
 * Register carrier tracking for non-Haiti orders (AfterShip path).
 * POST /orders/:id/tracking — Haiti must use Livrezon / FM ship, not this.
 */
export async function registerOrderTracking(
  orderId: number | string,
  body: { carrier: string; trackingNumber: string },
  opts: AuthOpts,
): Promise<{ ok: boolean; error?: string; shipmentId?: number | string }> {
  const res = await authed(`/orders/${orderId}/tracking`, {
    ...opts,
    method: "POST",
    body: {
      carrier: body.carrier.trim(),
      trackingNumber: body.trackingNumber.trim(),
    },
  });
  const data = await readJson(res);
  if (!res.ok) {
    return { ok: false, error: data.error || `Tracking failed (${res.status})` };
  }
  return { ok: true, shipmentId: data.shipmentId };
}

export type CardCancellation = {
  eligible: boolean;
  canRequest: boolean;
  request: { status: string; amount: number | string; currency: string; refundedAt: string | null } | null;
};

export type OrderReturn = {
  id: number;
  status: string;
  reason: string;
  description: string | null;
  seller_note: string | null;
  admin_note: string | null;
  refund_amount: number | string | null;
  return_tracking_number: string | null;
  return_carrier: string | null;
  return_recipient_name: string | null;
  return_phone: string | null;
  return_address_line1: string | null;
  return_address_line2: string | null;
  return_city: string | null;
  return_state: string | null;
  return_postal_code: string | null;
  return_country: string | null;
  return_instructions: string | null;
};

export type ReturnAddress = Record<
  "recipientName" | "phone" | "line1" | "line2" | "city" | "state" | "postalCode" | "country" | "instructions",
  string
>;

export const fetchCardCancellation = (orderId: number, token: string) =>
  apiRequest<CardCancellation>(`/orders/${orderId}/card-cancellation`, { token });
export const cancelCardOrder = (orderId: number, token: string) =>
  apiRequest(`/transactions/${orderId}/cancel`, { token, method: "POST" });
export const fetchOrderReturn = (orderId: number, token: string) =>
  apiRequest<OrderReturn | null>(`/orders/${orderId}/return`, { token });
export const requestOrderReturn = (orderId: number, body: { reason: string; description: string }, token: string) =>
  apiRequest(`/orders/${orderId}/return`, { token, method: "POST", body });
export const respondToReturn = (
  returnId: number,
  body: { decision: "accept"; returnAddress: ReturnAddress } | { decision: "reject" },
  token: string,
) => apiRequest(`/returns/${returnId}/seller-respond`, { token, method: "POST", body });
export const shipReturn = (returnId: number, body: { carrier: string; trackingNumber: string }, token: string) =>
  apiRequest(`/returns/${returnId}/buyer-ship`, { token, method: "POST", body });
