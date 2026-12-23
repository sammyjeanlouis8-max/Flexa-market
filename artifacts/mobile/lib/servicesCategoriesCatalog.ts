/**
 * Canonical Flexa Services marketplace categories (local + digital).
 * Keep in sync with api-server + marketplace catalogs.
 */

export type ServicesDomain = "local" | "digital";

export type ServicesPrimaryCategoryDef = {
  slug: string;
  labelKey: string;
  href: string;
  /** Bundle key — resolved via servicesCategoryImages */
  photoSlug: string;
  featuredOnHome: boolean;
  glyph: string;
  color: string;
  domain: ServicesDomain;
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
  "pen-tool": "edit-2",
  aperture: "aperture",
  globe: "globe",
  film: "film",
  "trending-up": "trending-up",
  "share-2": "share-2",
  type: "type",
  mic: "mic",
  music: "music",
  "edit-3": "edit-3",
  headphones: "headphones",
  search: "search",
  cpu: "cpu",
  "life-buoy": "life-buoy",
};

export const SERVICES_PRIMARY_CATEGORIES: ServicesPrimaryCategoryDef[] = [
  { slug: "plumbing", labelKey: "services_catPlumbing", href: "/services/c/plumbing", photoSlug: "plumbing", featuredOnHome: true, glyph: "droplet", color: "#0EA5E9", domain: "local" },
  { slug: "electrical", labelKey: "services_catElectrical", href: "/services/c/electrical", photoSlug: "electrical", featuredOnHome: true, glyph: "zap", color: "#F59E0B", domain: "local" },
  { slug: "auto-repair", labelKey: "services_catAutoRepair", href: "/services/c/auto-repair", photoSlug: "auto-repair", featuredOnHome: true, glyph: "tool", color: "#EF4444", domain: "local" },
  { slug: "construction", labelKey: "services_catConstruction", href: "/services/c/construction", photoSlug: "construction", featuredOnHome: true, glyph: "hard-hat", color: "#F97316", domain: "local" },
  { slug: "masonry", labelKey: "services_catMasonry", href: "/services/c/masonry", photoSlug: "masonry", featuredOnHome: false, glyph: "layers", color: "#78716C", domain: "local" },
  { slug: "carpentry", labelKey: "services_catCarpentry", href: "/services/c/carpentry", photoSlug: "carpentry", featuredOnHome: false, glyph: "hammer", color: "#A16207", domain: "local" },
  { slug: "painting", labelKey: "services_catPainting", href: "/services/c/painting", photoSlug: "painting", featuredOnHome: true, glyph: "paintbrush", color: "#8B5CF6", domain: "local" },
  { slug: "cleaning", labelKey: "services_catCleaning", href: "/services/c/cleaning", photoSlug: "cleaning", featuredOnHome: true, glyph: "sparkles", color: "#14B8A6", domain: "local" },
  { slug: "appliance-repair", labelKey: "services_catApplianceRepair", href: "/services/c/appliance-repair", photoSlug: "appliance-repair", featuredOnHome: false, glyph: "settings", color: "#64748B", domain: "local" },
  { slug: "air-conditioning", labelKey: "services_catAirConditioning", href: "/services/c/air-conditioning", photoSlug: "air-conditioning", featuredOnHome: true, glyph: "wind", color: "#06B6D4", domain: "local" },
  { slug: "gardening", labelKey: "services_catGardening", href: "/services/c/gardening", photoSlug: "gardening", featuredOnHome: false, glyph: "leaf", color: "#22C55E", domain: "local" },
  { slug: "moving", labelKey: "services_catMoving", href: "/services/c/moving", photoSlug: "moving", featuredOnHome: true, glyph: "truck", color: "#3B82F6", domain: "local", mobileDelivery: true },
  { slug: "welding", labelKey: "services_catWelding", href: "/services/c/welding", photoSlug: "welding", featuredOnHome: false, glyph: "flame", color: "#EA580C", domain: "local" },
  { slug: "computer-repair", labelKey: "services_catComputerRepair", href: "/services/c/computer-repair", photoSlug: "computer-repair", featuredOnHome: false, glyph: "monitor", color: "#6366F1", domain: "local" },
  { slug: "phone-repair", labelKey: "services_catPhoneRepair", href: "/services/c/phone-repair", photoSlug: "phone-repair", featuredOnHome: false, glyph: "smartphone", color: "#EC4899", domain: "local" },
  { slug: "handyman", labelKey: "services_catHandyman", href: "/services/c/handyman", photoSlug: "handyman", featuredOnHome: false, glyph: "wrench", color: "#0D9488", domain: "local" },
  { slug: "locksmith", labelKey: "services_catLocksmith", href: "/services/c/locksmith", photoSlug: "locksmith", featuredOnHome: false, glyph: "key", color: "#CA8A04", domain: "local" },
  { slug: "roofing", labelKey: "services_catRoofing", href: "/services/c/roofing", photoSlug: "roofing", featuredOnHome: false, glyph: "home", color: "#B45309", domain: "local" },
  { slug: "pest-control", labelKey: "services_catPestControl", href: "/services/c/pest-control", photoSlug: "pest-control", featuredOnHome: false, glyph: "bug", color: "#65A30D", domain: "local" },
  { slug: "other-services", labelKey: "services_catOtherLocalServices", href: "/services/c/other-services", photoSlug: "other-services", featuredOnHome: false, glyph: "more-horizontal", color: "#475569", domain: "local" },

  { slug: "graphic-design", labelKey: "services_catGraphicDesign", href: "/services/digital?category=graphic-design", photoSlug: "graphic-design", featuredOnHome: true, glyph: "pen-tool", color: "#EC4899", domain: "digital" },
  { slug: "logo-design", labelKey: "services_catLogoDesign", href: "/services/digital?category=logo-design", photoSlug: "logo-design", featuredOnHome: true, glyph: "aperture", color: "#F43F5E", domain: "digital" },
  { slug: "website-development", labelKey: "services_catWebsiteDevelopment", href: "/services/digital?category=website-development", photoSlug: "website-development", featuredOnHome: true, glyph: "globe", color: "#2563EB", domain: "digital" },
  { slug: "mobile-app-development", labelKey: "services_catMobileAppDevelopment", href: "/services/digital?category=mobile-app-development", photoSlug: "mobile-app-development", featuredOnHome: true, glyph: "smartphone", color: "#7C3AED", domain: "digital" },
  { slug: "software-development", labelKey: "services_catSoftwareDevelopment", href: "/services/digital?category=software-development", photoSlug: "website-development", featuredOnHome: true, glyph: "cpu", color: "#1D4ED8", domain: "digital" },
  { slug: "video-editing", labelKey: "services_catVideoEditing", href: "/services/digital?category=video-editing", photoSlug: "video-editing", featuredOnHome: true, glyph: "film", color: "#DB2777", domain: "digital" },
  { slug: "digital-marketing", labelKey: "services_catDigitalMarketing", href: "/services/digital?category=digital-marketing", photoSlug: "digital-marketing", featuredOnHome: true, glyph: "trending-up", color: "#EA580C", domain: "digital" },
  { slug: "social-media-management", labelKey: "services_catSocialMediaManagement", href: "/services/digital?category=social-media-management", photoSlug: "social-media-management", featuredOnHome: false, glyph: "share-2", color: "#0EA5E9", domain: "digital" },
  { slug: "seo", labelKey: "services_catSeo", href: "/services/digital?category=seo", photoSlug: "seo", featuredOnHome: false, glyph: "search", color: "#16A34A", domain: "digital" },
  { slug: "translation", labelKey: "services_catTranslation", href: "/services/digital?category=translation", photoSlug: "translation", featuredOnHome: false, glyph: "type", color: "#059669", domain: "digital" },
  { slug: "writing", labelKey: "services_catContentWriting", href: "/services/digital?category=writing", photoSlug: "writing", featuredOnHome: false, glyph: "edit-3", color: "#475569", domain: "digital" },
  { slug: "virtual-assistant", labelKey: "services_catVirtualAssistant", href: "/services/digital?category=virtual-assistant", photoSlug: "virtual-assistant", featuredOnHome: false, glyph: "headphones", color: "#0891B2", domain: "digital" },
  { slug: "voice-over", labelKey: "services_catVoiceOver", href: "/services/digital?category=voice-over", photoSlug: "voice-over", featuredOnHome: false, glyph: "mic", color: "#9333EA", domain: "digital" },
  { slug: "music-production", labelKey: "services_catMusicProduction", href: "/services/digital?category=music-production", photoSlug: "music-production", featuredOnHome: false, glyph: "music", color: "#C026D3", domain: "digital" },
  { slug: "ai-services", labelKey: "services_catAiServices", href: "/services/digital?category=ai-services", photoSlug: "ai-services", featuredOnHome: false, glyph: "cpu", color: "#4F46E5", domain: "digital" },
  { slug: "it-support", labelKey: "services_catItSupport", href: "/services/digital?category=it-support", photoSlug: "it-support", featuredOnHome: false, glyph: "life-buoy", color: "#0F766E", domain: "digital" },
  { slug: "other-digital-services", labelKey: "services_catOtherDigitalServices", href: "/services/digital?category=other-digital-services", photoSlug: "other-services", featuredOnHome: false, glyph: "more-horizontal", color: "#64748B", domain: "digital" },
];

export const SERVICES_LOCAL_CATEGORIES = SERVICES_PRIMARY_CATEGORIES.filter((c) => c.domain === "local");
export const SERVICES_DIGITAL_CATEGORIES = SERVICES_PRIMARY_CATEGORIES.filter((c) => c.domain === "digital");
export const SERVICES_HOME_CATEGORIES = SERVICES_LOCAL_CATEGORIES.filter((c) => c.featuredOnHome);
export const SERVICES_HOME_DIGITAL_CATEGORIES = SERVICES_DIGITAL_CATEGORIES.filter((c) => c.featuredOnHome);

export function servicesCategoryBySlug(slug: string): ServicesPrimaryCategoryDef | undefined {
  return SERVICES_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}
