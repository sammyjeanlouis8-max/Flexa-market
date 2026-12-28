/**
 * Shared public shipment tracking contract (native).
 * Maps Flexa FM delivery statuses without fabricating events/dates.
 */

export type TrackingStatus =
  | "confirmed"
  | "picked_up"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "exception"
  | "cancelled"
  | "unknown";

export type TrackingEvent = {
  id: string;
  status: TrackingStatus;
  title: string;
  description?: string;
  timestamp: string;
};

export type TrackingShipment = {
  trackingNumber: string;
  status: TrackingStatus;
  estimatedDelivery?: string | null;
  estimatedMinutes?: number | null;
  updatedAt?: string | null;
  productName?: string | null;
  productImage?: string | null;
  /** Never expose on public anonymous responses — owners only. */
  deliveryId?: number | null;
  pickupCity?: string | null;
  deliveryCity?: string | null;
  country?: string | null;
  driverFirstName?: string | null;
  driverVehicleType?: string | null;
  events: TrackingEvent[];
};

export const TRACKING_STEPS = [
  { key: "confirmed", labelKey: "tracking_stepConfirmed", label: "Confirmed" },
  { key: "picked_up", labelKey: "tracking_stepPickedUp", label: "Picked Up" },
  { key: "in_transit", labelKey: "tracking_stepInTransit", label: "In Transit" },
  { key: "out_for_delivery", labelKey: "tracking_stepOutForDelivery", label: "Out for Delivery" },
  { key: "delivered", labelKey: "tracking_stepDelivered", label: "Delivered" },
] as const;

export const TRACKING_COLORS = {
  primary: "#146C43",
  dark: "#0F5434",
  green: "#07883D",
  mint: "#E8F7EE",
  background: "#F5F7F9",
  surface: "#FFFFFF",
  border: "#E2E8F0",
  text: "#111827",
  muted: "#64748B",
  error: "#B91C1C",
};

export function normalizeTrackingNumber(value: string) {
  return String(value || "").trim().toUpperCase();
}

/** Align with server FM generator + public GET validation (FM- + body). */
export function validTrackingNumber(value: string) {
  return /^FM-[A-Z0-9]{3,64}$/.test(normalizeTrackingNumber(value));
}

export function trackingProgress(status: TrackingStatus) {
  return TRACKING_STEPS.findIndex((step) => step.key === status);
}

export function formatTrackingDate(value?: string | null, locale = "en-US") {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleString(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function mapDeliveryStatusToTracking(raw: string | null | undefined): TrackingStatus {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_");
  if (!s) return "unknown";
  if (s === "delivered" || s === "completed") return "delivered";
  if (s === "cancelled" || s === "canceled") return "cancelled";
  if (s === "exception" || s === "failed" || s === "returned") return "exception";
  if (s === "arrived" || s === "out_for_delivery" || s === "arrived_dropoff") return "out_for_delivery";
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

export function statusLabel(status: TrackingStatus): string {
  switch (status) {
    case "confirmed":
      return "Confirmed";
    case "picked_up":
      return "Picked Up";
    case "in_transit":
      return "In Transit";
    case "out_for_delivery":
      return "Out for Delivery";
    case "delivered":
      return "Delivered";
    case "exception":
      return "Exception";
    case "cancelled":
      return "Cancelled";
    default:
      return "Unknown";
  }
}

export function statusHint(status: TrackingStatus): string {
  switch (status) {
    case "confirmed":
      return "Your order is confirmed.";
    case "picked_up":
      return "Your package has been picked up.";
    case "in_transit":
      return "Your package is on the way.";
    case "out_for_delivery":
      return "Your package is out for delivery.";
    case "delivered":
      return "Package delivered.";
    case "exception":
      return "There is an issue with this shipment.";
    case "cancelled":
      return "This shipment was cancelled.";
    default:
      return "Status updating…";
  }
}

type PublicDeliveryPayload = {
  id?: number;
  trackingNumber?: string | null;
  status?: string | null;
  deliveryCity?: string | null;
  pickupCity?: string | null;
  country?: string | null;
  createdAt?: string | null;
  acceptedAt?: string | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  arrivedAt?: string | null;
  driverFirstName?: string | null;
  driverVehicleType?: string | null;
  estimatedMinutes?: number | null;
  estimatedDelivery?: string | null;
  productName?: string | null;
  productImage?: string | null;
  updatedAt?: string | null;
};

/** Build TrackingShipment from public/auth delivery JSON — only real timestamps become events. */
export function adaptPublicDeliveryToShipment(
  delivery: PublicDeliveryPayload,
  opts?: { includeDeliveryId?: boolean },
): TrackingShipment {
  const trackingNumber = normalizeTrackingNumber(String(delivery.trackingNumber || ""));
  const status = mapDeliveryStatusToTracking(delivery.status);
  const events: TrackingEvent[] = [];

  const push = (id: string, st: TrackingStatus, title: string, ts?: string | null, description?: string) => {
    if (!ts) return;
    const d = new Date(ts);
    if (!Number.isFinite(d.getTime())) return;
    events.push({ id, status: st, title, description, timestamp: d.toISOString() });
  };

  push("confirmed", "confirmed", "Order confirmed", delivery.createdAt);
  push("accepted", "confirmed", "Driver assigned", delivery.acceptedAt);
  push("picked_up", "picked_up", "Package picked up", delivery.pickedUpAt);
  push("arrived", "out_for_delivery", "Out for delivery", delivery.arrivedAt);
  push("delivered", "delivered", "Delivered", delivery.deliveredAt);

  events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const updatedAt =
    delivery.updatedAt ||
    delivery.deliveredAt ||
    delivery.arrivedAt ||
    delivery.pickedUpAt ||
    delivery.acceptedAt ||
    delivery.createdAt ||
    null;

  return {
    trackingNumber,
    status,
    estimatedDelivery: delivery.estimatedDelivery ?? null,
    estimatedMinutes:
      typeof delivery.estimatedMinutes === "number" && Number.isFinite(delivery.estimatedMinutes)
        ? delivery.estimatedMinutes
        : null,
    updatedAt,
    productName: delivery.productName ?? null,
    productImage: delivery.productImage ?? null,
    deliveryId: opts?.includeDeliveryId ? delivery.id ?? null : null,
    pickupCity: delivery.pickupCity ?? null,
    deliveryCity: delivery.deliveryCity ?? null,
    country: delivery.country ?? null,
    driverFirstName: delivery.driverFirstName ?? null,
    driverVehicleType: delivery.driverVehicleType ?? null,
    events,
  };
}

export function parseDeliveryId(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value);
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export class TrackingRequestError extends Error {
  constructor(public status: number, message?: string) {
    super(message || `Tracking request failed: ${status}`);
  }
}

export type TrackingLookup = (
  number: string,
  signal: AbortSignal,
) => Promise<TrackingShipment>;
