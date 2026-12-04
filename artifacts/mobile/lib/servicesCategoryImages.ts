/**
 * Bundled Flexa Services category photographs (WebP).
 * Illustrative only — never treat as photos of registered providers.
 */
import type { ImageSourcePropType } from "react-native";

export const SERVICES_HERO_IMAGE: ImageSourcePropType = require("../assets/services/hero.webp");
export const SERVICES_LOCAL_COVER: ImageSourcePropType = require("../assets/services/local-cover.webp");
export const SERVICES_DIGITAL_COVER: ImageSourcePropType = require("../assets/services/digital-cover.webp");

const CATEGORY_IMAGES: Record<string, ImageSourcePropType> = {
  plumbing: require("../assets/services/categories/plumbing.webp"),
  electrical: require("../assets/services/categories/electrical.webp"),
  "auto-repair": require("../assets/services/categories/auto-repair.webp"),
  construction: require("../assets/services/categories/construction.webp"),
  masonry: require("../assets/services/categories/masonry.webp"),
  carpentry: require("../assets/services/categories/carpentry.webp"),
  painting: require("../assets/services/categories/painting.webp"),
  cleaning: require("../assets/services/categories/cleaning.webp"),
  "appliance-repair": require("../assets/services/categories/appliance-repair.webp"),
  "air-conditioning": require("../assets/services/categories/air-conditioning.webp"),
  gardening: require("../assets/services/categories/gardening.webp"),
  moving: require("../assets/services/categories/moving.webp"),
  welding: require("../assets/services/categories/welding.webp"),
  "computer-repair": require("../assets/services/categories/computer-repair.webp"),
  "phone-repair": require("../assets/services/categories/phone-repair.webp"),
  handyman: require("../assets/services/categories/handyman.webp"),
  locksmith: require("../assets/services/categories/locksmith.webp"),
  roofing: require("../assets/services/categories/roofing.webp"),
  "pest-control": require("../assets/services/categories/pest-control.webp"),
  "other-services": require("../assets/services/categories/other-services.webp"),
  "graphic-design": require("../assets/services/categories/graphic-design.webp"),
  "logo-design": require("../assets/services/categories/logo-design.webp"),
  "website-development": require("../assets/services/categories/website-development.webp"),
  "mobile-app-development": require("../assets/services/categories/mobile-app-development.webp"),
  "video-editing": require("../assets/services/categories/video-editing.webp"),
  "digital-marketing": require("../assets/services/categories/digital-marketing.webp"),
  "social-media-management": require("../assets/services/categories/social-media-management.webp"),
  translation: require("../assets/services/categories/translation.webp"),
  "voice-over": require("../assets/services/categories/voice-over.webp"),
  "music-production": require("../assets/services/categories/music-production.webp"),
  writing: require("../assets/services/categories/writing.webp"),
  "virtual-assistant": require("../assets/services/categories/virtual-assistant.webp"),
  seo: require("../assets/services/categories/seo.webp"),
  "ai-services": require("../assets/services/categories/ai-services.webp"),
  "it-support": require("../assets/services/categories/it-support.webp"),
};

export function servicesCategoryImage(slug: string): ImageSourcePropType | undefined {
  return CATEGORY_IMAGES[slug];
}
