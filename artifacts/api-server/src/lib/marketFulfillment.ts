import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import {
  genDeliveryCode,
  pinExpiresAt,
  resolvePinLockoutMs,
  resolvePinMaxAttempts,
} from "./deliverySecurity";

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new MarketError(message);
}
export class MarketError extends Error {}
export const text = z.string().trim().min(1).max(300);
export const country = z.string().regex(/^[A-Z]{2}$/);
export const region = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9 -]{1,60}$/);
export const address = z
  .object({ country, region, city: text, street: text, postal: text.max(20) })
  .strict();
const minor = z.number().int().min(0).max(99999999);
export const termsSchema = z
  .object({
    pickup: z.boolean(),
    personal: z.boolean(),
    carrier: z.boolean(),
    location: address,
    instructions: text.or(z.literal("")),
    hours: text,
    restrictions: text.or(z.literal("")),
    areas: z.array(text.max(80)).max(100),
    radiusKm: z.number().positive().max(20000).nullable(),
    delivery: minor,
    freeFrom: minor.nullable(),
    preparation: text,
    estimate: text,
    currency: z.string().regex(/^[A-Z]{3}$/),
  })
  .strict()
  .refine((t) => t.pickup || t.personal || t.carrier)
  .refine((t) => !(t.personal || t.carrier) || t.areas.length > 0);
export type Terms = z.infer<typeof termsSchema>;
export const selection = z
  .object({
    seller: z.number().int().positive(),
    items: z
      .array(
        z
          .object({
            id: z.number().int().positive(),
            qty: z.number().int().positive().max(999),
          })
          .strict(),
      )
      .min(1)
      .max(40),
    method: z.enum(["pickup", "personal", "carrier"]),
    destination: address.optional(),
    unattended: z.boolean().default(false),
    instructions: z.string().trim().max(300).default(""),
  })
  .strict()
  .refine((x) => new Set(x.items.map((i) => i.id)).size === x.items.length);
export type Selection = z.infer<typeof selection>;
export function iso(value?: string | null) {
  const v =
    value
      ?.normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .trim()
      .toUpperCase() || "";
  const aliases: Record<string, string> = {
    USA: "US",
    "UNITED STATES": "US",
    HAITI: "HT",
    AYITI: "HT",
    "DOMINICAN REPUBLIC": "DO",
    "REPUBLICA DOMINICANA": "DO",
  };
  return aliases[v] ?? v;
}
export function fulfill(
  t: Terms,
  s: Selection,
  subtotal: number,
  unattendedEligible: boolean,
  distanceKm?: number,
) {
  check(t[s.method], "UNAVAILABLE");
  check(
    !s.unattended ||
      (s.method === "personal" && unattendedEligible && s.instructions),
    "HANDOVER_REQUIRED",
  );
  if (s.method === "pickup") {
    check(!s.destination, "INVALID_ADDRESS");
    return { delivery: 0, location: t.location };
  }
  const d = s.destination;
  check(d && d.country === t.location.country, "COUNTRY");
  check(
    t.areas.some(
      (area) =>
        area.trim().toUpperCase() === d.region + "/" + d.city.toUpperCase(),
    ),
    "AREA",
  );
  // Never trust a client distance or GPS coordinate.
  if (t.radiusKm !== null)
    check(
      distanceKm !== undefined &&
        Number.isFinite(distanceKm) &&
        distanceKm >= 0 &&
        distanceKm <= t.radiusKm,
      "RADIUS_UNVERIFIED",
    );
  return {
    delivery: t.freeFrom !== null && subtotal >= t.freeFrom ? 0 : t.delivery,
    location: d,
  };
}

const actions: Record<string, string[]> = {
  paid: ["confirmed"],
  confirmed: ["preparing"],
  preparing: ["ready", "out", "shipped"],
  ready: ["failed"],
  out: ["failed"],
  shipped: ["failed", "lost", "returned"],
  failed: ["rescheduled", "returned"],
  rescheduled: ["preparing"],
  delivered: ["completed"],
  picked_up: ["completed"],
};
export type State = {
  status: string;
  method: string;
  payment: string;
  dispute: string;
  refund: string;
  buyer: number;
  seller: number;
};
export function transition(row: State, actor: number, to: string) {
  check(
    row.payment === "paid" && row.dispute !== "open" && row.refund === "none",
    "ON_HOLD",
  );
  check((to === "completed" ? row.buyer : row.seller) === actor, "FORBIDDEN");
  check(actions[row.status]?.includes(to), "INVALID_TRANSITION");
  if (["ready", "out", "shipped"].includes(to))
    check(
      (
        { pickup: "ready", personal: "out", carrier: "shipped" } as Record<
          string,
          string
        >
      )[row.method] === to,
      "METHOD",
    );
  return to;
}
export function tracking(carrier: string, number: string) {
  check(/^[A-Za-z0-9-]{5,55}$/.test(number), "INVALID_TRACKING");
  // Construct fixed URLs, never redirect to seller-supplied targets.
  const urls: Record<string, string> = {
    UPS: "https://www.ups.com/track?tracknum=",
    FedEx: "https://www.fedex.com/fedextrack/?trknbr=",
    USPS: "https://tools.usps.com/go/TrackConfirmAction?tLabels=",
  };
  return {
    carrier,
    number,
    url: Object.hasOwn(urls, carrier) ? urls[carrier] + number : null,
  };
}

function key() {
  const k = Buffer.from(process.env.MARKET_PIN_KEY ?? "", "base64");
  check(k.length === 32, "PIN_CONFIGURATION");
  return k;
}
export function issuePin(id: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([
    cipher.update(genDeliveryCode()),
    cipher.final(),
  ]);
  return {
    pin_box: Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64"),
    pin_expiry: pinExpiresAt(),
  };
}
type Handover = State & {
  id: string;
  pin_box: string | null;
  pin_expiry: Date | null;
  locked_until: Date | null;
  attempts: number;
};
export function buyerPin(row: Handover, buyer: number) {
  check(row.buyer === buyer, "FORBIDDEN");
  check(
    row.pin_box &&
      row.pin_expiry &&
      row.pin_expiry.getTime() > Date.now() &&
      ["ready", "out"].includes(row.status) &&
      row.payment === "paid" &&
      row.refund === "none" &&
      row.dispute !== "open",
    "PIN_UNAVAILABLE",
  );
  const buf = Buffer.from(row.pin_box, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
  decipher.setAAD(Buffer.from(row.id));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([
    decipher.update(buf.subarray(28)),
    decipher.final(),
  ]).toString();
}
export function verifyPin(row: Handover, seller: number, input: string) {
  check(row.seller === seller, "FORBIDDEN");
  check(
    !row.locked_until || row.locked_until.getTime() <= Date.now(),
    "LOCKED",
  );
  check(/^\d{6}$/.test(input), "PIN_FORMAT");
  const ok = timingSafeEqual(
    Buffer.from(input),
    Buffer.from(buyerPin(row, row.buyer)),
  );
  const tries = row.attempts + 1;
  return {
    ok,
    attempts: ok ? 0 : tries,
    locked:
      !ok && tries >= resolvePinMaxAttempts()
        ? new Date(Date.now() + resolvePinLockoutMs())
        : null,
  };
}
