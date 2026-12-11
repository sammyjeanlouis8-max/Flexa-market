/**
 * Canonical Flexa Services marketplace categories (local + digital).
 * Keep in sync with api-server/src/lib/servicesCategoriesCatalog.ts
 *
 * Photos are bundled illustrative WebP assets — not registered providers.
 */

export type ServicesDomain = "local" | "digital";

export type ServicesPrimaryCategoryDef = {
  slug: string;
  id: string;
  labelKey: string;
  href: string;
  /** Public URL path under marketplace /public */
  photo: string;
  featuredOnHome: boolean;
  icon: string;
  color: string;
  domain: ServicesDomain;
  mobileDelivery?: boolean;
};

const catImg = (slug: string) => `/images/services/categories/${slug}.webp`;

export const SERVICES_PRIMARY_CATEGORIES: ServicesPrimaryCategoryDef[] = [
  { slug: "plumbing", id: "plumbing", labelKey: "services.catPlumbing", href: "/services/c/plumbing", photo: catImg("plumbing"), featuredOnHome: true, icon: "droplet", color: "#0EA5E9", domain: "local" },
  { slug: "electrical", id: "electrical", labelKey: "services.catElectrical", href: "/services/c/electrical", photo: catImg("electrical"), featuredOnHome: true, icon: "zap", color: "#F59E0B", domain: "local" },
  { slug: "auto-repair", id: "auto_repair", labelKey: "services.catAutoRepair", href: "/services/c/auto-repair", photo: catImg("auto-repair"), featuredOnHome: true, icon: "wrench", color: "#EF4444", domain: "local" },
  { slug: "construction", id: "construction", labelKey: "services.catConstruction", href: "/services/c/construction", photo: catImg("construction"), featuredOnHome: true, icon: "hard-hat", color: "#F97316", domain: "local" },
  { slug: "masonry", id: "masonry", labelKey: "services.catMasonry", href: "/services/c/masonry", photo: catImg("masonry"), featuredOnHome: false, icon: "layers", color: "#78716C", domain: "local" },
  { slug: "carpentry", id: "carpentry", labelKey: "services.catCarpentry", href: "/services/c/carpentry", photo: catImg("carpentry"), featuredOnHome: false, icon: "hammer", color: "#A16207", domain: "local" },
  { slug: "painting", id: "painting", labelKey: "services.catPainting", href: "/services/c/painting", photo: catImg("painting"), featuredOnHome: true, icon: "paintbrush", color: "#8B5CF6", domain: "local" },
  { slug: "cleaning", id: "cleaning", labelKey: "services.catCleaning", href: "/services/c/cleaning", photo: catImg("cleaning"), featuredOnHome: true, icon: "sparkles", color: "#14B8A6", domain: "local" },
  { slug: "appliance-repair", id: "appliance_repair", labelKey: "services.catApplianceRepair", href: "/services/c/appliance-repair", photo: catImg("appliance-repair"), featuredOnHome: false, icon: "settings", color: "#64748B", domain: "local" },
  { slug: "air-conditioning", id: "air_conditioning", labelKey: "services.catAirConditioning", href: "/services/c/air-conditioning", photo: catImg("air-conditioning"), featuredOnHome: true, icon: "wind", color: "#06B6D4", domain: "local" },
  { slug: "gardening", id: "gardening", labelKey: "services.catGardening", href: "/services/c/gardening", photo: catImg("gardening"), featuredOnHome: false, icon: "leaf", color: "#22C55E", domain: "local" },
  { slug: "moving", id: "moving", labelKey: "services.catMoving", href: "/services/c/moving", photo: catImg("moving"), featuredOnHome: true, icon: "truck", color: "#3B82F6", domain: "local", mobileDelivery: true },
  { slug: "welding", id: "welding", labelKey: "services.catWelding", href: "/services/c/welding", photo: catImg("welding"), featuredOnHome: false, icon: "flame", color: "#EA580C", domain: "local" },
  { slug: "computer-repair", id: "computer_repair", labelKey: "services.catComputerRepair", href: "/services/c/computer-repair", photo: catImg("computer-repair"), featuredOnHome: false, icon: "monitor", color: "#6366F1", domain: "local" },
  { slug: "phone-repair", id: "phone_repair", labelKey: "services.catPhoneRepair", href: "/services/c/phone-repair", photo: catImg("phone-repair"), featuredOnHome: false, icon: "smartphone", color: "#EC4899", domain: "local" },
  { slug: "handyman", id: "handyman", labelKey: "services.catHandyman", href: "/services/c/handyman", photo: catImg("handyman"), featuredOnHome: false, icon: "wrench", color: "#0D9488", domain: "local" },
  { slug: "locksmith", id: "locksmith", labelKey: "services.catLocksmith", href: "/services/c/locksmith", photo: catImg("locksmith"), featuredOnHome: false, icon: "key", color: "#CA8A04", domain: "local" },
  { slug: "roofing", id: "roofing", labelKey: "services.catRoofing", href: "/services/c/roofing", photo: catImg("roofing"), featuredOnHome: false, icon: "home", color: "#B45309", domain: "local" },
  { slug: "pest-control", id: "pest_control", labelKey: "services.catPestControl", href: "/services/c/pest-control", photo: catImg("pest-control"), featuredOnHome: false, icon: "bug", color: "#65A30D", domain: "local" },
  { slug: "other-services", id: "other_services", labelKey: "services.catOtherLocalServices", href: "/services/c/other-services", photo: catImg("other-services"), featuredOnHome: false, icon: "more-horizontal", color: "#475569", domain: "local" },

  { slug: "graphic-design", id: "graphic_design", labelKey: "services.catGraphicDesign", href: "/services/c/graphic-design", photo: catImg("graphic-design"), featuredOnHome: true, icon: "pen-tool", color: "#EC4899", domain: "digital" },
  { slug: "logo-design", id: "logo_design", labelKey: "services.catLogoDesign", href: "/services/c/logo-design", photo: catImg("logo-design"), featuredOnHome: true, icon: "aperture", color: "#F43F5E", domain: "digital" },
  { slug: "website-development", id: "website_development", labelKey: "services.catWebsiteDevelopment", href: "/services/c/website-development", photo: catImg("website-development"), featuredOnHome: true, icon: "globe", color: "#2563EB", domain: "digital" },
  { slug: "mobile-app-development", id: "mobile_app_development", labelKey: "services.catMobileAppDevelopment", href: "/services/c/mobile-app-development", photo: catImg("mobile-app-development"), featuredOnHome: true, icon: "smartphone", color: "#7C3AED", domain: "digital" },
  { slug: "video-editing", id: "video_editing", labelKey: "services.catVideoEditing", href: "/services/c/video-editing", photo: catImg("video-editing"), featuredOnHome: true, icon: "film", color: "#DB2777", domain: "digital" },
  { slug: "digital-marketing", id: "digital_marketing", labelKey: "services.catDigitalMarketing", href: "/services/c/digital-marketing", photo: catImg("digital-marketing"), featuredOnHome: true, icon: "trending-up", color: "#EA580C", domain: "digital" },
  { slug: "social-media-management", id: "social_media_management", labelKey: "services.catSocialMediaManagement", href: "/services/c/social-media-management", photo: catImg("social-media-management"), featuredOnHome: false, icon: "share-2", color: "#0EA5E9", domain: "digital" },
  { slug: "translation", id: "translation", labelKey: "services.catTranslation", href: "/services/c/translation", photo: catImg("translation"), featuredOnHome: false, icon: "type", color: "#059669", domain: "digital" },
  { slug: "voice-over", id: "voice_over", labelKey: "services.catVoiceOver", href: "/services/c/voice-over", photo: catImg("voice-over"), featuredOnHome: false, icon: "mic", color: "#9333EA", domain: "digital" },
  { slug: "music-production", id: "music_production", labelKey: "services.catMusicProduction", href: "/services/c/music-production", photo: catImg("music-production"), featuredOnHome: false, icon: "music", color: "#C026D3", domain: "digital" },
  { slug: "writing", id: "writing", labelKey: "services.catWriting", href: "/services/c/writing", photo: catImg("writing"), featuredOnHome: false, icon: "edit-3", color: "#475569", domain: "digital" },
  { slug: "virtual-assistant", id: "virtual_assistant", labelKey: "services.catVirtualAssistant", href: "/services/c/virtual-assistant", photo: catImg("virtual-assistant"), featuredOnHome: false, icon: "headphones", color: "#0891B2", domain: "digital" },
  { slug: "seo", id: "seo", labelKey: "services.catSeo", href: "/services/c/seo", photo: catImg("seo"), featuredOnHome: false, icon: "search", color: "#16A34A", domain: "digital" },
  { slug: "ai-services", id: "ai_services", labelKey: "services.catAiServices", href: "/services/c/ai-services", photo: catImg("ai-services"), featuredOnHome: false, icon: "cpu", color: "#4F46E5", domain: "digital" },
  { slug: "software-development", id: "software_development", labelKey: "services.catSoftwareDevelopment", href: "/services/c/software-development", photo: catImg("website-development"), featuredOnHome: true, icon: "cpu", color: "#1D4ED8", domain: "digital" },
  { slug: "other-digital-services", id: "other_digital_services", labelKey: "services.catOtherDigitalServices", href: "/services/c/other-digital-services", photo: catImg("other-services"), featuredOnHome: false, icon: "more-horizontal", color: "#64748B", domain: "digital" },
  { slug: "it-support", id: "it_support", labelKey: "services.catItSupport", href: "/services/c/it-support", photo: catImg("it-support"), featuredOnHome: false, icon: "life-buoy", color: "#0F766E", domain: "digital" },
];

export const SERVICES_LOCAL_CATEGORIES = SERVICES_PRIMARY_CATEGORIES.filter((c) => c.domain === "local");
export const SERVICES_DIGITAL_CATEGORIES = SERVICES_PRIMARY_CATEGORIES.filter((c) => c.domain === "digital");

/** Popular local categories shown on the hub grid (3-col mobile). */
export const SERVICES_HOME_CATEGORIES = SERVICES_LOCAL_CATEGORIES.filter((c) => c.featuredOnHome);
export const SERVICES_HOME_DIGITAL_CATEGORIES = SERVICES_DIGITAL_CATEGORIES.filter((c) => c.featuredOnHome);

export const SERVICES_HERO_IMAGE = "/images/services/hero.webp";
export const SERVICES_LOCAL_COVER = "/images/services/local-cover.webp";
export const SERVICES_DIGITAL_COVER = "/images/services/digital-cover.webp";

export function servicesCategoryBySlug(slug: string): ServicesPrimaryCategoryDef | undefined {
  return SERVICES_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}

/** Derive provider domain from selected category slugs. */
export function domainFromCategorySlugs(slugs: string[]): "local" | "digital" | "both" {
  const hasLocal = slugs.some((s) => SERVICES_LOCAL_CATEGORIES.some((c) => c.slug === s));
  const hasDigital = slugs.some((s) => SERVICES_DIGITAL_CATEGORIES.some((c) => c.slug === s));
  if (hasLocal && hasDigital) return "both";
  if (hasDigital) return "digital";
  return "local";
}
