/**
 * Public FM shipment tracking adapter — no fabricated events/PII.
 */

export type PublicTrackingStatus =
  | "confirmed"
  | "picked_up"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "exception"
  | "cancelled"
  | "unknown";

export type PublicTrackingEvent = {
  id: string;
  status: PublicTrackingStatus;
  title: string;
  description?: string;
  timestamp: string;
};

export type PublicTrackingShipment = {
  trackingNumber: string;
  status: PublicTrackingStatus;
  estimatedDelivery?: string | null;
  estimatedMinutes?: number | null;
  updatedAt?: string | null;
  pickupCity?: string | null;
  deliveryCity?: string | null;
  country?: string | null;
  driverFirstName?: string | null;
  driverVehicleType?: string | null;
  events: PublicTrackingEvent[];
};

export function normalizeTrackingNumber(value: string): string {
  return String(value || "").trim().toUpperCase();
}

/** Align with generateTrackingNumber (FM- + alphanumeric body). */
export function validPublicTrackingNumber(value: string): boolean {
  return /^FM-[A-Z0-9]{3,64}$/.test(normalizeTrackingNumber(value));
}

export function mapDeliveryStatusToTracking(raw: string | null | undefined): PublicTrackingStatus {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_");
  if (!s) return "unknown";
  if (s === "delivered" || s === "completed") return "delivered";
  if (s === "cancelled" || s === "canceled") return "cancelled";
  if (s === "exception" || s === "failed" || s === "failed_pickup" || s === "returned" || s === "returning") {
    return "exception";
  }
  if (s === "arrived" || s === "out_for_delivery" || s === "arrived_dropoff" || s === "seller_arrived") {
    return "out_for_delivery";
  }
  if (s === "on_the_way" || s === "in_transit" || s === "en_route") return "in_transit";
  if (s === "picked_up" || s === "pickup_complete") return "picked_up";
  if (
    s === "waiting" ||
    s === "pending" ||
    s === "driver_assigned" ||
    s === "accepted" ||
    s === "arrived_pickup" ||
    s === "confirmed"
  ) {
    return "confirmed";
  }
  return "unknown";
}

type DeliveryRow = {
  trackingNumber?: string | null;
  status?: string | null;
  deliveryCity?: string | null;
  pickupCity?: string | null;
  country?: string | null;
  createdAt?: Date | string | null;
  acceptedAt?: Date | string | null;
  pickedUpAt?: Date | string | null;
  arrivedAt?: Date | string | null;
  deliveredAt?: Date | string | null;
  updatedAt?: Date | string | null;
};

function iso(value?: Date | string | null): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toISOString();
}

/** Build public shipment from real delivery timestamps only. */
export function toPublicTrackingShipment(
  delivery: DeliveryRow,
  extras?: {
    driverFirstName?: string | null;
    driverVehicleType?: string | null;
    estimatedMinutes?: number | null;
    estimatedDelivery?: string | null;
  },
): PublicTrackingShipment {
  const trackingNumber = normalizeTrackingNumber(String(delivery.trackingNumber || ""));
  const status = mapDeliveryStatusToTracking(delivery.status);
  const events: PublicTrackingEvent[] = [];

  const push = (
    id: string,
    st: PublicTrackingStatus,
    title: string,
    ts?: Date | string | null,
    description?: string,
  ) => {
    const stamp = iso(ts);
    if (!stamp) return;
    events.push({ id, status: st, title, description, timestamp: stamp });
  };

  push("confirmed", "confirmed", "Order confirmed", delivery.createdAt);
  push("accepted", "confirmed", "Driver assigned", delivery.acceptedAt);
  push("picked_up", "picked_up", "Package picked up", delivery.pickedUpAt);
  push("arrived", "out_for_delivery", "Out for delivery", delivery.arrivedAt);
  push("delivered", "delivered", "Delivered", delivery.deliveredAt);

  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const updatedAt =
    iso(delivery.updatedAt) ||
    iso(delivery.deliveredAt) ||
    iso(delivery.arrivedAt) ||
    iso(delivery.pickedUpAt) ||
    iso(delivery.acceptedAt) ||
    iso(delivery.createdAt);

  return {
    trackingNumber,
    status,
    estimatedDelivery: extras?.estimatedDelivery ?? null,
    estimatedMinutes:
      typeof extras?.estimatedMinutes === "number" && Number.isFinite(extras.estimatedMinutes)
        ? extras.estimatedMinutes
        : null,
    updatedAt,
    pickupCity: delivery.pickupCity ?? null,
    deliveryCity: delivery.deliveryCity ?? null,
    country: delivery.country ?? null,
    driverFirstName: extras?.driverFirstName ?? null,
    driverVehicleType: extras?.driverVehicleType ?? null,
    events,
  };
}

/** Simple IP rate limit for public tracking enumeration protection. */
const trackHits = new Map<string, { count: number; resetAt: number }>();

export function consumePublicTrackRateLimit(
  ip: string,
  opts?: { limit?: number; windowMs?: number },
): { ok: true } | { ok: false; retryAfterSec: number } {
  const limit = opts?.limit ?? 30;
  const windowMs = opts?.windowMs ?? 60_000;
  const key = ip || "unknown";
  const now = Date.now();
  const row = trackHits.get(key);
  if (!row || row.resetAt <= now) {
    trackHits.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (row.count >= limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((row.resetAt - now) / 1000)) };
  }
  row.count += 1;
  return { ok: true };
}
