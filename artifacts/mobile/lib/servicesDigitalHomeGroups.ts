/**
 * Fiverr-style Explore groups for Flexa Digital Services.
 * Layout matches Fiverr Accueil (section rows + illustration tiles);
 * chrome stays Flexa (forest green header / orange CTA elsewhere).
 */
import {
  SERVICES_DIGITAL_CATEGORIES,
  type ServicesPrimaryCategoryDef,
} from "@/lib/servicesCategoriesCatalog";

export type DigitalExploreTile = {
  slug: string;
  /** Optional Fiverr-style short label (e.g. Design de logo). */
  labelKey?: string;
  /** Vibrant gradient for the illustration panel (Flexa-adjacent hues). */
  gradient: [string, string];
};

export type DigitalExploreGroup = {
  id: string;
  titleKey: string;
  /** Fallback EN title */
  titleFallback: string;
  tiles: DigitalExploreTile[];
  /** @deprecated use tiles */
  slugs?: string[];
};

/** Themed rows like Fiverr “Développer une identité de marque / Créer un site Web”. */
export const DIGITAL_EXPLORE_GROUPS: DigitalExploreGroup[] = [
  {
    id: "brand",
    titleKey: "services_exploreBrandIdentity",
    titleFallback: "Build a brand identity",
    tiles: [
      { slug: "logo-design", labelKey: "services_exploreTileLogo", gradient: ["#B8F000", "#2F6B1A"] },
      { slug: "graphic-design", labelKey: "services_exploreTilePrint", gradient: ["#FFD0A8", "#E07A3A"] },
      { slug: "video-editing", labelKey: "services_exploreTileLogoAnim", gradient: ["#FF7AB8", "#C2185B"] },
    ],
  },
  {
    id: "web",
    titleKey: "services_exploreCreateWebsite",
    titleFallback: "Create a website",
    tiles: [
      { slug: "website-development", labelKey: "services_exploreTileWebdesign", gradient: ["#7CFFB2", "#0F5C3A"] },
      { slug: "seo", labelKey: "services_exploreTileSeo", gradient: ["#FFB38A", "#F97316"] },
      { slug: "writing", labelKey: "services_exploreTileWebContent", gradient: ["#FF8EC8", "#9D174D"] },
    ],
  },
  {
    id: "audience",
    titleKey: "services_exploreAudience",
    titleFallback: "Grow your business",
    tiles: [
      { slug: "logo-design", labelKey: "services_exploreTileLogo", gradient: ["#D4F56A", "#3F7A1C"] },
      { slug: "graphic-design", labelKey: "services_exploreTilePrintShort", gradient: ["#FFC9A3", "#D97706"] },
      { slug: "digital-marketing", labelKey: "services_exploreTileEmail", gradient: ["#FF6B9D", "#BE123C"] },
    ],
  },
  {
    id: "app-video",
    titleKey: "services_exploreAppVideo",
    titleFallback: "Apps & video",
    tiles: [
      { slug: "mobile-app-development", labelKey: "services_catMobileAppDevelopment", gradient: ["#C4B5FD", "#6D28D9"] },
      { slug: "software-development", labelKey: "services_catSoftwareDevelopment", gradient: ["#93C5FD", "#1D4ED8"] },
      { slug: "social-media-management", labelKey: "services_catSocialMediaManagement", gradient: ["#7DD3FC", "#0284C7"] },
    ],
  },
];

export type DigitalExploreCategory = ServicesPrimaryCategoryDef & {
  exploreLabelKey: string;
  gradient: [string, string];
};

export function digitalCategoriesForGroup(group: DigitalExploreGroup): DigitalExploreCategory[] {
  const bySlug = new Map(SERVICES_DIGITAL_CATEGORIES.map((c) => [c.slug, c]));
  const tiles: DigitalExploreTile[] =
    group.tiles?.length > 0
      ? group.tiles
      : (group.slugs || []).map((slug) => ({
          slug,
          gradient: ["#0F5C3A", "#F97316"] as [string, string],
        }));
  return tiles
    .map((tile) => {
      const cat = bySlug.get(tile.slug);
      if (!cat) return null;
      return {
        ...cat,
        exploreLabelKey: tile.labelKey || cat.labelKey,
        gradient: tile.gradient,
      };
    })
    .filter(Boolean) as DigitalExploreCategory[];
}

/** Soft tile washes — kept for older call sites. */
export function digitalTileWash(hex: string): string {
  const h = hex.replace("#", "");
  if (h.length !== 6) return "rgba(15, 92, 58, 0.12)";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},0.22)`;
}

/** Fiverr-like explore canvas (near-black) — Flexa header stays forest green. */
export const DIGITAL_EXPLORE_CANVAS = "#0B0D0C";
export const DIGITAL_EXPLORE_TILE_FOOTER = "#1A1B1C";
