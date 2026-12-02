/**
 * Canonical Flexa Services marketplace categories (20 primary).
 * Keep in sync with api-server/src/lib/servicesCategoriesCatalog.ts
 */

export type ServicesPrimaryCategoryDef = {
  slug: string;
  id: string;
  labelKey: string;
  href: string;
  photo: string;
  featuredOnHome: boolean;
  icon: string;
  color: string;
  mobileDelivery?: boolean;
};

export const SERVICES_PRIMARY_CATEGORIES: ServicesPrimaryCategoryDef[] = [
  { slug: "plumbing", id: "plumbing", labelKey: "services.catPlumbing", href: "/services/c/plumbing", photo: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, icon: "droplet", color: "#0EA5E9" },
  { slug: "electrical", id: "electrical", labelKey: "services.catElectrical", href: "/services/c/electrical", photo: "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, icon: "zap", color: "#F59E0B" },
  { slug: "auto-repair", id: "auto_repair", labelKey: "services.catAutoRepair", href: "/services/c/auto-repair", photo: "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, icon: "wrench", color: "#EF4444" },
  { slug: "construction", id: "construction", labelKey: "services.catConstruction", href: "/services/c/construction", photo: "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, icon: "hard-hat", color: "#F97316" },
  { slug: "masonry", id: "masonry", labelKey: "services.catMasonry", href: "/services/c/masonry", photo: "https://images.unsplash.com/photo-1590496793929-36417d31186e?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, icon: "layers", color: "#78716C" },
  { slug: "carpentry", id: "carpentry", labelKey: "services.catCarpentry", href: "/services/c/carpentry", photo: "https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=900&q=80", featuredOnHome: true, icon: "hammer", color: "#A16207" },
  { slug: "painting", id: "painting", labelKey: "services.catPainting", href: "/services/c/painting", photo: "https://images.unsplash.com/photo-1562259949-e8e7689d7828?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "paintbrush", color: "#8B5CF6" },
  { slug: "cleaning", id: "cleaning", labelKey: "services.catCleaning", href: "/services/c/cleaning", photo: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "sparkles", color: "#14B8A6" },
  { slug: "appliance-repair", id: "appliance_repair", labelKey: "services.catApplianceRepair", href: "/services/c/appliance-repair", photo: "https://images.unsplash.com/photo-1556911220-bff31c875db4?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "settings", color: "#64748B" },
  { slug: "air-conditioning", id: "air_conditioning", labelKey: "services.catAirConditioning", href: "/services/c/air-conditioning", photo: "https://images.unsplash.com/photo-1631545806609-1c6c0f0e0f0e?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "wind", color: "#06B6D4" },
  { slug: "gardening", id: "gardening", labelKey: "services.catGardening", href: "/services/c/gardening", photo: "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "leaf", color: "#22C55E" },
  { slug: "moving", id: "moving", labelKey: "services.catMoving", href: "/services/c/moving", photo: "https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "truck", color: "#3B82F6", mobileDelivery: true },
  { slug: "welding", id: "welding", labelKey: "services.catWelding", href: "/services/c/welding", photo: "https://images.unsplash.com/photo-1504328345606-18bbc8c9d7d1?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "flame", color: "#EA580C" },
  { slug: "computer-repair", id: "computer_repair", labelKey: "services.catComputerRepair", href: "/services/c/computer-repair", photo: "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "monitor", color: "#6366F1" },
  { slug: "phone-repair", id: "phone_repair", labelKey: "services.catPhoneRepair", href: "/services/c/phone-repair", photo: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "smartphone", color: "#EC4899" },
  { slug: "handyman", id: "handyman", labelKey: "services.catHandyman", href: "/services/c/handyman", photo: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "wrench", color: "#0D9488" },
  { slug: "locksmith", id: "locksmith", labelKey: "services.catLocksmith", href: "/services/c/locksmith", photo: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "key", color: "#CA8A04" },
  { slug: "roofing", id: "roofing", labelKey: "services.catRoofing", href: "/services/c/roofing", photo: "https://images.unsplash.com/photo-1632759145351-1d592919f022?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "home", color: "#B45309" },
  { slug: "pest-control", id: "pest_control", labelKey: "services.catPestControl", href: "/services/c/pest-control", photo: "https://images.unsplash.com/photo-1563453392212-326f5e854473?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "bug", color: "#65A30D" },
  { slug: "other-services", id: "other_services", labelKey: "services.catOtherServices", href: "/services/c/other-services", photo: "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=900&q=80", featuredOnHome: false, icon: "more-horizontal", color: "#475569" },
];

export const SERVICES_HOME_CATEGORIES = SERVICES_PRIMARY_CATEGORIES.filter((c) => c.featuredOnHome);

export function servicesCategoryBySlug(slug: string): ServicesPrimaryCategoryDef | undefined {
  return SERVICES_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}
