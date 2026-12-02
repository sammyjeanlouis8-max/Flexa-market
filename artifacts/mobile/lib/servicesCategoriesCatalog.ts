/**
 * Canonical Flexa Services marketplace categories (20 primary).
 * Keep in sync with api-server + marketplace catalogs.
 */

export type ServicesPrimaryCategoryDef = {
  slug: string;
  labelKey: string;
  href: string;
  photo: string;
  featuredOnHome: boolean;
  /** Feather glyph (may be remapped in tile if catalog uses lucide-ish names). */
  glyph: string;
  color: string;
  mobileDelivery?: boolean;
};

/** Map catalog glyphs → valid Expo Feather icon names. */
export const SERVICES_FEATHER_GLYPH: Record<string, string> = {
  droplet: "droplet",
  zap: "zap",
  tool: "tool",
  "hard-hat": "briefcase",
  layers: "layers",
  hammer: "tool",
  paintbrush: "edit-3",
  sparkles: "star",
  settings: "settings",
  wind: "wind",
  leaf: "sun",
  truck: "truck",
  flame: "zap",
  monitor: "monitor",
  smartphone: "smartphone",
  wrench: "tool",
  key: "key",
  home: "home",
  bug: "alert-triangle",
  "more-horizontal": "more-horizontal",
};

export const SERVICES_PRIMARY_CATEGORIES: ServicesPrimaryCategoryDef[] = [
  { slug: "plumbing", labelKey: "services_catPlumbing", href: "/services/c/plumbing", photo: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, glyph: "droplet", color: "#0EA5E9" },
  { slug: "electrical", labelKey: "services_catElectrical", href: "/services/c/electrical", photo: "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, glyph: "zap", color: "#F59E0B" },
  { slug: "auto-repair", labelKey: "services_catAutoRepair", href: "/services/c/auto-repair", photo: "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, glyph: "tool", color: "#EF4444" },
  { slug: "construction", labelKey: "services_catConstruction", href: "/services/c/construction", photo: "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, glyph: "hard-hat", color: "#F97316" },
  { slug: "masonry", labelKey: "services_catMasonry", href: "/services/c/masonry", photo: "https://images.unsplash.com/photo-1590496793929-36417d31186e?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, glyph: "layers", color: "#78716C" },
  { slug: "carpentry", labelKey: "services_catCarpentry", href: "/services/c/carpentry", photo: "https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, glyph: "hammer", color: "#A16207" },
  { slug: "painting", labelKey: "services_catPainting", href: "/services/c/painting", photo: "https://images.unsplash.com/photo-1562259949-e8e7689d7828?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "paintbrush", color: "#8B5CF6" },
  { slug: "cleaning", labelKey: "services_catCleaning", href: "/services/c/cleaning", photo: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "sparkles", color: "#14B8A6" },
  { slug: "appliance-repair", labelKey: "services_catApplianceRepair", href: "/services/c/appliance-repair", photo: "https://images.unsplash.com/photo-1556911220-bff31c875db4?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "settings", color: "#64748B" },
  { slug: "air-conditioning", labelKey: "services_catAirConditioning", href: "/services/c/air-conditioning", photo: "https://images.unsplash.com/photo-1631545806609-1c6c0f0e0f0e?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "wind", color: "#06B6D4" },
  { slug: "gardening", labelKey: "services_catGardening", href: "/services/c/gardening", photo: "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "leaf", color: "#22C55E" },
  { slug: "moving", labelKey: "services_catMoving", href: "/services/c/moving", photo: "https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "truck", color: "#3B82F6", mobileDelivery: true },
  { slug: "welding", labelKey: "services_catWelding", href: "/services/c/welding", photo: "https://images.unsplash.com/photo-1504328345606-18bbc8c9d7d1?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "flame", color: "#EA580C" },
  { slug: "computer-repair", labelKey: "services_catComputerRepair", href: "/services/c/computer-repair", photo: "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "monitor", color: "#6366F1" },
  { slug: "phone-repair", labelKey: "services_catPhoneRepair", href: "/services/c/phone-repair", photo: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "smartphone", color: "#EC4899" },
  { slug: "handyman", labelKey: "services_catHandyman", href: "/services/c/handyman", photo: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "wrench", color: "#0D9488" },
  { slug: "locksmith", labelKey: "services_catLocksmith", href: "/services/c/locksmith", photo: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "key", color: "#CA8A04" },
  { slug: "roofing", labelKey: "services_catRoofing", href: "/services/c/roofing", photo: "https://images.unsplash.com/photo-1632759145351-1d592919f022?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "home", color: "#B45309" },
  { slug: "pest-control", labelKey: "services_catPestControl", href: "/services/c/pest-control", photo: "https://images.unsplash.com/photo-1563453392212-326f5e854473?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "bug", color: "#65A30D" },
  { slug: "other-services", labelKey: "services_catOtherServices", href: "/services/c/other-services", photo: "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, glyph: "more-horizontal", color: "#475569" },
];

export const SERVICES_HOME_CATEGORIES = SERVICES_PRIMARY_CATEGORIES.filter((c) => c.featuredOnHome);

export function servicesCategoryBySlug(slug: string): ServicesPrimaryCategoryDef | undefined {
  return SERVICES_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}
