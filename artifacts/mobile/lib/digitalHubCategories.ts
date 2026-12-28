/**
 * Compact icon-row categories for Flexa Services digital home (Fiverr-style Accueil).
 */
export type DigitalHubIconCategory = {
  slug: string;
  /** Short hub label i18n key */
  shortLabelKey: string;
  shortFallback: string;
  /** Feather icon name */
  icon: string;
};

export const DIGITAL_HUB_ICON_CATEGORIES: DigitalHubIconCategory[] = [
  {
    slug: "website-development",
    shortLabelKey: "services_hubWebApp",
    shortFallback: "Web & App",
    icon: "monitor",
  },
  {
    slug: "graphic-design",
    shortLabelKey: "services_hubDesign",
    shortFallback: "Design",
    icon: "edit-2",
  },
  {
    slug: "logo-design",
    shortLabelKey: "services_hubLogo",
    shortFallback: "Logo",
    icon: "pen-tool",
  },
  {
    slug: "digital-marketing",
    shortLabelKey: "services_hubMarketing",
    shortFallback: "Marketing",
    icon: "trending-up",
  },
  {
    slug: "writing",
    shortLabelKey: "services_hubWriting",
    shortFallback: "Rédaction",
    icon: "tag",
  },
  {
    slug: "video-editing",
    shortLabelKey: "services_hubVideo",
    shortFallback: "Vidéo",
    icon: "play",
  },
];
