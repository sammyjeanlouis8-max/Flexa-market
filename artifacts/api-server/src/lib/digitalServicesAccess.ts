/**
 * Digital Services access + order state machine.
 * Keep DIGITAL_SERVICES_CHECKOUT_ENABLED in sync with marketplace + mobile.
 *
 * Checkout stays OFF until compliance Phase 10 (Stripe digital goods / IAP policy).
 * Do not invent native IAP enablement for digital goods.
 */

/** When false, order creation / payment endpoints return 403 DIGITAL_CHECKOUT_DISABLED. */
export const DIGITAL_SERVICES_CHECKOUT_ENABLED = false;

/** Digital Services catalog browse is available; checkout is gated separately. */
export const DIGITAL_SERVICES_PUBLIC_LAUNCH = true;

export const DIGITAL_ORDER_STATUSES = [
  "awaiting_payment",
  "awaiting_requirements",
  "confirmed",
  "in_progress",
  "delivered",
  "revision_requested",
  "completed",
  "cancelled",
  "disputed",
  "refunded",
] as const;

export type DigitalOrderStatus = (typeof DIGITAL_ORDER_STATUSES)[number];

export const DIGITAL_LISTING_STATUSES = [
  "draft",
  "published",
  "paused",
  "rejected",
] as const;

export type DigitalListingStatus = (typeof DIGITAL_LISTING_STATUSES)[number];

export const DIGITAL_PACKAGE_TIERS = ["basic", "standard", "premium"] as const;
export type DigitalPackageTier = (typeof DIGITAL_PACKAGE_TIERS)[number];

/**
 * Strict backend state machine for digital orders.
 * No shipping-address transitions — fulfillment is file/delivery based.
 */
export const DIGITAL_ORDER_TRANSITIONS: Record<string, string[]> = {
  awaiting_payment: ["awaiting_requirements", "cancelled", "refunded"],
  awaiting_requirements: ["confirmed", "cancelled", "disputed"],
  confirmed: ["in_progress", "cancelled", "disputed"],
  in_progress: ["delivered", "cancelled", "disputed"],
  delivered: ["revision_requested", "completed", "disputed"],
  revision_requested: ["in_progress", "cancelled", "disputed"],
  completed: [],
  cancelled: [],
  disputed: ["completed", "refunded", "cancelled"],
  refunded: [],
};

export function canTransitionDigitalOrder(from: string, to: string): boolean {
  const fromStatus = String(from || "").trim().toLowerCase();
  const toStatus = String(to || "").trim().toLowerCase();
  const allowed = DIGITAL_ORDER_TRANSITIONS[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

/** Who may initiate a given transition (buyer / seller / admin / system). */
export const DIGITAL_ORDER_TRANSITION_ACTORS: Record<string, Record<string, Array<"buyer" | "seller" | "admin" | "system">>> = {
  awaiting_payment: {
    awaiting_requirements: ["system", "admin"],
    cancelled: ["buyer", "admin"],
    refunded: ["admin", "system"],
  },
  awaiting_requirements: {
    confirmed: ["seller", "admin"],
    cancelled: ["buyer", "seller", "admin"],
    disputed: ["buyer", "seller", "admin"],
  },
  confirmed: {
    in_progress: ["seller", "admin"],
    cancelled: ["buyer", "seller", "admin"],
    disputed: ["buyer", "seller", "admin"],
  },
  in_progress: {
    delivered: ["seller", "admin"],
    cancelled: ["buyer", "seller", "admin"],
    disputed: ["buyer", "seller", "admin"],
  },
  delivered: {
    revision_requested: ["buyer", "admin"],
    completed: ["buyer", "admin", "system"],
    disputed: ["buyer", "seller", "admin"],
  },
  revision_requested: {
    in_progress: ["seller", "admin"],
    cancelled: ["buyer", "seller", "admin"],
    disputed: ["buyer", "seller", "admin"],
  },
  disputed: {
    completed: ["admin"],
    refunded: ["admin", "system"],
    cancelled: ["admin"],
  },
};

export function canActorTransitionDigitalOrder(
  from: string,
  to: string,
  actor: "buyer" | "seller" | "admin" | "system",
): boolean {
  if (!canTransitionDigitalOrder(from, to)) return false;
  const fromStatus = String(from || "").trim().toLowerCase();
  const toStatus = String(to || "").trim().toLowerCase();
  const actors = DIGITAL_ORDER_TRANSITION_ACTORS[fromStatus]?.[toStatus];
  if (!actors) return false;
  return actors.includes(actor);
}

export function assertDigitalCheckoutEnabled(): { ok: true } | { ok: false; code: "DIGITAL_CHECKOUT_DISABLED"; error: string } {
  if (DIGITAL_SERVICES_CHECKOUT_ENABLED) return { ok: true };
  return {
    ok: false,
    code: "DIGITAL_CHECKOUT_DISABLED",
    error: "Digital Services checkout is temporarily disabled for compliance review",
  };
}

export const DIGITAL_SERVICE_CATEGORY_SEEDS: Array<{
  slug: string;
  nameEn: string;
  nameFr: string;
  nameHt: string;
  nameEs: string;
  sortOrder: number;
}> = [
  { slug: "graphics-design", nameEn: "Graphics & Design", nameFr: "Graphisme & Design", nameHt: "Grafik & Design", nameEs: "Gráficos y Diseño", sortOrder: 1 },
  { slug: "programming-tech", nameEn: "Programming & Tech", nameFr: "Programmation & Tech", nameHt: "Pwogramasyon & Tech", nameEs: "Programación y Tecnología", sortOrder: 2 },
  { slug: "digital-marketing", nameEn: "Digital Marketing", nameFr: "Marketing digital", nameHt: "Maketing dijital", nameEs: "Marketing digital", sortOrder: 3 },
  { slug: "video-animation", nameEn: "Video & Animation", nameFr: "Vidéo & Animation", nameHt: "Videyo & Animasyon", nameEs: "Video y Animación", sortOrder: 4 },
  { slug: "music-audio", nameEn: "Music & Audio", nameFr: "Musique & Audio", nameHt: "Mizik & Odio", nameEs: "Música y Audio", sortOrder: 5 },
  { slug: "writing-translation", nameEn: "Writing & Translation", nameFr: "Rédaction & Traduction", nameHt: "Ekriti & Tradiksyon", nameEs: "Escritura y Traducción", sortOrder: 6 },
  { slug: "ai-services", nameEn: "AI Services", nameFr: "Services IA", nameHt: "Sèvis IA", nameEs: "Servicios de IA", sortOrder: 7 },
  { slug: "business-services", nameEn: "Business Services", nameFr: "Services aux entreprises", nameHt: "Sèvis biznis", nameEs: "Servicios empresariales", sortOrder: 8 },
  { slug: "virtual-assistance", nameEn: "Virtual Assistance", nameFr: "Assistance virtuelle", nameHt: "Asistans vityèl", nameEs: "Asistencia virtual", sortOrder: 9 },
  { slug: "website-development", nameEn: "Website Development", nameFr: "Développement web", nameHt: "Devlopman sitwèb", nameEs: "Desarrollo web", sortOrder: 10 },
  { slug: "mobile-app-development", nameEn: "Mobile App Development", nameFr: "Développement d'apps mobiles", nameHt: "Devlopman app mobil", nameEs: "Desarrollo de apps móviles", sortOrder: 11 },
  { slug: "social-media-management", nameEn: "Social Media Management", nameFr: "Gestion des réseaux sociaux", nameHt: "Jesyon rezo sosyal", nameEs: "Gestión de redes sociales", sortOrder: 12 },
];
