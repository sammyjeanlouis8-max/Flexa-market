/**
 * Per-category Add Service form shape for digital (Fiverr-style) offerings.
 */
import { SERVICES_DIGITAL_CATEGORIES } from "@/lib/servicesCategoriesCatalog";

export type DigitalFormKind =
  | "design"
  | "development"
  | "video"
  | "marketing"
  | "writing"
  | "support"
  | "general";

export type DigitalFormConfig = {
  kind: DigitalFormKind;
  deliveryDays: boolean;
  revisions: boolean;
  formats: boolean;
  sessionMinutes: boolean;
  wordCount: boolean;
  videoMinutes: boolean;
  campaignDays: boolean;
  techNotes: boolean;
  includesPlaceholderKey: string;
  titlePlaceholderKey: string;
  hintKey: string;
};

const CONFIG: Record<DigitalFormKind, Omit<DigitalFormConfig, "kind">> = {
  design: {
    deliveryDays: true,
    revisions: true,
    formats: true,
    sessionMinutes: false,
    wordCount: false,
    videoMinutes: false,
    campaignDays: false,
    techNotes: false,
    includesPlaceholderKey: "services_digitalIncludesDesign",
    titlePlaceholderKey: "services_digitalTitleDesign",
    hintKey: "services_digitalHintDesign",
  },
  development: {
    deliveryDays: true,
    revisions: true,
    formats: false,
    sessionMinutes: false,
    wordCount: false,
    videoMinutes: false,
    campaignDays: false,
    techNotes: true,
    includesPlaceholderKey: "services_digitalIncludesDev",
    titlePlaceholderKey: "services_digitalTitleDev",
    hintKey: "services_digitalHintDev",
  },
  video: {
    deliveryDays: true,
    revisions: true,
    formats: true,
    sessionMinutes: false,
    wordCount: false,
    videoMinutes: true,
    campaignDays: false,
    techNotes: false,
    includesPlaceholderKey: "services_digitalIncludesVideo",
    titlePlaceholderKey: "services_digitalTitleVideo",
    hintKey: "services_digitalHintVideo",
  },
  marketing: {
    deliveryDays: false,
    revisions: false,
    formats: false,
    sessionMinutes: false,
    wordCount: false,
    videoMinutes: false,
    campaignDays: true,
    techNotes: false,
    includesPlaceholderKey: "services_digitalIncludesMarketing",
    titlePlaceholderKey: "services_digitalTitleMarketing",
    hintKey: "services_digitalHintMarketing",
  },
  writing: {
    deliveryDays: true,
    revisions: true,
    formats: false,
    sessionMinutes: false,
    wordCount: true,
    videoMinutes: false,
    campaignDays: false,
    techNotes: false,
    includesPlaceholderKey: "services_digitalIncludesWriting",
    titlePlaceholderKey: "services_digitalTitleWriting",
    hintKey: "services_digitalHintWriting",
  },
  support: {
    deliveryDays: true,
    revisions: false,
    formats: false,
    sessionMinutes: true,
    wordCount: false,
    videoMinutes: false,
    campaignDays: false,
    techNotes: false,
    includesPlaceholderKey: "services_digitalIncludesSupport",
    titlePlaceholderKey: "services_digitalTitleSupport",
    hintKey: "services_digitalHintSupport",
  },
  general: {
    deliveryDays: true,
    revisions: true,
    formats: false,
    sessionMinutes: false,
    wordCount: false,
    videoMinutes: false,
    campaignDays: false,
    techNotes: false,
    includesPlaceholderKey: "services_offerIncludes",
    titlePlaceholderKey: "services_gigTitle",
    hintKey: "services_digitalFormHint",
  },
};

export function digitalFormKindForSlug(slug: string | null | undefined): DigitalFormKind {
  switch (String(slug || "").trim()) {
    case "logo-design":
    case "graphic-design":
      return "design";
    case "website-development":
    case "mobile-app-development":
    case "software-development":
      return "development";
    case "video-editing":
      return "video";
    case "digital-marketing":
    case "social-media-management":
    case "seo":
      return "marketing";
    case "writing":
    case "translation":
      return "writing";
    case "virtual-assistant":
    case "it-support":
      return "support";
    default:
      return "general";
  }
}

export function digitalFormConfigForSlug(slug: string | null | undefined): DigitalFormConfig {
  const kind = digitalFormKindForSlug(slug);
  return { kind, ...CONFIG[kind] };
}

export const DIGITAL_OFFER_CATEGORIES = SERVICES_DIGITAL_CATEGORIES;
