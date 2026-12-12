/**
 * Fiverr-style Explore groups for Flexa Digital Services.
 * Keeps Flexa Services brand colors (forest green / orange chrome elsewhere).
 */
import {
  SERVICES_DIGITAL_CATEGORIES,
  type ServicesPrimaryCategoryDef,
} from "@/lib/servicesCategoriesCatalog";

export type DigitalExploreGroup = {
  id: string;
  titleKey: string;
  /** Fallback EN title */
  titleFallback: string;
  slugs: string[];
};

/** Themed rows like Fiverr “Développer une identité de marque / Créer un site Web”. */
export const DIGITAL_EXPLORE_GROUPS: DigitalExploreGroup[] = [
  {
    id: "brand",
    titleKey: "services_exploreBrandIdentity",
    titleFallback: "Build a brand identity",
    slugs: ["logo-design", "graphic-design", "digital-marketing"],
  },
  {
    id: "web",
    titleKey: "services_exploreCreateWebsite",
    titleFallback: "Create a website",
    slugs: ["website-development", "seo", "writing", "software-development"],
  },
  {
    id: "app-video",
    titleKey: "services_exploreAppVideo",
    titleFallback: "Apps & video",
    slugs: ["mobile-app-development", "video-editing", "social-media-management"],
  },
  {
    id: "support",
    titleKey: "services_exploreSupport",
    titleFallback: "Reach a local / remote audience",
    slugs: ["it-support", "virtual-assistant", "translation", "other-digital-services"],
  },
];

export function digitalCategoriesForGroup(group: DigitalExploreGroup): ServicesPrimaryCategoryDef[] {
  const bySlug = new Map(SERVICES_DIGITAL_CATEGORIES.map((c) => [c.slug, c]));
  return group.slugs.map((s) => bySlug.get(s)).filter(Boolean) as ServicesPrimaryCategoryDef[];
}

/** Soft tile washes — vivid like Fiverr tiles but on Flexa blush page chrome. */
export function digitalTileWash(hex: string): string {
  const h = hex.replace("#", "");
  if (h.length !== 6) return "rgba(15, 92, 58, 0.12)";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},0.22)`;
}
